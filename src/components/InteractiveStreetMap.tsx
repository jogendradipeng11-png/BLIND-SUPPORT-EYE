import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Route,
  Search,
  ShieldCheck,
  Trash2,
  Volume2,
} from 'lucide-react';
import type {
  RecordedObstaclePin,
  RecordedSafeRoute,
  RouteCoordinate,
  RouteWaypoint,
  SavedRoute,
} from '../types/navigation';
import {
  buildReturnObstacleWarning,
  buildReverseReturnPath,
  computeRecordedPathMeters,
  mirrorZoneForReturn,
} from '../lib/recordedObstacleRoutes';
import {
  cacheRouteTilesOffline,
  calculateBearingDegrees,
  cardinalFromBearing,
  haversineDistanceMeters,
  latLngToWorldPx,
  worldPxToLatLng,
} from '../lib/offlineMapStore';
import { StepStreetViewCard } from './StepStreetViewCard';

export interface SaveMapRoutePayload {
  name: string;
  originLabel?: string;
  destination: string;
  coordinates: RouteCoordinate[];
  totalMeters: number;
  estimatedMinutes?: number;
  steps?: RouteWaypoint[];
  routeSource?: 'valhalla-osm' | 'osrm-osm' | 'google-routes' | 'map-plot';
}

interface InteractiveStreetMapProps {
  centerLat: number;
  centerLng: number;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  liveStreetAddress?: string | null;
  compassHeading: number | null;
  activeRoute: SavedRoute | null;
  offlineMode: boolean;
  languageCode?: string;
  onSaveMapRoute: (params: SaveMapRoutePayload) => void;
  onRequestCurrentGps: () => void;
  onSpeakText: (text: string, urgent?: boolean) => void;
  onCenterChanged?: (lat: number, lng: number) => void;
  // Recorded Route + Obstacles for Safe Return Guidance
  recordedSafeRoutes?: RecordedSafeRoute[];
  isRecordingSafeRoute?: boolean;
  recordingPath?: RouteCoordinate[];
  recordingObstacles?: RecordedObstaclePin[];
  selectedSafeRouteId?: string | null;
  activeReturnRouteId?: string | null;
  onToggleRecordSafeRoute?: () => void;
  onPinCurrentObstacle?: () => void;
  onStartSafeReturn?: (route: RecordedSafeRoute) => void;
  onStopSafeReturn?: () => void;
  onSelectSafeRoute?: (routeId: string) => void;
  onSpeakReturnBriefing?: (route: RecordedSafeRoute) => void;
  onDeleteSafeRoute?: (routeId: string) => void;
}

interface ComputedFreeRouteState {
  originLabel: string;
  destinationLabel: string;
  totalDistanceMeters: number;
  estimatedMinutes: number;
  polylineCoordinates: RouteCoordinate[];
  steps: RouteWaypoint[];
  source: 'valhalla-osm' | 'osrm-osm';
}

interface PhotonSuggestion {
  label: string;
  name: string;
  city?: string;
  country?: string;
  lat: number;
  lng: number;
}

const TILE_SIZE = 256;
const MIN_ZOOM = 14;
const NATIVE_TILE_MAX_ZOOM = 19;
const MAX_ZOOM = 21;

type FreeTileLayerStyle = 'satellite' | 'osm' | 'cartodb';

export function InteractiveStreetMap({
  centerLat,
  centerLng,
  gpsLatitude,
  gpsLongitude,
  liveStreetAddress,
  compassHeading,
  activeRoute,
  offlineMode,
  languageCode = 'en-US',
  onSaveMapRoute,
  onRequestCurrentGps,
  onSpeakText,
  onCenterChanged,
  recordedSafeRoutes = [],
  isRecordingSafeRoute = false,
  recordingPath = [],
  recordingObstacles = [],
  selectedSafeRouteId = null,
  activeReturnRouteId = null,
  onToggleRecordSafeRoute,
  onPinCurrentObstacle,
  onStartSafeReturn,
  onStopSafeReturn,
  onSelectSafeRoute,
  onSpeakReturnBriefing,
  onDeleteSafeRoute,
}: InteractiveStreetMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 420, height: 320 });
  const [mapCenter, setMapCenter] = useState({ lat: centerLat, lng: centerLng });
  const [zoom, setZoom] = useState<number>(20);
  const [layerStyle, setLayerStyle] = useState<FreeTileLayerStyle>('satellite');
  const [followLiveGps, setFollowLiveGps] = useState<boolean>(true);
  const [liveBreadcrumbs, setLiveBreadcrumbs] = useState<RouteCoordinate[]>([]);
  const [plotMode, setPlotMode] = useState<boolean>(true);
  const [isRecordingTrail, setIsRecordingTrail] = useState<boolean>(false);
  const [draftPoints, setDraftPoints] = useState<RouteCoordinate[]>([]);
  const [routeTitle, setRouteTitle] = useState<string>('');
  const [failedTiles, setFailedTiles] = useState<Record<string, boolean>>({});
  const [isCachingRouteTiles, setIsCachingRouteTiles] = useState<boolean>(false);

  // 100% Free Unlimited Stack state: Photon Autocomplete + Nominatim Geocoding + Valhalla Routing
  const [originInput, setOriginInput] = useState<string>('');
  const [selectedOriginCoord, setSelectedOriginCoord] = useState<{ lat: number; lng: number } | null>(null);
  const [originSuggestions, setOriginSuggestions] = useState<PhotonSuggestion[]>([]);
  const [showOriginDropdown, setShowOriginDropdown] = useState<boolean>(false);

  const [destinationInput, setDestinationInput] = useState<string>('');
  const [selectedDestCoord, setSelectedDestCoord] = useState<{ lat: number; lng: number } | null>(null);
  const [destSuggestions, setDestSuggestions] = useState<PhotonSuggestion[]>([]);
  const [showDestDropdown, setShowDestDropdown] = useState<boolean>(false);

  const [isComputingRoute, setIsComputingRoute] = useState<boolean>(false);
  const [isLocatingStreet, setIsLocatingStreet] = useState<boolean>(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [computedRoute, setComputedRoute] = useState<ComputedFreeRouteState | null>(null);
  const [previewStepIndex, setPreviewStepIndex] = useState<number>(0);

  const dragStateRef = useRef<{
    dragging: boolean;
    moved: boolean;
    startClientX: number;
    startClientY: number;
    startWorldX: number;
    startWorldY: number;
  }>({
    dragging: false,
    moved: false,
    startClientX: 0,
    startClientY: 0,
    startWorldX: 0,
    startWorldY: 0,
  });

  // Sync external region center changes cleanly when not locked to live GPS
  useEffect(() => {
    if (!followLiveGps || gpsLatitude === null || gpsLongitude === null) {
      setMapCenter({ lat: centerLat, lng: centerLng });
    }
  }, [centerLat, centerLng, followLiveGps, gpsLatitude, gpsLongitude]);

  // Continuous 10-foot close-up Live GPS way-tracking + breadcrumb trail
  useEffect(() => {
    if (gpsLatitude === null || gpsLongitude === null) return;
    if (followLiveGps) {
      setMapCenter({ lat: gpsLatitude, lng: gpsLongitude });
    }
    setLiveBreadcrumbs((prev) => {
      const nextPt: RouteCoordinate = {
        lat: Number(gpsLatitude.toFixed(6)),
        lng: Number(gpsLongitude.toFixed(6)),
      };
      if (prev.length === 0) return [nextPt];
      const last = prev[prev.length - 1];
      if (haversineDistanceMeters(last, nextPt) >= 1.5) {
        return [...prev.slice(-59), nextPt];
      }
      return prev;
    });
  }, [followLiveGps, gpsLatitude, gpsLongitude]);

  // Center on active saved route when user picks a saved route with map coordinates
  useEffect(() => {
    if (activeRoute && draftPoints.length === 0 && !computedRoute) {
      setPreviewStepIndex(0);
      if (activeRoute.coordinates && activeRoute.coordinates.length > 0) {
        const first = activeRoute.coordinates[0];
        setMapCenter({ lat: first.lat, lng: first.lng });
        setZoom((prev) => Math.max(prev, 17));
      } else if (
        activeRoute.steps[0]?.lat !== undefined &&
        activeRoute.steps[0]?.lng !== undefined
      ) {
        setMapCenter({ lat: activeRoute.steps[0].lat, lng: activeRoute.steps[0].lng });
        setZoom((prev) => Math.max(prev, 17));
      }
    }
  }, [activeRoute?.id]);

  // Debounced Photon Autocomplete for Origin
  useEffect(() => {
    const q = originInput.trim();
    if (offlineMode || q.length < 2 || !showOriginDropdown) {
      setOriginSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const bias =
          gpsLatitude !== null && gpsLongitude !== null
            ? `&lat=${gpsLatitude}&lng=${gpsLongitude}`
            : `&lat=${mapCenter.lat}&lng=${mapCenter.lng}`;
        const res = await fetch(`/api/maps/autocomplete?q=${encodeURIComponent(q)}${bias}`);
        if (res.ok) {
          const data = (await res.json()) as { suggestions?: PhotonSuggestion[] };
          setOriginSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
        }
      } catch {
        setOriginSuggestions([]);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [gpsLatitude, gpsLongitude, mapCenter.lat, mapCenter.lng, offlineMode, originInput, showOriginDropdown]);

  // Debounced Photon Autocomplete for Destination
  useEffect(() => {
    const q = destinationInput.trim();
    if (offlineMode || q.length < 2 || !showDestDropdown) {
      setDestSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const bias =
          gpsLatitude !== null && gpsLongitude !== null
            ? `&lat=${gpsLatitude}&lng=${gpsLongitude}`
            : `&lat=${mapCenter.lat}&lng=${mapCenter.lng}`;
        const res = await fetch(`/api/maps/autocomplete?q=${encodeURIComponent(q)}${bias}`);
        if (res.ok) {
          const data = (await res.json()) as { suggestions?: PhotonSuggestion[] };
          setDestSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
        }
      } catch {
        setDestSuggestions([]);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [destinationInput, gpsLatitude, gpsLongitude, mapCenter.lat, mapCenter.lng, offlineMode, showDestDropdown]);

  // Track exact container pixel dimensions for crisp tile & SVG polyline projection
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Automatically record live GPS breadcrumbs when Recording Live Walking Route is enabled
  useEffect(() => {
    if (!isRecordingTrail || gpsLatitude === null || gpsLongitude === null) return;
    setDraftPoints((prev) => {
      const nextPt: RouteCoordinate = {
        lat: Number(gpsLatitude.toFixed(6)),
        lng: Number(gpsLongitude.toFixed(6)),
        label: prev.length === 0 ? 'Start' : `Point ${prev.length + 1}`,
      };
      if (prev.length === 0) return [nextPt];
      const last = prev[prev.length - 1];
      const dist = haversineDistanceMeters(last, nextPt);
      if (dist >= 8) {
        return [...prev, nextPt];
      }
      return prev;
    });
  }, [gpsLatitude, gpsLongitude, isRecordingTrail]);

  const effectiveZoom = Math.min(zoom, MAX_ZOOM);

  const centerWorld = useMemo(
    () => latLngToWorldPx(mapCenter.lat, mapCenter.lng, effectiveZoom),
    [effectiveZoom, mapCenter.lat, mapCenter.lng]
  );

  const projectToScreen = (lat: number, lng: number) => {
    const pt = latLngToWorldPx(lat, lng, effectiveZoom);
    return {
      x: pt.x - centerWorld.x + viewportSize.width / 2,
      y: pt.y - centerWorld.y + viewportSize.height / 2,
    };
  };

  // Exact 10-foot (3.048m) precision radius in screen pixels at current satellite zoom
  const tenFootRadiusPx = useMemo(() => {
    const metersPerPixel =
      (156543.03392 * Math.cos((mapCenter.lat * Math.PI) / 180)) / Math.pow(2, effectiveZoom);
    if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) return 32;
    return Math.max(18, Math.min(115, 3.048 / metersPerPixel));
  }, [effectiveZoom, mapCenter.lat]);

  // 100% Free Unlimited Open Map Tiles: Esri Satellite (default 20x/21x overzoom), OSM Standard, CartoDB Voyager
  const visibleTiles = useMemo(() => {
    const tileZoom = Math.min(effectiveZoom, NATIVE_TILE_MAX_ZOOM);
    const overzoomScale = Math.pow(2, Math.max(0, effectiveZoom - tileZoom));
    const renderTilePx = TILE_SIZE * overzoomScale;

    const topLeftWorldX = centerWorld.x - viewportSize.width / 2;
    const topLeftWorldY = centerWorld.y - viewportSize.height / 2;
    const minTileX = Math.floor(topLeftWorldX / renderTilePx) - 1;
    const maxTileX = Math.floor((topLeftWorldX + viewportSize.width) / renderTilePx) + 1;
    const minTileY = Math.floor(topLeftWorldY / renderTilePx) - 1;
    const maxTileY = Math.floor((topLeftWorldY + viewportSize.height) / renderTilePx) + 1;
    const maxIndex = Math.pow(2, tileZoom);

    const tiles: Array<{ key: string; url: string; left: number; top: number; size: number }> = [];
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      if (ty < 0 || ty >= maxIndex) continue;
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const wrappedX = ((tx % maxIndex) + maxIndex) % maxIndex;
        const left = tx * renderTilePx - topLeftWorldX;
        const top = ty * renderTilePx - topLeftWorldY;
        const sub = ['a', 'b', 'c'][(wrappedX + ty) % 3];
        let url: string;
        if (layerStyle === 'satellite') {
          url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${tileZoom}/${ty}/${wrappedX}`;
        } else if (layerStyle === 'cartodb') {
          url = `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager/${tileZoom}/${wrappedX}/${ty}.png`;
        } else {
          url = `https://tile.openstreetmap.org/${tileZoom}/${wrappedX}/${ty}.png`;
        }
        tiles.push({
          key: `${layerStyle}-${tileZoom}-${wrappedX}-${ty}`,
          url,
          left,
          top,
          size: renderTilePx,
        });
      }
    }
    return tiles;
  }, [centerWorld.x, centerWorld.y, effectiveZoom, layerStyle, viewportSize.height, viewportSize.width]);

  // Active steps & exact footpath polyline (Valhalla -> Draft Pins -> Saved Route)
  const displayedRouteSteps: RouteWaypoint[] = useMemo(() => {
    if (computedRoute) return computedRoute.steps;
    if (draftPoints.length >= 2) {
      return draftPoints.slice(0, -1).map((from, i) => {
        const to = draftPoints[i + 1];
        const segMeters = Math.max(5, Math.round(haversineDistanceMeters(from, to)));
        const bearing = calculateBearingDegrees(from, to);
        return {
          id: `draft-step-${i + 1}`,
          instruction:
            i === draftPoints.length - 2
              ? `Walk ${segMeters} meters ${cardinalFromBearing(bearing)} to reach your destination pin.`
              : `Walk ${segMeters} meters ${cardinalFromBearing(bearing)} toward waypoint ${i + 2}.`,
          distanceMeters: segMeters,
          targetBearing: bearing,
          landmarkCue: `Waypoint ${i + 1} (${from.lat.toFixed(4)}, ${from.lng.toFixed(4)})`,
          lat: from.lat,
          lng: from.lng,
          endLat: to.lat,
          endLng: to.lng,
        };
      });
    }
    return activeRoute?.steps ?? [];
  }, [activeRoute?.steps, computedRoute, draftPoints]);

  const displayedPolylineCoords: RouteCoordinate[] = useMemo(() => {
    if (computedRoute) return computedRoute.polylineCoordinates;
    if (draftPoints.length > 0) return draftPoints;
    return activeRoute?.coordinates ?? [];
  }, [activeRoute, computedRoute, draftPoints]);

  const isShowingSavedRoute =
    !computedRoute &&
    draftPoints.length === 0 &&
    Boolean(activeRoute && activeRoute.steps.length > 0);

  const totalRouteMeters = useMemo(() => {
    if (computedRoute) return computedRoute.totalDistanceMeters;
    if (draftPoints.length >= 2) {
      let total = 0;
      for (let i = 1; i < draftPoints.length; i++) {
        total += haversineDistanceMeters(draftPoints[i - 1], draftPoints[i]);
      }
      return Math.round(total);
    }
    if (activeRoute) {
      return activeRoute.steps.reduce((acc, s) => acc + s.distanceMeters, 0);
    }
    return 0;
  }, [activeRoute, computedRoute, draftPoints]);

  const safeStepIndex =
    displayedRouteSteps.length > 0
      ? Math.max(0, Math.min(previewStepIndex, displayedRouteSteps.length - 1))
      : 0;
  const activePreviewStep = displayedRouteSteps[safeStepIndex] ?? null;

  const addDraftWaypoint = (lat: number, lng: number) => {
    setComputedRoute(null);
    setRouteError(null);
    const nextPt: RouteCoordinate = {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      label: draftPoints.length === 0 ? 'Start' : `Stop ${draftPoints.length + 1}`,
    };
    const updated = [...draftPoints, nextPt];
    setDraftPoints(updated);
    setPreviewStepIndex(Math.max(0, updated.length - 2));

    if (updated.length === 1) {
      onSpeakText(
        'Start pin placed on the close-up street map. Tap your destination or another stop along your path.',
        true
      );
    } else {
      const prevPt = updated[updated.length - 2];
      const segMeters = Math.round(haversineDistanceMeters(prevPt, nextPt));
      const bearing = calculateBearingDegrees(prevPt, nextPt);
      onSpeakText(
        `Waypoint ${updated.length} added, ${segMeters} meters ${cardinalFromBearing(
          bearing
        )}. Tap Snap Pins via Valhalla for exact sidewalk directions, or Save Route On Map.`,
        true
      );
    }
  };

  // Call 100% Free Unlimited Valhalla Pedestrian Router (with OSRM Foot automatic failover)
  const requestFreeWalkingRoute = async (params: {
    origin: string | { lat: number; lng: number };
    destination: string | { lat: number; lng: number };
    intermediates?: Array<{ lat: number; lng: number }>;
    originLabel: string;
    destinationLabel: string;
  }) => {
    if (offlineMode) {
      const msg =
        'Offline Mode is active. Switch Online to compute fresh free Valhalla walking routes, or select one of your saved routes below.';
      setRouteError(msg);
      onSpeakText(msg, true);
      return;
    }

    setIsComputingRoute(true);
    setRouteError(null);
    setShowOriginDropdown(false);
    setShowDestDropdown(false);

    try {
      const resp = await fetch('/api/maps/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin: params.origin,
          destination: params.destination,
          intermediates: params.intermediates ?? [],
          languageCode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        const msg = data?.error || 'Could not calculate the free walking route.';
        setRouteError(msg);
        onSpeakText(msg, true);
        return;
      }

      const steps: RouteWaypoint[] = Array.isArray(data.steps) ? data.steps : [];
      const poly: RouteCoordinate[] = Array.isArray(data.polylineCoordinates)
        ? data.polylineCoordinates
        : [];
      const source: 'valhalla-osm' | 'osrm-osm' =
        data.source === 'osrm-osm' ? 'osrm-osm' : 'valhalla-osm';

      const computed: ComputedFreeRouteState = {
        originLabel: params.originLabel,
        destinationLabel: params.destinationLabel,
        totalDistanceMeters: Number(data.totalDistanceMeters || 0),
        estimatedMinutes: Number(data.estimatedMinutes || 1),
        polylineCoordinates: poly,
        steps,
        source,
      };
      setComputedRoute(computed);
      setDraftPoints([]);
      setPreviewStepIndex(0);
      if (!routeTitle.trim()) {
        setRouteTitle(`${params.originLabel} to ${params.destinationLabel}`);
      }
      if (data.originCoords?.lat && data.originCoords?.lng) {
        setMapCenter({ lat: data.originCoords.lat, lng: data.originCoords.lng });
        setZoom(17);
        onCenterChanged?.(data.originCoords.lat, data.originCoords.lng);
      }

      const distText =
        computed.totalDistanceMeters >= 1000
          ? `${(computed.totalDistanceMeters / 1000).toFixed(2)} kilometers`
          : `${computed.totalDistanceMeters} meters`;
      const firstStep = steps[0]?.instruction || '';
      onSpeakText(
        `Free walking route ready via ${
          source === 'valhalla-osm' ? 'Valhalla' : 'OpenStreetMap'
        }: ${distText}, about ${computed.estimatedMinutes} minutes, ${
          steps.length
        } steps with street views. Step 1: ${firstStep}`,
        true
      );
    } catch {
      const msg = 'Unable to reach the free walking router right now. Please try again.';
      setRouteError(msg);
      onSpeakText(msg, true);
    } finally {
      setIsComputingRoute(false);
    }
  };

  const handleComputeFromAddresses = async (e: React.FormEvent) => {
    e.preventDefault();
    const destText = destinationInput.trim();
    if (!destText && !selectedDestCoord) {
      onSpeakText('Enter or pick a destination place to calculate a free walking route.', true);
      return;
    }

    const originText = originInput.trim();
    let originPayload: string | { lat: number; lng: number };
    let originLabel: string;

    if (selectedOriginCoord && originText) {
      originPayload = selectedOriginCoord;
      originLabel = originText;
    } else if (originText) {
      originPayload = originText;
      originLabel = originText;
    } else if (gpsLatitude !== null && gpsLongitude !== null) {
      originPayload = { lat: gpsLatitude, lng: gpsLongitude };
      originLabel = liveStreetAddress || 'My Live GPS';
    } else if (draftPoints.length > 0) {
      originPayload = { lat: draftPoints[0].lat, lng: draftPoints[0].lng };
      originLabel = 'Start Pin';
    } else {
      originPayload = { lat: mapCenter.lat, lng: mapCenter.lng };
      originLabel = 'Map Center';
    }

    const destPayload = selectedDestCoord ?? destText;
    await requestFreeWalkingRoute({
      origin: originPayload,
      destination: destPayload,
      originLabel,
      destinationLabel: destText || 'Destination',
    });
  };

  const handleSnapPlottedPinsToValhalla = async () => {
    if (draftPoints.length < 2) return;
    const first = draftPoints[0];
    const last = draftPoints[draftPoints.length - 1];
    const intermediates = draftPoints.slice(1, -1).map((p) => ({ lat: p.lat, lng: p.lng }));
    await requestFreeWalkingRoute({
      origin: { lat: first.lat, lng: first.lng },
      destination: { lat: last.lat, lng: last.lng },
      intermediates,
      originLabel: first.label || 'Start Pin',
      destinationLabel: routeTitle.trim() || destinationInput.trim() || 'Destination Pin',
    });
  };

  const handleRefreshSavedRouteLive = async () => {
    if (!activeRoute) return;
    const coords = activeRoute.coordinates;
    const firstStep = activeRoute.steps[0];
    const lastStep = activeRoute.steps[activeRoute.steps.length - 1];

    const originCoord =
      coords && coords.length >= 2
        ? { lat: coords[0].lat, lng: coords[0].lng }
        : firstStep?.lat !== undefined && firstStep?.lng !== undefined
          ? { lat: firstStep.lat, lng: firstStep.lng }
          : null;
    const destCoord =
      coords && coords.length >= 2
        ? { lat: coords[coords.length - 1].lat, lng: coords[coords.length - 1].lng }
        : lastStep?.endLat !== undefined && lastStep?.endLng !== undefined
          ? { lat: lastStep.endLat, lng: lastStep.endLng }
          : lastStep?.lat !== undefined && lastStep?.lng !== undefined
            ? { lat: lastStep.lat, lng: lastStep.lng }
            : null;

    if (!originCoord && !activeRoute.originLabel) {
      onSpeakText(
        'This saved route has audio steps only. Enter origin and destination above for a fresh Valhalla footpath route.',
        true
      );
      return;
    }

    await requestFreeWalkingRoute({
      origin: originCoord ?? activeRoute.originLabel!,
      destination: destCoord ?? activeRoute.destination,
      originLabel: activeRoute.originLabel || 'Start',
      destinationLabel: activeRoute.destination || activeRoute.name,
    });
  };

  // Nominatim Reverse-Geocode "Locate My Street" button
  const handleReverseGeocodeCurrentSpot = async () => {
    onRequestCurrentGps();
    const lat = gpsLatitude ?? mapCenter.lat;
    const lng = gpsLongitude ?? mapCenter.lng;
    if (offlineMode) {
      onSpeakText(
        liveStreetAddress
          ? `Offline cached street location: ${liveStreetAddress}.`
          : `Offline GPS coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}.`,
        true
      );
      return;
    }
    setIsLocatingStreet(true);
    try {
      const res = await fetch(`/api/maps/geocode?lat=${lat}&lng=${lng}`);
      if (res.ok) {
        const data = (await res.json()) as {
          label?: string;
          fullAddress?: string;
          displayName?: string;
          road?: string;
        };
        const street =
          data.label || data.fullAddress || data.displayName || data.road || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        setOriginInput(street);
        setSelectedOriginCoord({ lat, lng });
        setMapCenter({ lat, lng });
        setZoom(18);
        onSpeakText(`You are at ${street}. I filled it as your starting street.`, true);
      }
    } catch {
      onSpeakText(`Live GPS position is ${lat.toFixed(5)}, ${lng.toFixed(5)}.`, true);
    } finally {
      setIsLocatingStreet(false);
    }
  };

  // Interactive pointer drag & tap-to-plot handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a, input')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      dragging: true,
      moved: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWorldX: centerWorld.x,
      startWorldY: centerWorld.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    const dx = e.clientX - dragStateRef.current.startClientX;
    const dy = e.clientY - dragStateRef.current.startClientY;
    if (Math.hypot(dx, dy) > 6) {
      dragStateRef.current.moved = true;
    }
    const nextLatLng = worldPxToLatLng(
      dragStateRef.current.startWorldX - dx,
      dragStateRef.current.startWorldY - dy,
      Math.min(zoom, MAX_ZOOM)
    );
    setMapCenter(nextLatLng);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    const wasDrag = dragStateRef.current.moved;
    dragStateRef.current.dragging = false;

    if (wasDrag) {
      setFollowLiveGps(false);
      onCenterChanged?.(mapCenter.lat, mapCenter.lng);
      return;
    }

    if (plotMode && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      const worldX = centerWorld.x - viewportSize.width / 2 + clickX;
      const worldY = centerWorld.y - viewportSize.height / 2 + clickY;
      const coord = worldPxToLatLng(worldX, worldY, effectiveZoom);
      addDraftWaypoint(coord.lat, coord.lng);
    }
  };

  const handleCenterOnMyGps = () => {
    onRequestCurrentGps();
    setFollowLiveGps(true);
    setLayerStyle('satellite');
    setZoom(20);
    if (gpsLatitude !== null && gpsLongitude !== null) {
      setMapCenter({ lat: gpsLatitude, lng: gpsLongitude });
      onCenterChanged?.(gpsLatitude, gpsLongitude);
      onSpeakText(
        liveStreetAddress
          ? `Satellite map locked 10 feet close on your live GPS near ${liveStreetAddress}.`
          : 'Satellite map locked 10 feet close on your live GPS for precise way tracking.',
        true
      );
    } else {
      onSpeakText(
        'Locking 10-foot close-up satellite view onto your live GPS signal now.',
        true
      );
    }
  };

  const handleDropPinAtCenterOrGps = () => {
    const lat = gpsLatitude ?? mapCenter.lat;
    const lng = gpsLongitude ?? mapCenter.lng;
    addDraftWaypoint(lat, lng);
  };

  const handleToggleRecordLiveTrail = () => {
    if (isRecordingTrail) {
      setIsRecordingTrail(false);
      onSpeakText(
        `Live walking route recording stopped with ${draftPoints.length} pins. Tap Save Route On Map to keep it.`,
        true
      );
      return;
    }
    onRequestCurrentGps();
    setComputedRoute(null);
    setIsRecordingTrail(true);
    if (gpsLatitude !== null && gpsLongitude !== null && draftPoints.length === 0) {
      setDraftPoints([
        {
          lat: Number(gpsLatitude.toFixed(6)),
          lng: Number(gpsLongitude.toFixed(6)),
          label: 'Start',
        },
      ]);
      setMapCenter({ lat: gpsLatitude, lng: gpsLongitude });
      setZoom(18);
    }
    onSpeakText(
      'Live walking route recording started. Walk normally and ClearWay will trace your path on the close-up map.',
      true
    );
  };

  const canSaveCurrentRoute = Boolean(computedRoute) || draftPoints.length >= 2;

  const handleSaveRouteClick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveCurrentRoute) {
      onSpeakText(
        'Calculate a free Valhalla walking route or tap at least 2 points on the map before saving.',
        true
      );
      return;
    }

    setIsCachingRouteTiles(true);
    if (computedRoute) {
      const name =
        routeTitle.trim() ||
        `${computedRoute.originLabel} to ${computedRoute.destinationLabel}`;
      onSaveMapRoute({
        name,
        originLabel: computedRoute.originLabel,
        destination: computedRoute.destinationLabel,
        coordinates: computedRoute.polylineCoordinates,
        totalMeters: computedRoute.totalDistanceMeters,
        estimatedMinutes: computedRoute.estimatedMinutes,
        steps: computedRoute.steps,
        routeSource: computedRoute.source,
      });
      if (!offlineMode && computedRoute.polylineCoordinates.length > 0) {
        const sampled = computedRoute.polylineCoordinates.filter(
          (_, idx) => idx % Math.max(1, Math.floor(computedRoute.polylineCoordinates.length / 8)) === 0
        );
        await cacheRouteTilesOffline(sampled);
      }
      setComputedRoute(null);
      setRouteTitle('');
      setIsCachingRouteTiles(false);
      return;
    }

    const name = routeTitle.trim() || `Street Route (${totalRouteMeters}m)`;
    onSaveMapRoute({
      name,
      destination: name,
      coordinates: draftPoints,
      totalMeters: totalRouteMeters,
      routeSource: 'map-plot',
    });
    setIsRecordingTrail(false);
    setRouteTitle('');

    if (!offlineMode) {
      await cacheRouteTilesOffline(draftPoints);
    }
    setIsCachingRouteTiles(false);
    setDraftPoints([]);
  };

  const userScreenPos =
    gpsLatitude !== null && gpsLongitude !== null
      ? projectToScreen(gpsLatitude, gpsLongitude)
      : null;

  const polylinePointsStr = displayedPolylineCoords
    .map((pt) => {
      const p = projectToScreen(pt.lat, pt.lng);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  const liveTrailPointsStr = liveBreadcrumbs
    .map((pt) => {
      const p = projectToScreen(pt.lat, pt.lng);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  // Active recorded route & obstacles to display on map (live recording, active return trip, or selected saved safe route)
  const activeReturnSafeRoute =
    recordedSafeRoutes.find((r) => r.id === activeReturnRouteId) ?? null;
  const highlightedSafeRoute =
    activeReturnSafeRoute ??
    recordedSafeRoutes.find((r) => r.id === selectedSafeRouteId) ??
    null;

  const displayedSafePath: RouteCoordinate[] = isRecordingSafeRoute
    ? recordingPath
    : activeReturnSafeRoute
      ? buildReverseReturnPath(activeReturnSafeRoute)
      : highlightedSafeRoute?.path ?? [];

  const displayedSafeObstacles: RecordedObstaclePin[] = isRecordingSafeRoute
    ? recordingObstacles
    : highlightedSafeRoute?.obstacles ?? [];

  const safePathPointsStr = displayedSafePath
    .map((pt) => {
      const p = projectToScreen(pt.lat, pt.lng);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  const liveRecordingMeters = computeRecordedPathMeters(recordingPath);

  const osmDeepLink = `https://www.openstreetmap.org/#map=${Math.min(19, zoom)}/${mapCenter.lat.toFixed(6)}/${mapCenter.lng.toFixed(6)}`;

  const cycleLayerStyle = () => {
    setLayerStyle((prev) =>
      prev === 'satellite' ? 'osm' : prev === 'osm' ? 'cartodb' : 'satellite'
    );
    setFailedTiles({});
  };

  const layerLabel =
    layerStyle === 'satellite' ? 'Satellite HD' : layerStyle === 'osm' ? 'OSM Street' : 'CartoDB Clear';

  return (
    <div className="p-5 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Route className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
              10-Foot Close-Up Satellite Way Tracker
            </h2>
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-400">
            Free Satellite HD locked 10ft closer on your live GPS path · Valhalla Pedestrian Routing · Nominatim · Photon.
          </p>
        </div>

        <a
          href={osmDeepLink}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-300 px-2.5 text-xs font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-amber-300 dark:hover:bg-white/10 shrink-0"
        >
          <span>Open OSM</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      {/* 100% Free Walking Route Planner with Photon Autocomplete & Nominatim Street Locator */}
      <form
        onSubmit={(e) => void handleComputeFromAddresses(e)}
        className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2 dark:border-white/10 dark:bg-white/[0.03]"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {/* Origin Input + Photon Autocomplete */}
          <div className="relative">
            <input
              type="text"
              value={originInput}
              onFocus={() => setShowOriginDropdown(true)}
              onBlur={() => window.setTimeout(() => setShowOriginDropdown(false), 180)}
              onChange={(e) => {
                setOriginInput(e.target.value);
                setSelectedOriginCoord(null);
                setShowOriginDropdown(true);
              }}
              placeholder={
                liveStreetAddress
                  ? `Start: ${liveStreetAddress.slice(0, 34)}`
                  : gpsLatitude !== null
                    ? 'Start: My Live GPS (or type street)'
                    : 'Start address (Photon autocomplete)'
              }
              aria-label="Route starting point address with free Photon suggestions"
              className="min-h-[42px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
            />
            {showOriginDropdown && originSuggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-30 mt-1 max-h-44 overflow-y-auto rounded-xl border border-stone-300 bg-white shadow-xl dark:border-white/20 dark:bg-[#11151B]">
                {originSuggestions.map((s, idx) => (
                  <li key={`${s.lat}-${s.lng}-${idx}`}>
                    <button
                      type="button"
                      onMouseDown={(ev) => {
                        ev.preventDefault();
                        setOriginInput(s.label);
                        setSelectedOriginCoord({ lat: s.lat, lng: s.lng });
                        setShowOriginDropdown(false);
                        setMapCenter({ lat: s.lat, lng: s.lng });
                      }}
                      className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs text-stone-800 hover:bg-amber-400/20 dark:text-stone-200 cursor-pointer"
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                      <span className="line-clamp-2">{s.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Destination Input + Photon Autocomplete */}
          <div className="relative">
            <input
              type="text"
              value={destinationInput}
              onFocus={() => setShowDestDropdown(true)}
              onBlur={() => window.setTimeout(() => setShowDestDropdown(false), 180)}
              onChange={(e) => {
                setDestinationInput(e.target.value);
                setSelectedDestCoord(null);
                setShowDestDropdown(true);
              }}
              placeholder="Destination (e.g., Central Station, Hospital)"
              aria-label="Route destination place with free Photon autocomplete"
              className="min-h-[42px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
            />
            {showDestDropdown && destSuggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-30 mt-1 max-h-44 overflow-y-auto rounded-xl border border-stone-300 bg-white shadow-xl dark:border-white/20 dark:bg-[#11151B]">
                {destSuggestions.map((s, idx) => (
                  <li key={`${s.lat}-${s.lng}-${idx}`}>
                    <button
                      type="button"
                      onMouseDown={(ev) => {
                        ev.preventDefault();
                        setDestinationInput(s.label);
                        setSelectedDestCoord({ lat: s.lat, lng: s.lng });
                        setShowDestDropdown(false);
                      }}
                      className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs text-stone-800 hover:bg-amber-400/20 dark:text-stone-200 cursor-pointer"
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                      <span className="line-clamp-2">{s.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={isComputingRoute || offlineMode || (!destinationInput.trim() && !selectedDestCoord)}
            aria-label="Calculate 100% free Valhalla walking route with step views"
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3.5 text-xs font-bold text-stone-950 hover:bg-amber-300 disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            {isComputingRoute ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {isComputingRoute ? 'Calculating Free Route...' : 'Get Free Walking Route (Valhalla)'}
            </span>
          </button>

          <button
            type="button"
            disabled={isLocatingStreet}
            onClick={() => void handleReverseGeocodeCurrentSpot()}
            aria-label="Find my current street address via free Nominatim geocoding"
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:bg-white/[0.04] dark:text-stone-200 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer"
          >
            <LocateFixed
              className={`h-3.5 w-3.5 text-emerald-500 ${isLocatingStreet ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>My Street</span>
          </button>

          {draftPoints.length >= 2 && !offlineMode && (
            <button
              type="button"
              disabled={isComputingRoute}
              onClick={() => void handleSnapPlottedPinsToValhalla()}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-400 bg-amber-400/15 px-3 text-xs font-bold text-amber-950 hover:bg-amber-400/25 dark:text-amber-300 whitespace-nowrap cursor-pointer"
            >
              <Route className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Snap Pins via Valhalla</span>
            </button>
          )}
        </div>

        {routeError && (
          <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
            {routeError}
          </p>
        )}
      </form>

      {/* Interactive Close-Up Free Tile Map Viewport (OSM + CartoDB Voyager + Esri Aerial Satellite) */}
      <div
        ref={containerRef}
        role="application"
        aria-label={`Close-up interactive open street map at zoom level ${zoom}. Drag to pan or tap to place walking route waypoints.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="relative h-72 sm:h-80 w-full overflow-hidden rounded-2xl border border-stone-300 bg-stone-900 select-none touch-none dark:border-white/15"
      >
        {/* Free Tile Base Layer (Satellite HD with crisp 20x/21x overzoom) */}
        {visibleTiles.map((tile) =>
          failedTiles[tile.key] ? (
            <div
              key={tile.key}
              style={{
                position: 'absolute',
                left: `${tile.left}px`,
                top: `${tile.top}px`,
                width: `${tile.size}px`,
                height: `${tile.size}px`,
              }}
              className="border border-white/5 bg-stone-800/90"
            />
          ) : (
            <img
              key={tile.key}
              src={tile.url}
              alt=""
              aria-hidden="true"
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setFailedTiles((prev) => ({ ...prev, [tile.key]: true }))}
              style={{
                position: 'absolute',
                left: `${tile.left}px`,
                top: `${tile.top}px`,
                width: `${tile.size}px`,
                height: `${tile.size}px`,
              }}
              className="pointer-events-none select-none max-w-none"
            />
          )
        )}

        {/* Live GPS Walking Breadcrumb Way-Trail */}
        {liveBreadcrumbs.length >= 2 && (
          <svg
            aria-hidden="true"
            width={viewportSize.width}
            height={viewportSize.height}
            className="pointer-events-none absolute inset-0"
          >
            <polyline
              points={liveTrailPointsStr}
              fill="none"
              stroke="rgba(16,185,129,0.9)"
              strokeWidth="4"
              strokeDasharray="6 4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}

        {/* Exact Valhalla / Plotted / Saved Footpath Polyline Overlay */}
        {displayedPolylineCoords.length >= 2 && (
          <svg
            aria-hidden="true"
            width={viewportSize.width}
            height={viewportSize.height}
            className="pointer-events-none absolute inset-0"
          >
            <polyline
              points={polylinePointsStr}
              fill="none"
              stroke="rgba(12,10,9,0.8)"
              strokeWidth="8.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={polylinePointsStr}
              fill="none"
              stroke={isShowingSavedRoute ? '#38BDF8' : '#FBBF24'}
              strokeWidth="4.5"
              strokeDasharray={draftPoints.length >= 2 ? '10 6' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}

        {/* Clickable Numbered Step Markers for Computed / Saved Routes */}
        {displayedRouteSteps.map((st, idx) => {
          if (typeof st.lat !== 'number' || typeof st.lng !== 'number') return null;
          const pos = projectToScreen(st.lat, st.lng);
          if (
            pos.x < -24 ||
            pos.x > viewportSize.width + 24 ||
            pos.y < -24 ||
            pos.y > viewportSize.height + 24
          ) {
            return null;
          }
          const isSelected = idx === safeStepIndex;
          const isStart = idx === 0;
          const isEnd = idx === displayedRouteSteps.length - 1 && idx > 0;
          return (
            <button
              key={st.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPreviewStepIndex(idx);
                onSpeakText(`Step ${idx + 1}: ${st.instruction}`, true);
              }}
              aria-label={`Select route step ${idx + 1}: ${st.instruction}`}
              style={{
                left: `${pos.x}px`,
                top: `${pos.y}px`,
                transform: 'translate(-50%, -50%)',
              }}
              className={`absolute flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-extrabold shadow-md transition-transform cursor-pointer ${
                isSelected
                  ? 'z-20 scale-125 bg-amber-400 text-stone-950 ring-2 ring-stone-950'
                  : isStart
                    ? 'z-10 bg-emerald-600 text-white'
                    : isEnd
                      ? 'z-10 bg-red-600 text-white'
                      : 'z-10 bg-stone-900/90 text-white'
              }`}
            >
              {isStart ? 'S' : isEnd ? 'E' : idx + 1}
            </button>
          );
        })}

        {/* Recorded Safe Route Path Overlay (Emerald Outbound / Gold Reversed Safe Return) */}
        {displayedSafePath.length >= 2 && (
          <svg
            aria-hidden="true"
            width={viewportSize.width}
            height={viewportSize.height}
            className="pointer-events-none absolute inset-0 z-[12]"
          >
            <polyline
              points={safePathPointsStr}
              fill="none"
              stroke="rgba(12,10,9,0.85)"
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={safePathPointsStr}
              fill="none"
              stroke={activeReturnSafeRoute ? '#F59E0B' : '#10B981'}
              strokeWidth="5"
              strokeDasharray={activeReturnSafeRoute ? '10 6' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}

        {/* Recorded Route Start (A) & Turn-Around (B) Markers */}
        {displayedSafePath.length >= 1 && (() => {
          const startPt = displayedSafePath[0];
          const endPt = displayedSafePath[displayedSafePath.length - 1];
          const startPos = projectToScreen(startPt.lat, startPt.lng);
          const endPos =
            displayedSafePath.length >= 2 ? projectToScreen(endPt.lat, endPt.lng) : null;
          return (
            <>
              <div
                style={{
                  left: `${startPos.x}px`,
                  top: `${startPos.y}px`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="pointer-events-none absolute z-[15] flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-[10px] font-black text-white shadow-md"
              >
                {activeReturnSafeRoute ? 'B' : 'A'}
              </div>
              {endPos && (
                <div
                  style={{
                    left: `${endPos.x}px`,
                    top: `${endPos.y}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="pointer-events-none absolute z-[15] flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-amber-500 text-[10px] font-black text-stone-950 shadow-md"
                >
                  {activeReturnSafeRoute ? 'A' : 'B'}
                </div>
              )}
            </>
          );
        })()}

        {/* Clickable Recorded Obstacle Warning Pins on the Map */}
        {displayedSafeObstacles.map((pin) => {
          const pos = projectToScreen(pin.lat, pin.lng);
          if (
            pos.x < -24 ||
            pos.x > viewportSize.width + 24 ||
            pos.y < -24 ||
            pos.y > viewportSize.height + 24
          ) {
            return null;
          }
          const isReturn = Boolean(activeReturnSafeRoute);
          const sideForUser = isReturn ? mirrorZoneForReturn(pin.zone) : pin.zone;
          const badgeColor =
            pin.severity === 'high'
              ? 'bg-red-600 text-white ring-red-300/70'
              : 'bg-orange-500 text-stone-950 ring-amber-200/80';

          return (
            <button
              key={pin.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isReturn) {
                  const warn = buildReturnObstacleWarning(pin);
                  onSpeakText(warn.spokenMessage, true);
                } else {
                  onSpeakText(
                    `Recorded obstacle: ${pin.name} on your ${sideForUser}. ${pin.avoidanceTip}`,
                    true
                  );
                }
              }}
              title={`${pin.name} (${sideForUser}${isReturn ? ' on return' : ''})`}
              aria-label={`Recorded obstacle ${pin.name} on ${sideForUser}. Tap to hear safe avoidance cue.`}
              style={{
                left: `${pos.x}px`,
                top: `${pos.y}px`,
                transform: 'translate(-50%, -50%)',
              }}
              className={`absolute z-[18] flex h-7 w-7 items-center justify-center rounded-full border-2 border-white ring-2 shadow-lg transition-transform hover:scale-110 cursor-pointer ${badgeColor}`}
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          );
        })}

        {/* Draft Pin Markers when plotting manually */}
        {draftPoints.length === 1 && (() => {
          const pos = projectToScreen(draftPoints[0].lat, draftPoints[0].lng);
          return (
            <div
              style={{
                left: `${pos.x}px`,
                top: `${pos.y}px`,
                transform: 'translate(-50%, -50%)',
              }}
              className="pointer-events-none absolute z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-[11px] font-extrabold text-white shadow-md"
            >
              S
            </div>
          );
        })()}

        {/* Live Pulsing Blue GPS User Dot + 10-Foot Precision Ring + Compass Direction Beam */}
        {userScreenPos && (
          <div
            style={{
              left: `${userScreenPos.x}px`,
              top: `${userScreenPos.y}px`,
              transform: 'translate(-50%, -50%)',
            }}
            className="pointer-events-none absolute z-20 flex items-center justify-center"
          >
            {/* 10-Foot (3m) Close-Up Live Tracking Zone */}
            <div
              style={{
                width: `${Math.round(tenFootRadiusPx * 2)}px`,
                height: `${Math.round(tenFootRadiusPx * 2)}px`,
              }}
              className="absolute rounded-full border-2 border-dashed border-emerald-400/90 bg-emerald-400/12 shadow-[0_0_16px_rgba(16,185,129,0.35)]"
            >
              <span className="absolute -top-4 left-1/2 -translate-x-1/2 rounded bg-stone-950/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300">
                10ft
              </span>
            </div>
            <span className="absolute h-10 w-10 rounded-full bg-sky-500/35 animate-ping" />
            {compassHeading !== null && (
              <div
                style={{ transform: `rotate(${compassHeading}deg)` }}
                className="absolute -top-6 flex flex-col items-center"
              >
                <div className="h-0 w-0 border-x-[7px] border-b-[14px] border-x-transparent border-b-amber-400" />
              </div>
            )}
            <span className="relative h-4 w-4 rounded-full border-2 border-white bg-sky-500 shadow-lg" />
          </div>
        )}

        {/* Top-Left Free Map Layer Switcher, 10ft Satellite Lock & Live Follow Toggle */}
        <div className="absolute left-2.5 top-2.5 z-10 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={cycleLayerStyle}
            aria-label="Switch free map tile layer between Satellite HD, OSM Street, and CartoDB Voyager"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/25 bg-stone-950/90 px-3 text-xs font-bold text-white hover:bg-stone-900 shadow cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span>{layerLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !followLiveGps;
              setFollowLiveGps(next);
              if (next) {
                onRequestCurrentGps();
                setZoom(20);
                if (gpsLatitude !== null && gpsLongitude !== null) {
                  setMapCenter({ lat: gpsLatitude, lng: gpsLongitude });
                }
              }
            }}
            aria-pressed={followLiveGps}
            aria-label={followLiveGps ? 'Live 10-foot GPS tracking lock is ON' : 'Lock satellite map to follow live GPS 10 feet close'}
            className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl border px-2.5 font-mono text-[11px] font-bold shadow cursor-pointer ${
              followLiveGps
                ? 'border-emerald-400/70 bg-emerald-950/90 text-emerald-300'
                : 'border-white/20 bg-stone-950/85 text-amber-300'
            }`}
          >
            <span>{zoom}x · {followLiveGps ? '10ft Live Lock' : 'Free Pan'}</span>
          </button>
        </div>

        {/* Right-Side Zoom & Recenter Controls */}
        <div className="absolute right-2.5 top-2.5 z-10 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 1))}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Zoom closer into street map"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-stone-950/90 text-white hover:bg-stone-900 disabled:opacity-45 shadow cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 1))}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Zoom out street map"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-stone-950/90 text-white hover:bg-stone-900 disabled:opacity-45 shadow cursor-pointer"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleCenterOnMyGps}
            aria-label="Center close-up street map on my live GPS location"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/60 bg-stone-950/90 text-amber-400 hover:bg-stone-900 shadow cursor-pointer"
          >
            <LocateFixed className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Bottom Status Bar inside Map */}
        <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-stone-950/88 px-3 py-1.5 text-[11px] font-medium text-stone-100 backdrop-blur-sm">
          <span className="truncate font-semibold">
            {computedRoute
              ? `Valhalla Walking Route: ${computedRoute.steps.length} steps · ${totalRouteMeters}m (~${computedRoute.estimatedMinutes} min)`
              : draftPoints.length > 0
                ? `Plotting Route: ${draftPoints.length} pins · ${totalRouteMeters}m (~${Math.max(1, Math.round(totalRouteMeters / 75))} min)`
                : isShowingSavedRoute && activeRoute
                  ? `Saved Route: ${activeRoute.name} (${activeRoute.totalDistanceText})`
                  : plotMode
                    ? 'Tap anywhere to drop pins or search with Photon above'
                    : 'Drag to explore close-up open streets'}
          </span>
          <span className="font-mono tabular-nums text-stone-300">
            {mapCenter.lat.toFixed(4)}, {mapCenter.lng.toFixed(4)}
          </span>
        </div>
      </div>

      {/* Route Plotting & Live GPS Trail Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setPlotMode((p) => !p)}
          aria-pressed={plotMode}
          aria-label={
            plotMode
              ? 'Tap-to-Plot Route is active. Tap to switch to pan only.'
              : 'Enable Tap-to-Plot Route on close-up map'
          }
          className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold cursor-pointer ${
            plotMode
              ? 'border-amber-400 bg-amber-400/15 text-amber-950 dark:text-amber-300'
              : 'border-stone-300 text-stone-800 dark:border-white/15 dark:text-stone-200'
          }`}
        >
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{plotMode ? 'Plot: ON' : 'Plot: OFF'}</span>
        </button>

        <button
          type="button"
          onClick={handleToggleRecordLiveTrail}
          aria-pressed={isRecordingTrail}
          aria-label={
            isRecordingTrail
              ? 'Stop recording live GPS walking route'
              : 'Record live walking route using GPS as you walk'
          }
          className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold cursor-pointer ${
            isRecordingTrail
              ? 'border-red-500 bg-red-600 text-white'
              : 'border-stone-300 text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10'
          }`}
        >
          <Radio
            className={`h-3.5 w-3.5 shrink-0 ${isRecordingTrail ? 'animate-pulse' : ''}`}
            aria-hidden="true"
          />
          <span>{isRecordingTrail ? 'Stop Rec' : 'Record Walk'}</span>
        </button>

        <button
          type="button"
          onClick={handleDropPinAtCenterOrGps}
          aria-label="Drop a route waypoint pin at my current location"
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-stone-300 px-2.5 text-xs font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
        >
          <Navigation className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
          <span>Pin Here</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDraftPoints((prev) => prev.slice(0, -1))}
            disabled={draftPoints.length === 0}
            aria-label="Undo last map waypoint pin"
            className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-100 disabled:opacity-40 dark:border-white/15 dark:text-stone-300 dark:hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setDraftPoints([]);
              setComputedRoute(null);
              setRouteError(null);
              setIsRecordingTrail(false);
            }}
            disabled={draftPoints.length === 0 && !computedRoute}
            aria-label="Clear plotted or computed route"
            className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-stone-300 text-stone-700 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40 dark:border-white/15 dark:text-stone-300 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Record Route & Obstacles for Safe Return Guidance (Dedicated Safety Module) */}
      {onToggleRecordSafeRoute && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/[0.06] p-3.5 space-y-3 dark:border-emerald-400/25 dark:bg-emerald-500/[0.08]">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                  Record Route &amp; Obstacles for Safe Return
                </h3>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-300">
                Records your walking path and pins every camera-detected obstacle on the map so coming back on the same way warns you in advance with left/right mirrored.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleRecordSafeRoute}
              aria-pressed={isRecordingSafeRoute}
              className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 text-xs font-bold shadow-sm transition-colors cursor-pointer ${
                isRecordingSafeRoute
                  ? 'bg-red-600 text-white hover:bg-red-500'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              <Radio
                className={`h-4 w-4 shrink-0 ${isRecordingSafeRoute ? 'animate-pulse' : ''}`}
                aria-hidden="true"
              />
              <span>
                {isRecordingSafeRoute
                  ? `Stop & Save Safe Route (${recordingObstacles.length} obstacles · ${liveRecordingMeters}m)`
                  : 'Start Recording Route & Obstacles'}
              </span>
            </button>

            {isRecordingSafeRoute && onPinCurrentObstacle && (
              <button
                type="button"
                onClick={onPinCurrentObstacle}
                aria-label="Pin current camera obstacle onto the recorded route map"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-400 bg-amber-400/20 px-3 text-xs font-bold text-amber-950 hover:bg-amber-400/30 dark:text-amber-200 cursor-pointer"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Pin Obstacle</span>
              </button>
            )}
          </div>

          {activeReturnSafeRoute && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/70 bg-amber-400/15 px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-950 dark:text-amber-200 truncate">
                  Safe Return Active: {activeReturnSafeRoute.name}
                </p>
                <p className="text-[11px] text-stone-700 dark:text-stone-300">
                  Watching {activeReturnSafeRoute.obstacles.length} recorded obstacles (left/right mirrored for return).
                </p>
              </div>
              {onStopSafeReturn && (
                <button
                  type="button"
                  onClick={onStopSafeReturn}
                  className="inline-flex min-h-[36px] items-center rounded-lg bg-stone-950 px-3 text-xs font-bold text-white hover:bg-stone-800 dark:bg-amber-400 dark:text-stone-950 cursor-pointer shrink-0"
                >
                  Stop Return
                </button>
              )}
            </div>
          )}

          {recordedSafeRoutes.length > 0 && (
            <ul className="space-y-2">
              {recordedSafeRoutes.map((route) => {
                const isReturning = route.id === activeReturnRouteId;
                const isSelected = route.id === selectedSafeRouteId;
                return (
                  <li
                    key={route.id}
                    className={`rounded-xl border p-2.5 transition-colors ${
                      isReturning
                        ? 'border-amber-400 bg-amber-400/15'
                        : isSelected
                          ? 'border-emerald-500/60 bg-white dark:bg-white/[0.06]'
                          : 'border-stone-200 bg-white/80 dark:border-white/10 dark:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSafeRoute?.(route.id);
                          if (route.path[0]) {
                            setFollowLiveGps(false);
                            setMapCenter({ lat: route.path[0].lat, lng: route.path[0].lng });
                            setZoom(19);
                          }
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <p className="text-xs font-bold text-stone-950 dark:text-stone-50 truncate">
                          {route.name}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-stone-600 dark:text-stone-400">
                          {route.totalMeters}m · {route.obstacles.length} obstacle{route.obstacles.length === 1 ? '' : 's'} · {route.path.length} pts
                        </p>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {onStartSafeReturn && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isReturning) {
                                onStopSafeReturn?.();
                              } else {
                                onStartSafeReturn(route);
                                const backStart = route.path[route.path.length - 1] ?? route.path[0];
                                if (backStart) {
                                  setMapCenter({ lat: backStart.lat, lng: backStart.lng });
                                  setZoom(20);
                                }
                              }
                            }}
                            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold cursor-pointer ${
                              isReturning
                                ? 'bg-amber-500 text-stone-950'
                                : 'bg-stone-900 text-white hover:bg-stone-800 dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300'
                            }`}
                          >
                            <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{isReturning ? 'Returning' : 'Guide Back'}</span>
                          </button>
                        )}

                        {onSpeakReturnBriefing && (
                          <button
                            type="button"
                            onClick={() => onSpeakReturnBriefing(route)}
                            aria-label={`Hear all recorded obstacles on return way for ${route.name}`}
                            className="inline-flex min-h-[34px] w-[34px] items-center justify-center rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-100 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}

                        {onDeleteSafeRoute && (
                          <button
                            type="button"
                            onClick={() => onDeleteSafeRoute(route.id)}
                            aria-label={`Delete recorded safe route ${route.name}`}
                            className="inline-flex min-h-[34px] w-[34px] items-center justify-center rounded-lg border border-stone-300 text-stone-600 hover:bg-red-500/10 hover:text-red-500 dark:border-white/15 dark:text-stone-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Save Route Directly On Map (Preserves all Turn Steps, Bearings & Coordinates + Caches Offline Tiles!) */}
      <form
        onSubmit={(e) => void handleSaveRouteClick(e)}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
      >
        <input
          type="text"
          value={routeTitle}
          onChange={(e) => setRouteTitle(e.target.value)}
          placeholder={
            canSaveCurrentRoute
              ? `Name this ${totalRouteMeters}m route (e.g., Home to Pharmacy)`
              : 'Get Free Walking Route or plot 2+ pins, then save...'
          }
          aria-label="Route name to save on close-up street map"
          className="min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
        />
        <button
          type="submit"
          disabled={!canSaveCurrentRoute || isCachingRouteTiles}
          aria-label="Save route on close-up street map for instant offline and step-photo reuse"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-45 whitespace-nowrap cursor-pointer"
        >
          <BookmarkCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{isCachingRouteTiles ? 'Saving...' : 'Save Route On Map'}</span>
        </button>
      </form>

      {/* Free Step-by-Step Street View Gallery (Panoramax + Wikimedia + 19x Esri Aerial) */}
      {displayedRouteSteps.length > 0 && activePreviewStep && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-amber-500 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                {computedRoute
                  ? 'Free Route Step Views'
                  : isShowingSavedRoute && activeRoute
                    ? `Saved Route Step Views: ${activeRoute.name}`
                    : 'Plotted Route Step Views'}
              </h3>
            </div>

            <div className="flex items-center gap-1.5">
              {isShowingSavedRoute && !offlineMode && (
                <button
                  type="button"
                  disabled={isComputingRoute}
                  onClick={() => void handleRefreshSavedRouteLive()}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 px-2.5 text-[11px] font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-amber-300 dark:hover:bg-white/10 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isComputingRoute ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Refresh Valhalla</span>
                </button>
              )}
              <button
                type="button"
                data-instant-action="true"
                onClick={() => {
                  const summary = displayedRouteSteps
                    .slice(0, 6)
                    .map((s, i) => `Step ${i + 1}: ${s.instruction} (${s.distanceMeters} meters).`)
                    .join(' ');
                  onSpeakText(
                    `Route has ${displayedRouteSteps.length} steps totaling ${totalRouteMeters} meters. ${summary}`,
                    true
                  );
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 text-xs font-bold text-amber-700 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-400/10 cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Speak All</span>
              </button>
            </div>
          </div>

          <StepStreetViewCard
            step={activePreviewStep}
            stepNumber={safeStepIndex + 1}
            totalSteps={displayedRouteSteps.length}
            offlineMode={offlineMode}
            onSpeakText={onSpeakText}
          />

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={safeStepIndex <= 0}
              onClick={() => {
                const nextIdx = Math.max(0, safeStepIndex - 1);
                setPreviewStepIndex(nextIdx);
                const s = displayedRouteSteps[nextIdx];
                if (s) {
                  if (typeof s.lat === 'number' && typeof s.lng === 'number') {
                    setMapCenter({ lat: s.lat, lng: s.lng });
                  }
                  onSpeakText(`Step ${nextIdx + 1}: ${s.instruction}`, true);
                }
              }}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-stone-300 px-3 text-xs font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-40 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Prev Step</span>
            </button>

            <span className="font-mono text-xs font-bold tabular-nums text-stone-600 dark:text-stone-400">
              Step {safeStepIndex + 1} / {displayedRouteSteps.length}
            </span>

            <button
              type="button"
              disabled={safeStepIndex >= displayedRouteSteps.length - 1}
              onClick={() => {
                const nextIdx = Math.min(displayedRouteSteps.length - 1, safeStepIndex + 1);
                setPreviewStepIndex(nextIdx);
                const s = displayedRouteSteps[nextIdx];
                if (s) {
                  if (typeof s.lat === 'number' && typeof s.lng === 'number') {
                    setMapCenter({ lat: s.lat, lng: s.lng });
                  }
                  onSpeakText(`Step ${nextIdx + 1}: ${s.instruction}`, true);
                }
              }}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-stone-900 px-3 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-40 dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300 cursor-pointer"
            >
              <span>Next Step</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <ol
            aria-label="Turn-by-turn walking steps with free street view previews"
            className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-stone-200 bg-stone-50 p-2 dark:border-white/10 dark:bg-white/[0.02]"
          >
            {displayedRouteSteps.map((st, idx) => {
              const selected = idx === safeStepIndex;
              return (
                <li key={st.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewStepIndex(idx);
                      if (typeof st.lat === 'number' && typeof st.lng === 'number') {
                        setMapCenter({ lat: st.lat, lng: st.lng });
                      }
                      onSpeakText(`Step ${idx + 1}: ${st.instruction}`, true);
                    }}
                    className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-400/20 font-bold text-stone-950 ring-1 ring-amber-400 dark:text-amber-200'
                        : 'text-stone-700 hover:bg-stone-200/70 dark:text-stone-300 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="line-clamp-2">
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                        {idx + 1}.
                      </span>{' '}
                      {st.instruction}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
                      {st.distanceMeters}m
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
