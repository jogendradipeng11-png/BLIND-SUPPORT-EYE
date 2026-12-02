import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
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
  Trash2,
  Volume2,
} from 'lucide-react';
import type { RouteCoordinate, RouteWaypoint, SavedRoute } from '../types/navigation';
import {
  cacheRouteTilesOffline,
  calculateBearingDegrees,
  cardinalFromBearing,
  haversineDistanceMeters,
  latLngToWorldPx,
  worldPxToLatLng,
} from '../lib/offlineMapStore';
import { RealGoogleStreetMapView } from './RealGoogleStreetMapView';
import { StepStreetViewCard } from './StepStreetViewCard';

export interface SaveMapRoutePayload {
  name: string;
  originLabel?: string;
  destination: string;
  coordinates: RouteCoordinate[];
  totalMeters: number;
  estimatedMinutes?: number;
  steps?: RouteWaypoint[];
  routeSource?: 'google-routes' | 'map-plot';
}

interface InteractiveStreetMapProps {
  centerLat: number;
  centerLng: number;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  compassHeading: number | null;
  activeRoute: SavedRoute | null;
  offlineMode: boolean;
  languageCode?: string;
  onSaveMapRoute: (params: SaveMapRoutePayload) => void;
  onRequestCurrentGps: () => void;
  onSpeakText: (text: string, urgent?: boolean) => void;
  onCenterChanged?: (lat: number, lng: number) => void;
}

interface ComputedGoogleRouteState {
  originLabel: string;
  destinationLabel: string;
  totalDistanceMeters: number;
  estimatedMinutes: number;
  polylineCoordinates: RouteCoordinate[];
  steps: RouteWaypoint[];
}

const TILE_SIZE = 256;
const MIN_ZOOM = 14;
const MAX_ZOOM = 20;
const CLIENT_GOOGLE_MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

export function InteractiveStreetMap({
  centerLat,
  centerLng,
  gpsLatitude,
  gpsLongitude,
  compassHeading,
  activeRoute,
  offlineMode,
  languageCode = 'en-US',
  onSaveMapRoute,
  onRequestCurrentGps,
  onSpeakText,
  onCenterChanged,
}: InteractiveStreetMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 420, height: 320 });
  const [mapCenter, setMapCenter] = useState({ lat: centerLat, lng: centerLng });
  const [zoom, setZoom] = useState<number>(17);
  const [layerStyle, setLayerStyle] = useState<'street' | 'satellite' | 'hybrid'>('street');
  const [plotMode, setPlotMode] = useState<boolean>(true);
  const [isRecordingTrail, setIsRecordingTrail] = useState<boolean>(false);
  const [draftPoints, setDraftPoints] = useState<RouteCoordinate[]>([]);
  const [routeTitle, setRouteTitle] = useState<string>('');
  const [failedTiles, setFailedTiles] = useState<Record<string, boolean>>({});
  const [isCachingRouteTiles, setIsCachingRouteTiles] = useState<boolean>(false);

  // Real Google Maps Platform state (Routes API v2 + Street View Static API)
  const [serverGoogleMapsEnabled, setServerGoogleMapsEnabled] = useState<boolean>(
    Boolean(CLIENT_GOOGLE_MAPS_KEY)
  );
  const [originInput, setOriginInput] = useState<string>('');
  const [destinationInput, setDestinationInput] = useState<string>('');
  const [isComputingGoogleRoute, setIsComputingGoogleRoute] = useState<boolean>(false);
  const [googleRouteError, setGoogleRouteError] = useState<string | null>(null);
  const [computedGoogleRoute, setComputedGoogleRoute] =
    useState<ComputedGoogleRouteState | null>(null);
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

  // Check server-side Google Maps Platform proxy configuration on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/maps/config')
      .then((res) => res.json())
      .then((data: { googleMapsEnabled?: boolean }) => {
        if (!cancelled && typeof data.googleMapsEnabled === 'boolean') {
          setServerGoogleMapsEnabled(data.googleMapsEnabled);
        }
      })
      .catch(() => {
        // fallback cleanly
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Use real Google Maps JS SDK when client key is present and online
  const useRealGoogleMap = Boolean(CLIENT_GOOGLE_MAPS_KEY) && !offlineMode;
  const canCallGoogleRoutes = serverGoogleMapsEnabled && !offlineMode;

  // Sync external region center changes cleanly
  useEffect(() => {
    setMapCenter({ lat: centerLat, lng: centerLng });
  }, [centerLat, centerLng]);

  // Center on active saved route when user picks a saved route with map coordinates
  useEffect(() => {
    if (
      activeRoute &&
      draftPoints.length === 0 &&
      !computedGoogleRoute
    ) {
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

  // Track exact container pixel dimensions for fallback tile projection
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

  const centerWorld = useMemo(
    () => latLngToWorldPx(mapCenter.lat, mapCenter.lng, Math.min(zoom, 19)),
    [mapCenter.lat, mapCenter.lng, zoom]
  );

  const projectToScreen = (lat: number, lng: number) => {
    const pt = latLngToWorldPx(lat, lng, Math.min(zoom, 19));
    return {
      x: pt.x - centerWorld.x + viewportSize.width / 2,
      y: pt.y - centerWorld.y + viewportSize.height / 2,
    };
  };

  // Fallback raster tiles ONLY used when Google Maps JS key is not configured or Offline Mode is on
  const visibleTiles = useMemo(() => {
    if (useRealGoogleMap) return [];
    const tileZoom = Math.min(zoom, 19);
    const topLeftWorldX = centerWorld.x - viewportSize.width / 2;
    const topLeftWorldY = centerWorld.y - viewportSize.height / 2;
    const minTileX = Math.floor(topLeftWorldX / TILE_SIZE) - 1;
    const maxTileX = Math.floor((topLeftWorldX + viewportSize.width) / TILE_SIZE) + 1;
    const minTileY = Math.floor(topLeftWorldY / TILE_SIZE) - 1;
    const maxTileY = Math.floor((topLeftWorldY + viewportSize.height) / TILE_SIZE) + 1;
    const maxIndex = Math.pow(2, tileZoom);

    const tiles: Array<{ key: string; url: string; left: number; top: number }> = [];
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      if (ty < 0 || ty >= maxIndex) continue;
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const wrappedX = ((tx % maxIndex) + maxIndex) % maxIndex;
        const left = tx * TILE_SIZE - topLeftWorldX;
        const top = ty * TILE_SIZE - topLeftWorldY;
        const url =
          layerStyle === 'satellite' || layerStyle === 'hybrid'
            ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${tileZoom}/${ty}/${wrappedX}`
            : `https://tile.openstreetmap.org/${tileZoom}/${wrappedX}/${ty}.png`;
        tiles.push({
          key: `${layerStyle}-${tileZoom}-${wrappedX}-${ty}`,
          url,
          left,
          top,
        });
      }
    }
    return tiles;
  }, [
    centerWorld.x,
    centerWorld.y,
    layerStyle,
    useRealGoogleMap,
    viewportSize.height,
    viewportSize.width,
    zoom,
  ]);

  // Determine active steps & polyline to preview:
  // Priority 1: Newly computed exact Google walking route
  // Priority 2: User-plotted / GPS-recorded draft waypoints
  // Priority 3: Currently selected Saved Route (including previously saved Google routes!)
  const displayedRouteSteps: RouteWaypoint[] = useMemo(() => {
    if (computedGoogleRoute) return computedGoogleRoute.steps;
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
  }, [activeRoute?.steps, computedGoogleRoute, draftPoints]);

  // Compliance: only render Google Routes polylines on the real Google Map (never overlaid onto OSM tiles)
  const displayedPolylineCoords: RouteCoordinate[] = useMemo(() => {
    if (computedGoogleRoute) {
      return useRealGoogleMap ? computedGoogleRoute.polylineCoordinates : [];
    }
    if (draftPoints.length > 0) return draftPoints;
    if (activeRoute?.routeSource === 'google-routes' && !useRealGoogleMap) {
      // ToS compliance: don't draw Google Routes polylines on non-Google raster tiles
      return [];
    }
    return activeRoute?.coordinates ?? [];
  }, [activeRoute, computedGoogleRoute, draftPoints, useRealGoogleMap]);

  const isShowingSavedRoute =
    !computedGoogleRoute &&
    draftPoints.length === 0 &&
    Boolean(activeRoute && activeRoute.steps.length > 0);

  const totalRouteMeters = useMemo(() => {
    if (computedGoogleRoute) return computedGoogleRoute.totalDistanceMeters;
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
  }, [activeRoute, computedGoogleRoute, draftPoints]);

  const safeStepIndex =
    displayedRouteSteps.length > 0
      ? Math.max(0, Math.min(previewStepIndex, displayedRouteSteps.length - 1))
      : 0;
  const activePreviewStep = displayedRouteSteps[safeStepIndex] ?? null;

  const addDraftWaypoint = (lat: number, lng: number) => {
    setComputedGoogleRoute(null);
    setGoogleRouteError(null);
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
        'Start pin placed on the close-up map. Tap your destination or another stop along your path.',
        true
      );
    } else {
      const prevPt = updated[updated.length - 2];
      const segMeters = Math.round(haversineDistanceMeters(prevPt, nextPt));
      const bearing = calculateBearingDegrees(prevPt, nextPt);
      onSpeakText(
        `Waypoint ${updated.length} added, ${segMeters} meters ${cardinalFromBearing(bearing)}. ${
          canCallGoogleRoutes
            ? 'Tap Snap Exact Google Route for sidewalk directions and Street View photos, or Save Route On Map.'
            : 'Tap Save Route On Map when finished.'
        }`,
        true
      );
    }
  };

  // Call server-side Google Maps Platform Routes API v2 proxy
  const requestExactGoogleRoute = async (params: {
    origin: string | { lat: number; lng: number };
    destination: string | { lat: number; lng: number };
    intermediates?: Array<{ lat: number; lng: number }>;
    originLabel: string;
    destinationLabel: string;
  }) => {
    if (offlineMode) {
      const msg =
        'Offline Mode is active. Switch Online to compute fresh Google Maps walking routes and Street View photos.';
      setGoogleRouteError(msg);
      onSpeakText(msg, true);
      return;
    }

    setIsComputingGoogleRoute(true);
    setGoogleRouteError(null);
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
        const msg =
          data?.error || 'Could not calculate the exact Google Maps walking route.';
        setGoogleRouteError(msg);
        onSpeakText(msg, true);
        return;
      }

      const steps: RouteWaypoint[] = Array.isArray(data.steps) ? data.steps : [];
      const poly: RouteCoordinate[] = Array.isArray(data.polylineCoordinates)
        ? data.polylineCoordinates
        : [];

      const computed: ComputedGoogleRouteState = {
        originLabel: params.originLabel,
        destinationLabel: params.destinationLabel,
        totalDistanceMeters: Number(data.totalDistanceMeters || 0),
        estimatedMinutes: Number(data.estimatedMinutes || 1),
        polylineCoordinates: poly,
        steps,
      };
      setComputedGoogleRoute(computed);
      setDraftPoints([]);
      setPreviewStepIndex(0);
      if (!routeTitle.trim()) {
        setRouteTitle(`${params.originLabel} to ${params.destinationLabel}`);
      }
      if (data.originCoords?.lat && data.originCoords?.lng) {
        setMapCenter({ lat: data.originCoords.lat, lng: data.originCoords.lng });
        onCenterChanged?.(data.originCoords.lat, data.originCoords.lng);
      }
      const distText =
        computed.totalDistanceMeters >= 1000
          ? `${(computed.totalDistanceMeters / 1000).toFixed(2)} kilometers`
          : `${computed.totalDistanceMeters} meters`;
      const firstStep = steps[0]?.instruction || '';
      onSpeakText(
        `Exact Google walking route ready: ${distText}, about ${computed.estimatedMinutes} minutes, ${steps.length} steps with real Street View images. Step 1: ${firstStep}`,
        true
      );
    } catch {
      const msg = 'Unable to reach the Google Maps route service right now.';
      setGoogleRouteError(msg);
      onSpeakText(msg, true);
    } finally {
      setIsComputingGoogleRoute(false);
    }
  };

  const handleComputeFromAddresses = async (e: React.FormEvent) => {
    e.preventDefault();
    const dest = destinationInput.trim();
    if (!dest) {
      onSpeakText('Enter a destination place or address to calculate an exact Google walking route.', true);
      return;
    }

    const originText = originInput.trim();
    let originPayload: string | { lat: number; lng: number };
    let originLabel: string;

    if (originText) {
      originPayload = originText;
      originLabel = originText;
    } else if (gpsLatitude !== null && gpsLongitude !== null) {
      originPayload = { lat: gpsLatitude, lng: gpsLongitude };
      originLabel = 'Current GPS';
    } else if (draftPoints.length > 0) {
      originPayload = { lat: draftPoints[0].lat, lng: draftPoints[0].lng };
      originLabel = 'Start Pin';
    } else {
      originPayload = { lat: mapCenter.lat, lng: mapCenter.lng };
      originLabel = 'Map Center';
    }

    await requestExactGoogleRoute({
      origin: originPayload,
      destination: dest,
      originLabel,
      destinationLabel: dest,
    });
  };

  const handleSnapPlottedPinsToGoogleRoute = async () => {
    if (draftPoints.length < 2) return;
    const first = draftPoints[0];
    const last = draftPoints[draftPoints.length - 1];
    const intermediates = draftPoints.slice(1, -1).map((p) => ({ lat: p.lat, lng: p.lng }));
    await requestExactGoogleRoute({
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
      onSpeakText('This saved route does not have map coordinates yet. Enter origin and destination above.', true);
      return;
    }

    await requestExactGoogleRoute({
      origin: originCoord ?? activeRoute.originLabel!,
      destination: destCoord ?? activeRoute.destination,
      originLabel: activeRoute.originLabel || 'Start',
      destinationLabel: activeRoute.destination || activeRoute.name,
    });
  };

  // Fallback raster map pointer handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (useRealGoogleMap) return;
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
    if (useRealGoogleMap || !dragStateRef.current.dragging) return;
    const dx = e.clientX - dragStateRef.current.startClientX;
    const dy = e.clientY - dragStateRef.current.startClientY;
    if (Math.hypot(dx, dy) > 6) {
      dragStateRef.current.moved = true;
    }
    const nextLatLng = worldPxToLatLng(
      dragStateRef.current.startWorldX - dx,
      dragStateRef.current.startWorldY - dy,
      Math.min(zoom, 19)
    );
    setMapCenter(nextLatLng);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (useRealGoogleMap || !dragStateRef.current.dragging) return;
    const wasDrag = dragStateRef.current.moved;
    dragStateRef.current.dragging = false;

    if (wasDrag) {
      onCenterChanged?.(mapCenter.lat, mapCenter.lng);
      return;
    }

    if (plotMode && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      const worldX = centerWorld.x - viewportSize.width / 2 + clickX;
      const worldY = centerWorld.y - viewportSize.height / 2 + clickY;
      const coord = worldPxToLatLng(worldX, worldY, Math.min(zoom, 19));
      addDraftWaypoint(coord.lat, coord.lng);
    }
  };

  const handleCenterOnMyGps = () => {
    onRequestCurrentGps();
    if (gpsLatitude !== null && gpsLongitude !== null) {
      setMapCenter({ lat: gpsLatitude, lng: gpsLongitude });
      setZoom(18);
      onCenterChanged?.(gpsLatitude, gpsLongitude);
      onSpeakText('Close-up street map centered on your live GPS at zoom 18.', true);
    } else {
      onSpeakText(
        'Checking your live GPS signal now. You can also drag, zoom, or enter a destination above.',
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
    setComputedGoogleRoute(null);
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

  const canSaveCurrentRoute = Boolean(computedGoogleRoute) || draftPoints.length >= 2;

  const handleSaveRouteClick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveCurrentRoute) {
      onSpeakText(
        'Calculate an exact Google walking route or tap at least 2 points on the map before saving.',
        true
      );
      return;
    }

    setIsCachingRouteTiles(true);
    if (computedGoogleRoute) {
      const name =
        routeTitle.trim() ||
        `${computedGoogleRoute.originLabel} to ${computedGoogleRoute.destinationLabel}`;
      onSaveMapRoute({
        name,
        originLabel: computedGoogleRoute.originLabel,
        destination: computedGoogleRoute.destinationLabel,
        coordinates: computedGoogleRoute.polylineCoordinates,
        totalMeters: computedGoogleRoute.totalDistanceMeters,
        estimatedMinutes: computedGoogleRoute.estimatedMinutes,
        steps: computedGoogleRoute.steps,
        routeSource: 'google-routes',
      });
      setComputedGoogleRoute(null);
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

    // Cache fallback map tiles for offline plotting only when not using Google Maps
    if (!offlineMode && !useRealGoogleMap) {
      await cacheRouteTilesOffline(draftPoints);
    }
    setIsCachingRouteTiles(false);
    setDraftPoints([]);
  };

  const userScreenPos =
    !useRealGoogleMap && gpsLatitude !== null && gpsLongitude !== null
      ? projectToScreen(gpsLatitude, gpsLongitude)
      : null;

  const polylinePointsStr = !useRealGoogleMap
    ? displayedPolylineCoords
        .map((pt) => {
          const p = projectToScreen(pt.lat, pt.lng);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ')
    : '';

  const googleMapsDeepLink = `https://www.google.com/maps/@${mapCenter.lat.toFixed(6)},${mapCenter.lng.toFixed(6)},${zoom}z`;

  const cycleLayerStyle = () => {
    setLayerStyle((prev) => {
      if (useRealGoogleMap) {
        return prev === 'street' ? 'hybrid' : prev === 'hybrid' ? 'satellite' : 'street';
      }
      return prev === 'street' ? 'satellite' : 'street';
    });
    setFailedTiles({});
  };

  const googleMapTypeId: 'roadmap' | 'satellite' | 'hybrid' =
    layerStyle === 'street' ? 'roadmap' : layerStyle === 'hybrid' ? 'hybrid' : 'satellite';

  return (
    <div className="p-5 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Route className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
              Close-Up Google Street Map &amp; Route Saver
            </h2>
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-400">
            Get exact Google walking routes with real Street View photos for every step, and save them on the map for instant reuse.
          </p>
        </div>

        <a
          href={googleMapsDeepLink}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-300 px-2.5 text-xs font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-amber-300 dark:hover:bg-white/10 shrink-0"
        >
          <span>Open Maps</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      {/* Exact Google Walking Route Planner (Origin -> Destination) */}
      <form
        onSubmit={(e) => void handleComputeFromAddresses(e)}
        className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2 dark:border-white/10 dark:bg-white/[0.03]"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={originInput}
            onChange={(e) => setOriginInput(e.target.value)}
            placeholder={
              gpsLatitude !== null
                ? 'Start: My Live GPS (or type start address)'
                : 'Start address (leave blank for map center)'
            }
            aria-label="Route starting point address or leave blank for live GPS"
            className="min-h-[42px] rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
          />
          <input
            type="text"
            value={destinationInput}
            onChange={(e) => setDestinationInput(e.target.value)}
            placeholder="Destination (e.g., Central Station, Boots Pharmacy)"
            aria-label="Route destination place or address"
            className="min-h-[42px] rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={isComputingGoogleRoute || offlineMode || !destinationInput.trim()}
            aria-label="Calculate exact Google Maps walking route and step-by-step Street View photos"
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3.5 text-xs font-bold text-stone-950 hover:bg-amber-300 disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            {isComputingGoogleRoute ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {isComputingGoogleRoute
                ? 'Calculating Exact Route...'
                : 'Get Exact Google Walking Route'}
            </span>
          </button>

          {draftPoints.length >= 2 && canCallGoogleRoutes && (
            <button
              type="button"
              disabled={isComputingGoogleRoute}
              onClick={() => void handleSnapPlottedPinsToGoogleRoute()}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-400 bg-amber-400/15 px-3 text-xs font-bold text-amber-950 hover:bg-amber-400/25 dark:text-amber-300 whitespace-nowrap cursor-pointer"
            >
              <Route className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Snap Pins to Google Route</span>
            </button>
          )}
        </div>

        {!serverGoogleMapsEnabled && !offlineMode && (
          <p className="text-[11px] leading-relaxed text-stone-600 dark:text-stone-400">
            Configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> and{' '}
            <code className="font-mono">GOOGLE_MAPS_API_KEY</code> (or enable Google Maps in project settings) to activate live Google Maps rendering, Routes API exact walking paths, and real Street View step images.
          </p>
        )}

        {googleRouteError && (
          <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
            {googleRouteError}
          </p>
        )}
      </form>

      {/* Interactive Close-Up Map Viewport (Real @vis.gl/react-google-maps when enabled, graceful offline/fallback when unconfigured) */}
      <div
        ref={containerRef}
        role="application"
        aria-label={`Close-up interactive street map at zoom level ${zoom}. Drag to pan or tap to place walking route waypoints.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="relative h-72 sm:h-80 w-full overflow-hidden rounded-2xl border border-stone-300 bg-stone-900 select-none touch-none dark:border-white/15"
      >
        {useRealGoogleMap ? (
          <RealGoogleStreetMapView
            apiKey={CLIENT_GOOGLE_MAPS_KEY}
            languageCode={languageCode}
            center={mapCenter}
            zoom={zoom}
            mapTypeId={googleMapTypeId}
            plotMode={plotMode}
            gpsLatitude={gpsLatitude}
            gpsLongitude={gpsLongitude}
            compassHeading={compassHeading}
            polylineCoords={displayedPolylineCoords}
            markerPoints={draftPoints}
            routeSteps={displayedRouteSteps}
            selectedStepIndex={safeStepIndex}
            isShowingSavedRoute={isShowingSavedRoute}
            onMapClick={(lat, lng) => {
              if (plotMode) addDraftWaypoint(lat, lng);
            }}
            onSelectStepIndex={(idx) => {
              setPreviewStepIndex(idx);
              const step = displayedRouteSteps[idx];
              if (step) {
                onSpeakText(`Step ${idx + 1}: ${step.instruction}`, true);
              }
            }}
            onCameraSync={(nextCenter, nextZoom) => {
              setMapCenter(nextCenter);
              if (nextZoom >= MIN_ZOOM && nextZoom <= MAX_ZOOM) {
                setZoom(nextZoom);
              }
              onCenterChanged?.(nextCenter.lat, nextCenter.lng);
            }}
          />
        ) : (
          <>
            {/* Fallback Close-Up Tile Layer (Offline Mode or before Google Maps API key is configured) */}
            {visibleTiles.map((tile) =>
              failedTiles[tile.key] ? (
                <div
                  key={tile.key}
                  style={{
                    position: 'absolute',
                    left: `${tile.left}px`,
                    top: `${tile.top}px`,
                    width: `${TILE_SIZE}px`,
                    height: `${TILE_SIZE}px`,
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
                    width: `${TILE_SIZE}px`,
                    height: `${TILE_SIZE}px`,
                  }}
                  className="pointer-events-none select-none max-w-none"
                />
              )
            )}

            {/* SVG Route Polyline Overlay for local plotted routes */}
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
                  stroke="rgba(12,10,9,0.75)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={polylinePointsStr}
                  fill="none"
                  stroke={isShowingSavedRoute ? '#38BDF8' : '#FBBF24'}
                  strokeWidth="4.5"
                  strokeDasharray={isShowingSavedRoute ? undefined : '10 6'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}

            {/* Numbered Waypoint Markers */}
            {displayedPolylineCoords.map((pt, idx) => {
              const pos = projectToScreen(pt.lat, pt.lng);
              const isStart = idx === 0;
              const isEnd = idx === displayedPolylineCoords.length - 1 && idx > 0;
              return (
                <div
                  key={`${pt.lat}-${pt.lng}-${idx}`}
                  style={{
                    left: `${pos.x}px`,
                    top: `${pos.y}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`pointer-events-none absolute flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-extrabold shadow-md ${
                    isStart
                      ? 'bg-emerald-600 text-white'
                      : isEnd
                        ? 'bg-red-600 text-white'
                        : 'bg-amber-400 text-stone-950'
                  }`}
                >
                  {isStart ? 'S' : isEnd ? 'E' : idx + 1}
                </div>
              );
            })}

            {/* Live Pulsing Blue GPS User Dot + Compass Direction Beam */}
            {userScreenPos && (
              <div
                style={{
                  left: `${userScreenPos.x}px`,
                  top: `${userScreenPos.y}px`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="pointer-events-none absolute flex items-center justify-center"
              >
                <span className="absolute h-10 w-10 rounded-full bg-sky-500/30 animate-ping" />
                {compassHeading !== null && (
                  <div
                    style={{ transform: `rotate(${compassHeading}deg)` }}
                    className="absolute -top-5 flex flex-col items-center"
                  >
                    <div className="h-0 w-0 border-x-[6px] border-b-[12px] border-x-transparent border-b-sky-500/85" />
                  </div>
                )}
                <span className="relative h-4 w-4 rounded-full border-2 border-white bg-sky-500 shadow-lg" />
              </div>
            )}
          </>
        )}

        {/* Top-Left Layer Switcher & Live Zoom Readout */}
        <div className="absolute left-2.5 top-2.5 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={cycleLayerStyle}
            aria-label="Switch street map layer style"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/25 bg-stone-950/90 px-3 text-xs font-bold text-white hover:bg-stone-900 shadow cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span className="capitalize">{layerStyle}</span>
          </button>

          <span className="rounded-xl border border-white/20 bg-stone-950/85 px-2.5 py-2 font-mono text-[11px] font-bold text-amber-300 shadow">
            {zoom}x {useRealGoogleMap ? 'Google' : 'Map'}
          </span>
        </div>

        {/* Right-Side Zoom & Recenter Controls */}
        <div className="absolute right-2.5 top-2.5 z-10 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(useRealGoogleMap ? MAX_ZOOM : 19, z + 1))}
            disabled={zoom >= (useRealGoogleMap ? MAX_ZOOM : 19)}
            aria-label="Zoom closer into street view"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-stone-950/90 text-white hover:bg-stone-900 disabled:opacity-45 shadow cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 1))}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Zoom out street view"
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
            {computedGoogleRoute
              ? `Exact Google Route: ${computedGoogleRoute.steps.length} steps · ${totalRouteMeters}m (~${computedGoogleRoute.estimatedMinutes} min)`
              : draftPoints.length > 0
                ? `Plotting Route: ${draftPoints.length} pins · ${totalRouteMeters}m (~${Math.max(1, Math.round(totalRouteMeters / 75))} min)`
                : isShowingSavedRoute && activeRoute
                  ? `Saved Route: ${activeRoute.name} (${activeRoute.totalDistanceText})`
                  : plotMode
                    ? 'Tap anywhere on map to drop route pins or search above'
                    : 'Drag to explore close-up streets'}
          </span>
          <span className="font-mono tabular-nums text-stone-300">
            {mapCenter.lat.toFixed(4)}, {mapCenter.lng.toFixed(4)}
          </span>
        </div>
      </div>

      {/* Route Plotting & Live GPS Trail Controls (Easy for Sighted & Blind Users) */}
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
              setComputedGoogleRoute(null);
              setGoogleRouteError(null);
              setIsRecordingTrail(false);
            }}
            disabled={draftPoints.length === 0 && !computedGoogleRoute}
            aria-label="Clear plotted or computed route"
            className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-stone-300 text-stone-700 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40 dark:border-white/15 dark:text-stone-300 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Save Exact Route Directly On Map (Preserves all Turn Steps, Bearings & Coordinates for Street View Reuse!) */}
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
              : 'Get Exact Google Route or plot 2+ pins, then save...'
          }
          aria-label="Route name to save on close-up street map"
          className="min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
        />
        <button
          type="submit"
          disabled={!canSaveCurrentRoute || isCachingRouteTiles}
          aria-label="Save route on close-up street map with step coordinates and Street View previews"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-45 whitespace-nowrap cursor-pointer"
        >
          <BookmarkCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{isCachingRouteTiles ? 'Saving...' : 'Save Route On Map'}</span>
        </button>
      </form>

      {/* Real Step-by-Step Street View Image Gallery (Works for BOTH Fresh Exact Google Routes AND Saved Routes!) */}
      {displayedRouteSteps.length > 0 && activePreviewStep && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-amber-500 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                {computedGoogleRoute
                  ? 'Exact Route Step Images'
                  : isShowingSavedRoute && activeRoute
                    ? `Saved Route Step Images: ${activeRoute.name}`
                    : 'Plotted Route Step Images'}
              </h3>
            </div>

            <div className="flex items-center gap-1.5">
              {isShowingSavedRoute && canCallGoogleRoutes && (
                <button
                  type="button"
                  disabled={isComputingGoogleRoute}
                  onClick={() => void handleRefreshSavedRouteLive()}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 px-2.5 text-[11px] font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-amber-300 dark:hover:bg-white/10 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isComputingGoogleRoute ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Refresh Live Route</span>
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

          {/* Active Step Real Google Street View Photo Card */}
          <StepStreetViewCard
            step={activePreviewStep}
            stepNumber={safeStepIndex + 1}
            totalSteps={displayedRouteSteps.length}
            googleMapsEnabled={serverGoogleMapsEnabled}
            offlineMode={offlineMode}
            onSpeakText={onSpeakText}
          />

          {/* Step-by-Step Prev / Selector / Next Controls */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={safeStepIndex <= 0}
              onClick={() => {
                const nextIdx = Math.max(0, safeStepIndex - 1);
                setPreviewStepIndex(nextIdx);
                const s = displayedRouteSteps[nextIdx];
                if (s) onSpeakText(`Step ${nextIdx + 1}: ${s.instruction}`, true);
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
                if (s) onSpeakText(`Step ${nextIdx + 1}: ${s.instruction}`, true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-stone-900 px-3 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-40 dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300 cursor-pointer"
            >
              <span>Next Step</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Clickable Turn-by-Turn Step List (tap any step to jump Street View & map pin immediately) */}
          <ol
            aria-label="Turn-by-turn walking steps with Street View previews"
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
