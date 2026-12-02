import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  Compass,
  ExternalLink,
  Layers,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Radio,
  RotateCcw,
  Route,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { RouteCoordinate, SavedRoute } from '../types/navigation';
import {
  cacheRouteTilesOffline,
  calculateBearingDegrees,
  cardinalFromBearing,
  haversineDistanceMeters,
  latLngToWorldPx,
  worldPxToLatLng,
} from '../lib/offlineMapStore';

interface InteractiveStreetMapProps {
  centerLat: number;
  centerLng: number;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  compassHeading: number | null;
  activeRoute: SavedRoute | null;
  offlineMode: boolean;
  onSaveMapRoute: (params: {
    name: string;
    destination: string;
    coordinates: RouteCoordinate[];
    totalMeters: number;
  }) => void;
  onRequestCurrentGps: () => void;
  onSpeakText: (text: string, urgent?: boolean) => void;
  onCenterChanged?: (lat: number, lng: number) => void;
}

const TILE_SIZE = 256;
const MIN_ZOOM = 14;
const MAX_ZOOM = 19;

export function InteractiveStreetMap({
  centerLat,
  centerLng,
  gpsLatitude,
  gpsLongitude,
  compassHeading,
  activeRoute,
  offlineMode,
  onSaveMapRoute,
  onRequestCurrentGps,
  onSpeakText,
  onCenterChanged,
}: InteractiveStreetMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 420, height: 320 });
  const [mapCenter, setMapCenter] = useState({ lat: centerLat, lng: centerLng });
  const [zoom, setZoom] = useState<number>(17); // Google-Maps-like close-up street zoom!
  const [layerStyle, setLayerStyle] = useState<'street' | 'satellite'>('street');
  const [plotMode, setPlotMode] = useState<boolean>(true);
  const [isRecordingTrail, setIsRecordingTrail] = useState<boolean>(false);
  const [draftPoints, setDraftPoints] = useState<RouteCoordinate[]>([]);
  const [routeTitle, setRouteTitle] = useState<string>('');
  const [failedTiles, setFailedTiles] = useState<Record<string, boolean>>({});
  const [isCachingRouteTiles, setIsCachingRouteTiles] = useState<boolean>(false);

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

  // Sync external region center changes cleanly
  useEffect(() => {
    setMapCenter({ lat: centerLat, lng: centerLng });
  }, [centerLat, centerLng]);

  // Center on active saved route when user picks a saved route with map coordinates
  useEffect(() => {
    if (activeRoute?.coordinates && activeRoute.coordinates.length > 0 && draftPoints.length === 0) {
      const first = activeRoute.coordinates[0];
      setMapCenter({ lat: first.lat, lng: first.lng });
      setZoom((prev) => Math.max(prev, 17));
    }
  }, [activeRoute?.id]);

  // Track exact container pixel dimensions for crisp sub-pixel SVG polylines & pins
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
    () => latLngToWorldPx(mapCenter.lat, mapCenter.lng, zoom),
    [mapCenter.lat, mapCenter.lng, zoom]
  );

  // Convert any lat/lng to exact pixel (x, y) inside the map viewport
  const projectToScreen = (lat: number, lng: number) => {
    const pt = latLngToWorldPx(lat, lng, zoom);
    return {
      x: pt.x - centerWorld.x + viewportSize.width / 2,
      y: pt.y - centerWorld.y + viewportSize.height / 2,
    };
  };

  // Compute visible map tiles covering the viewport seamlessly
  const visibleTiles = useMemo(() => {
    const topLeftWorldX = centerWorld.x - viewportSize.width / 2;
    const topLeftWorldY = centerWorld.y - viewportSize.height / 2;
    const minTileX = Math.floor(topLeftWorldX / TILE_SIZE) - 1;
    const maxTileX = Math.floor((topLeftWorldX + viewportSize.width) / TILE_SIZE) + 1;
    const minTileY = Math.floor(topLeftWorldY / TILE_SIZE) - 1;
    const maxTileY = Math.floor((topLeftWorldY + viewportSize.height) / TILE_SIZE) + 1;
    const maxIndex = Math.pow(2, zoom);

    const tiles: Array<{ key: string; url: string; left: number; top: number }> = [];
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      if (ty < 0 || ty >= maxIndex) continue;
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const wrappedX = ((tx % maxIndex) + maxIndex) % maxIndex;
        const left = tx * TILE_SIZE - topLeftWorldX;
        const top = ty * TILE_SIZE - topLeftWorldY;
        const url =
          layerStyle === 'satellite'
            ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${wrappedX}`
            : `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`;
        tiles.push({
          key: `${layerStyle}-${zoom}-${wrappedX}-${ty}`,
          url,
          left,
          top,
        });
      }
    }
    return tiles;
  }, [centerWorld.x, centerWorld.y, layerStyle, viewportSize.height, viewportSize.width, zoom]);

  // Displayed route points: either user's active draft route or the selected saved route's coordinates
  const displayedRoutePoints: RouteCoordinate[] =
    draftPoints.length > 0 ? draftPoints : activeRoute?.coordinates ?? [];
  const isShowingSavedRoute = draftPoints.length === 0 && (activeRoute?.coordinates?.length ?? 0) > 0;

  const totalRouteMeters = useMemo(() => {
    let total = 0;
    for (let i = 1; i < displayedRoutePoints.length; i++) {
      total += haversineDistanceMeters(displayedRoutePoints[i - 1], displayedRoutePoints[i]);
    }
    return Math.round(total);
  }, [displayedRoutePoints]);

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
      zoom
    );
    setMapCenter(nextLatLng);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    const wasDrag = dragStateRef.current.moved;
    dragStateRef.current.dragging = false;

    if (wasDrag) {
      onCenterChanged?.(mapCenter.lat, mapCenter.lng);
      return;
    }

    // Single tap/click on the map drops a route waypoint when Plot Route mode is active!
    if (plotMode && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      const worldX = centerWorld.x - viewportSize.width / 2 + clickX;
      const worldY = centerWorld.y - viewportSize.height / 2 + clickY;
      const coord = worldPxToLatLng(worldX, worldY, zoom);
      const nextPt: RouteCoordinate = {
        lat: Number(coord.lat.toFixed(6)),
        lng: Number(coord.lng.toFixed(6)),
        label: draftPoints.length === 0 ? 'Start' : `Stop ${draftPoints.length + 1}`,
      };
      const updated = [...draftPoints, nextPt];
      setDraftPoints(updated);

      if (updated.length === 1) {
        onSpeakText('Start pin placed on the close-up street map. Tap the next point along your walking path.', true);
      } else {
        const prevPt = updated[updated.length - 2];
        const segMeters = Math.round(haversineDistanceMeters(prevPt, nextPt));
        const bearing = calculateBearingDegrees(prevPt, nextPt);
        onSpeakText(
          `Waypoint ${updated.length} added, ${segMeters} meters ${cardinalFromBearing(bearing)}. Tap Save Route On Map when finished.`,
          true
        );
      }
    }
  };

  const handleCenterOnMyGps = () => {
    onRequestCurrentGps();
    if (gpsLatitude !== null && gpsLongitude !== null) {
      setMapCenter({ lat: gpsLatitude, lng: gpsLongitude });
      setZoom(18);
      onCenterChanged?.(gpsLatitude, gpsLongitude);
      onSpeakText(
        `Close-up street map centered on your live GPS at zoom 18.`,
        true
      );
    } else {
      onSpeakText(
        'Checking your live GPS signal now. You can also drag or zoom the street map directly.',
        true
      );
    }
  };

  const handleDropPinAtCenterOrGps = () => {
    const lat = gpsLatitude ?? mapCenter.lat;
    const lng = gpsLongitude ?? mapCenter.lng;
    const nextPt: RouteCoordinate = {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      label: draftPoints.length === 0 ? 'Start' : `Waypoint ${draftPoints.length + 1}`,
    };
    const updated = [...draftPoints, nextPt];
    setDraftPoints(updated);
    onSpeakText(
      `Pinned point ${updated.length} at ${gpsLatitude !== null ? 'your live GPS spot' : 'map center'}.`,
      true
    );
  };

  const handleToggleRecordLiveTrail = () => {
    if (isRecordingTrail) {
      setIsRecordingTrail(false);
      onSpeakText(
        `Live walking route recording stopped with ${draftPoints.length} pins. Tap Save Route On Map to keep it offline.`,
        true
      );
      return;
    }
    onRequestCurrentGps();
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

  const handleSaveRouteClick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draftPoints.length < 2) {
      onSpeakText(
        'Add at least 2 points on the close-up map or walk while recording before saving a route.',
        true
      );
      return;
    }

    const name = routeTitle.trim() || `Street Route (${totalRouteMeters}m)`;
    setIsCachingRouteTiles(true);
    onSaveMapRoute({
      name,
      destination: name,
      coordinates: draftPoints,
      totalMeters: totalRouteMeters,
    });
    setIsRecordingTrail(false);
    setRouteTitle('');

    // Cache close-up tiles along this route for offline display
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

  const polylinePointsStr = displayedRoutePoints
    .map((pt) => {
      const p = projectToScreen(pt.lat, pt.lng);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  const googleMapsDeepLink = `https://www.google.com/maps/@${mapCenter.lat.toFixed(6)},${mapCenter.lng.toFixed(6)},${zoom}z`;

  return (
    <div className="p-5 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Route className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
              Close-Up Street Map &amp; Route Saver
            </h2>
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-400">
            Zoom up to street-level (19x), tap the map to plot waypoints or record your live walk, and save routes directly on the map for offline guidance.
          </p>
        </div>

        <a
          href={googleMapsDeepLink}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-300 px-2.5 text-xs font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-amber-300 dark:hover:bg-white/10 shrink-0"
        >
          <span>Google Maps</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      {/* Interactive Close-Up Map Viewport (Google-Maps-Style Zoom 14–19) */}
      <div
        ref={containerRef}
        role="application"
        aria-label={`Close-up interactive street map at zoom level ${zoom}. Drag to pan or tap to place walking route waypoints.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="relative h-72 sm:h-80 w-full overflow-hidden rounded-2xl border border-stone-300 bg-stone-900 select-none touch-none cursor-crosshair dark:border-white/15"
      >
        {/* Seamless High-Zoom Tile Layer */}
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

        {/* SVG Route Polyline Overlay (Google-Maps Blue/Amber Walking Path) */}
        {displayedRoutePoints.length >= 2 && (
          <svg
            aria-hidden="true"
            width={viewportSize.width}
            height={viewportSize.height}
            className="pointer-events-none absolute inset-0"
          >
            {/* Outer dark outline for contrast on both Street & Satellite maps */}
            <polyline
              points={polylinePointsStr}
              fill="none"
              stroke="rgba(12,10,9,0.75)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Inner vivid walking path line */}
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

        {/* Numbered Route Waypoint Markers */}
        {displayedRoutePoints.map((pt, idx) => {
          const pos = projectToScreen(pt.lat, pt.lng);
          const isStart = idx === 0;
          const isEnd = idx === displayedRoutePoints.length - 1 && idx > 0;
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

        {/* Top-Left Layer Switcher & Live Zoom Readout */}
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setLayerStyle((prev) => (prev === 'street' ? 'satellite' : 'street'));
              setFailedTiles({});
            }}
            aria-label={`Switch map view to ${layerStyle === 'street' ? 'Satellite' : 'Street'} imagery`}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/25 bg-stone-950/90 px-3 text-xs font-bold text-white hover:bg-stone-900 shadow cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span>{layerStyle === 'street' ? 'Satellite' : 'Street'}</span>
          </button>

          <span className="rounded-xl border border-white/20 bg-stone-950/85 px-2.5 py-2 font-mono text-[11px] font-bold text-amber-300 shadow">
            {zoom}x Close-Up
          </span>
        </div>

        {/* Right-Side Google-Maps-Style Zoom & Recenter Controls */}
        <div className="absolute right-2.5 top-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 1))}
            disabled={zoom >= MAX_ZOOM}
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

        {/* Bottom Status Bar inside Map: Coordinates, Distance & Active Route Name */}
        <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-stone-950/88 px-3 py-1.5 text-[11px] font-medium text-stone-100 backdrop-blur-sm">
          <span className="truncate font-semibold">
            {draftPoints.length > 0
              ? `Plotting Route: ${draftPoints.length} pins · ${totalRouteMeters}m (~${Math.max(1, Math.round(totalRouteMeters / 75))} min)`
              : isShowingSavedRoute && activeRoute
                ? `Saved on Map: ${activeRoute.name} (${activeRoute.totalDistanceText})`
                : plotMode
                  ? 'Tap anywhere on map to place walking route pins'
                  : 'Drag to explore close-up streets'}
          </span>
          <span className="font-mono tabular-nums text-stone-300">
            {mapCenter.lat.toFixed(4)}, {mapCenter.lng.toFixed(4)}
          </span>
        </div>
      </div>

      {/* Route Plotting & Live GPS Trail Controls (Easy for both Sighted & Blind Users) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setPlotMode((p) => !p)}
          aria-pressed={plotMode}
          aria-label={plotMode ? 'Tap-to-Plot Route is active. Tap to switch to pan only.' : 'Enable Tap-to-Plot Route on close-up map'}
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
          aria-label={isRecordingTrail ? 'Stop recording live GPS walking route' : 'Record live walking route using GPS as you walk'}
          className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold cursor-pointer ${
            isRecordingTrail
              ? 'border-red-500 bg-red-600 text-white'
              : 'border-stone-300 text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10'
          }`}
        >
          <Radio className={`h-3.5 w-3.5 shrink-0 ${isRecordingTrail ? 'animate-pulse' : ''}`} aria-hidden="true" />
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
              setIsRecordingTrail(false);
            }}
            disabled={draftPoints.length === 0}
            aria-label="Clear plotted route points"
            className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-stone-300 text-stone-700 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40 dark:border-white/15 dark:text-stone-300 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Save Plotted / Recorded Route Directly On Map */}
      <form onSubmit={(e) => void handleSaveRouteClick(e)} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <input
          type="text"
          value={routeTitle}
          onChange={(e) => setRouteTitle(e.target.value)}
          placeholder={
            draftPoints.length >= 2
              ? `Name this ${totalRouteMeters}m route (e.g., Home to Pharmacy)`
              : 'Tap 2+ spots on map or Record Walk, then name route...'
          }
          aria-label="Route name to save on close-up street map"
          className="min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
        />
        <button
          type="submit"
          disabled={draftPoints.length < 2 || isCachingRouteTiles}
          aria-label="Save plotted walking route on close-up street map for offline guidance"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-45 whitespace-nowrap cursor-pointer"
        >
          <BookmarkCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{isCachingRouteTiles ? 'Saving...' : 'Save Route On Map'}</span>
        </button>
      </form>

      {/* Speak Route Summary for Blind Users */}
      {displayedRoutePoints.length >= 2 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex items-center gap-2 text-stone-700 dark:text-stone-300">
            <Compass className="h-4 w-4 text-amber-500 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              {displayedRoutePoints.length} stops · {totalRouteMeters}m total · Initial heading{' '}
              {calculateBearingDegrees(displayedRoutePoints[0], displayedRoutePoints[1])}°{' '}
              {cardinalFromBearing(calculateBearingDegrees(displayedRoutePoints[0], displayedRoutePoints[1]))}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const deg = calculateBearingDegrees(displayedRoutePoints[0], displayedRoutePoints[1]);
              onSpeakText(
                `Map route has ${displayedRoutePoints.length} stops totaling ${totalRouteMeters} meters. Start walking ${cardinalFromBearing(deg)} at ${deg} degrees.`,
                true
              );
            }}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 font-bold text-amber-700 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-400/10 shrink-0 cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Speak Route</span>
          </button>
        </div>
      )}
    </div>
  );
}
