import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  HardDrive,
  LocateFixed,
  MapPin,
  Search,
  Trash2,
  Volume2,
  WifiOff,
} from 'lucide-react';
import type {
  MapsGroundingResult,
  OfflineMapRegion,
  RecordedObstaclePin,
  RecordedSafeRoute,
  RouteCoordinate,
  SavedRoute,
} from '../types/navigation';
import {
  PRESET_MAP_REGIONS,
  latLngToTile,
} from '../lib/offlineMapStore';
import {
  InteractiveStreetMap,
  type SaveMapRoutePayload,
} from './InteractiveStreetMap';

interface OfflineMapRegionPanelProps {
  offlineMode: boolean;
  languageCode?: string;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  liveStreetAddress?: string | null;
  compassHeading: number | null;
  activeRoute: SavedRoute | null;
  downloadedRegions: OfflineMapRegion[];
  isDownloadingRegion: boolean;
  downloadProgress: { completed: number; total: number } | null;
  mapsGroundingResult: MapsGroundingResult | null;
  isSearchingMaps: boolean;
  onDownloadRegion: (params: {
    name: string;
    lat: number;
    lng: number;
    radiusKm: number;
  }) => void;
  onDeleteRegion: (region: OfflineMapRegion) => void;
  onSelectRegionForOfflineUse: (region: OfflineMapRegion) => void;
  onSaveMapRoute: (params: SaveMapRoutePayload) => void;
  onSearchMapsGrounding: (query: string, lat?: number, lng?: number) => void;
  onSpeakText: (text: string, urgent?: boolean) => void;
  onRequestCurrentGps: () => void;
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

export function OfflineMapRegionPanel({
  offlineMode,
  languageCode,
  gpsLatitude,
  gpsLongitude,
  liveStreetAddress,
  compassHeading,
  activeRoute,
  downloadedRegions,
  isDownloadingRegion,
  downloadProgress,
  mapsGroundingResult,
  isSearchingMaps,
  onDownloadRegion,
  onDeleteRegion,
  onSelectRegionForOfflineUse,
  onSaveMapRoute,
  onSearchMapsGrounding,
  onSpeakText,
  onRequestCurrentGps,
  recordedSafeRoutes,
  isRecordingSafeRoute,
  recordingPath,
  recordingObstacles,
  selectedSafeRouteId,
  activeReturnRouteId,
  onToggleRecordSafeRoute,
  onPinCurrentObstacle,
  onStartSafeReturn,
  onStopSafeReturn,
  onSelectSafeRoute,
  onSpeakReturnBriefing,
  onDeleteSafeRoute,
}: OfflineMapRegionPanelProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(PRESET_MAP_REGIONS[0].id);
  const [customRegionName, setCustomRegionName] = useState<string>(PRESET_MAP_REGIONS[0].name);
  const [targetLat, setTargetLat] = useState<number>(PRESET_MAP_REGIONS[0].lat);
  const [targetLng, setTargetLng] = useState<number>(PRESET_MAP_REGIONS[0].lng);
  const [radiusKm, setRadiusKm] = useState<number>(2.5);
  const [mapsQuery, setMapsQuery] = useState<string>('');
  const [failedTiles, setFailedTiles] = useState<Record<string, boolean>>({});

  const handleSelectPreset = (id: string) => {
    setSelectedPresetId(id);
    const preset = PRESET_MAP_REGIONS.find((p) => p.id === id);
    if (preset) {
      setCustomRegionName(preset.name);
      setTargetLat(preset.lat);
      setTargetLng(preset.lng);
      setFailedTiles({});
    }
  };

  const handleUseMyGps = () => {
    onRequestCurrentGps();
    if (gpsLatitude !== null && gpsLongitude !== null) {
      setSelectedPresetId('gps-current');
      setCustomRegionName('My Current Area');
      setTargetLat(Number(gpsLatitude.toFixed(4)));
      setTargetLng(Number(gpsLongitude.toFixed(4)));
      setFailedTiles({});
      onSpeakText(
        `Region centered on your live GPS coordinates ${gpsLatitude.toFixed(3)}, ${gpsLongitude.toFixed(3)}. Ready to download offline map.`,
        true
      );
    } else {
      onSpeakText(
        'Requesting your current GPS fix. You can also choose a preset city region below.',
        true
      );
    }
  };

  const handleDownloadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const label = customRegionName.trim() || 'Selected Offline Region';
    onDownloadRegion({
      name: label,
      lat: targetLat,
      lng: targetLng,
      radiusKm,
    });
  };

  const handleMapsSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = mapsQuery.trim();
    if (!trimmed) return;
    onSearchMapsGrounding(
      trimmed,
      gpsLatitude ?? targetLat,
      gpsLongitude ?? targetLng
    );
  };

  // Compute a crisp 3x3 raster tile preview centered on targetLat/targetLng
  const previewZoom = radiusKm <= 1.5 ? 15 : 14;
  const centerTile = latLngToTile(targetLat, targetLng, previewZoom);
  const previewTiles: Array<{ key: string; url: string }> = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = centerTile.x + dx;
      const ty = centerTile.y + dy;
      const key = `${previewZoom}-${tx}-${ty}`;
      previewTiles.push({
        key,
        url: `https://tile.openstreetmap.org/${previewZoom}/${tx}/${ty}.png`,
      });
    }
  }

  const totalStorageMb = downloadedRegions
    .reduce((sum, r) => sum + r.estimatedSizeMb, 0)
    .toFixed(2);

  return (
    <div className="divide-y divide-stone-200 dark:divide-white/10">
      {/* High-Zoom Google-Maps-Style Close-Up Street Map & Route Saver */}
      <InteractiveStreetMap
        centerLat={targetLat}
        centerLng={targetLng}
        gpsLatitude={gpsLatitude}
        gpsLongitude={gpsLongitude}
        liveStreetAddress={liveStreetAddress}
        compassHeading={compassHeading}
        activeRoute={activeRoute}
        offlineMode={offlineMode}
        languageCode={languageCode}
        onSaveMapRoute={onSaveMapRoute}
        onRequestCurrentGps={onRequestCurrentGps}
        onSpeakText={onSpeakText}
        onCenterChanged={(lat, lng) => {
          setTargetLat(Number(lat.toFixed(5)));
          setTargetLng(Number(lng.toFixed(5)));
        }}
        recordedSafeRoutes={recordedSafeRoutes}
        isRecordingSafeRoute={isRecordingSafeRoute}
        recordingPath={recordingPath}
        recordingObstacles={recordingObstacles}
        selectedSafeRouteId={selectedSafeRouteId}
        activeReturnRouteId={activeReturnRouteId}
        onToggleRecordSafeRoute={onToggleRecordSafeRoute}
        onPinCurrentObstacle={onPinCurrentObstacle}
        onStartSafeReturn={onStartSafeReturn}
        onStopSafeReturn={onStopSafeReturn}
        onSelectSafeRoute={onSelectSafeRoute}
        onSpeakReturnBriefing={onSpeakReturnBriefing}
        onDeleteSafeRoute={onDeleteSafeRoute}
      />

      {/* Live Google Maps Grounding Place & Route Lookup */}
      <div className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
              Google Maps Place &amp; Route Search
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Up-to-date walking directions, accessible entrances, and verified nearby places.
            </p>
          </div>
        </div>

        <form onSubmit={handleMapsSearchSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={mapsQuery}
            onChange={(e) => setMapsQuery(e.target.value)}
            placeholder="Find nearest pharmacy, transit stop, or walking route..."
            aria-label="Search real-world places using Google Maps data"
            className="min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
          />
          <button
            type="submit"
            disabled={isSearchingMaps || offlineMode || !mapsQuery.trim()}
            aria-label="Search places with Google Maps grounding"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3.5 text-xs font-bold text-stone-950 hover:bg-amber-300 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{isSearchingMaps ? 'Searching...' : 'Search'}</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {[
            'Nearest open pharmacy and walking directions',
            'Accessible transit stations nearby',
            'Closest hospital or urgent care clinic',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={isSearchingMaps || offlineMode}
              onClick={() => {
                setMapsQuery(preset);
                onSearchMapsGrounding(
                  preset,
                  gpsLatitude ?? targetLat,
                  gpsLongitude ?? targetLng
                );
              }}
              className="min-h-[36px] rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:border-amber-500 hover:text-stone-950 disabled:opacity-45 dark:border-white/15 dark:text-stone-300 dark:hover:border-amber-400 dark:hover:text-white cursor-pointer"
            >
              {preset}
            </button>
          ))}
        </div>

        {offlineMode && (
          <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
            Offline Mode is active. Use your downloaded offline map regions and saved routes below.
          </p>
        )}

        {mapsGroundingResult && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-600 dark:text-stone-400">
                Verified Google Maps Results
              </span>
              <button
                type="button"
                onClick={() => onSpeakText(mapsGroundingResult.answerText, true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 text-xs font-bold text-amber-700 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-400/10 cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Speak Results</span>
              </button>
            </div>
            <p className="whitespace-pre-line text-sm leading-relaxed text-stone-800 dark:text-stone-200">
              {mapsGroundingResult.answerText}
            </p>
            {mapsGroundingResult.places.length > 0 && (
              <ul
                aria-label="Google Maps place links"
                className="divide-y divide-stone-200 border-t border-stone-200 dark:divide-white/10 dark:border-white/10"
              >
                {mapsGroundingResult.places.map((place, idx) => (
                  <li key={`${place.uri}-${idx}`} className="py-2.5 space-y-1">
                    <a
                      href={place.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-700 underline underline-offset-2 hover:text-amber-600 dark:text-amber-400 dark:hover:text-amber-300"
                    >
                      <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{place.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                    {place.reviewSnippets.length > 0 && (
                      <div className="space-y-1 pl-5">
                        {place.reviewSnippets.slice(0, 2).map((snip, sIdx) => (
                          <p
                            key={sIdx}
                            className="text-xs text-stone-600 dark:text-stone-400"
                          >
                            {snip.text}
                            {snip.uri && (
                              <>
                                {' '}
                                <a
                                  href={snip.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="underline text-amber-700 dark:text-amber-400"
                                >
                                  Source
                                </a>
                              </>
                            )}
                          </p>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Download Offline Map Region Selector */}
      <form onSubmit={handleDownloadSubmit} className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
              Download Offline Map Region
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Save map tiles and nearby pedestrian landmarks locally so navigation works with zero mobile data.
            </p>
          </div>
          <button
            type="button"
            onClick={handleUseMyGps}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-300 px-3 text-xs font-bold text-stone-900 hover:bg-stone-100 dark:border-white/15 dark:text-stone-100 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LocateFixed className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <span>My GPS</span>
          </button>
        </div>

        {/* Region Preset Selector */}
        <div className="flex flex-wrap gap-1.5">
          {PRESET_MAP_REGIONS.map((preset) => {
            const selected = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                aria-pressed={selected}
                className={`min-h-[38px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  selected
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                    : 'border border-stone-300 text-stone-700 hover:border-amber-500 dark:border-white/15 dark:text-stone-300'
                }`}
              >
                {preset.name.split(' ').slice(0, 2).join(' ')}
              </button>
            );
          })}
        </div>

        {/* Interactive High-Contrast Regional Coverage Preview */}
        <div
          aria-label={`Regional map preview centered on ${customRegionName}, ${radiusKm} kilometer radius`}
          className="relative h-44 w-full overflow-hidden rounded-xl border border-stone-300 bg-stone-900 dark:border-white/15"
        >
          {/* Real cached/live 3x3 OSM Tile Grid */}
          <div className="grid h-full w-full grid-cols-3 grid-rows-3 opacity-80">
            {previewTiles.map((tile) =>
              failedTiles[tile.key] ? (
                <div
                  key={tile.key}
                  className="border border-white/5 bg-stone-900/90"
                />
              ) : (
                <img
                  key={tile.key}
                  src={tile.url}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedTiles((prev) => ({ ...prev, [tile.key]: true }))
                  }
                  className="h-full w-full object-cover"
                />
              )
            )}
          </div>

          {/* Crisp Tactical Selection Radius Overlay */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
            <div
              className="flex items-center justify-center rounded-full border-2 border-amber-400 bg-amber-400/15 transition-transform"
              style={{
                width: radiusKm >= 5 ? '136px' : radiusKm >= 2.5 ? '106px' : '78px',
                height: radiusKm >= 5 ? '136px' : radiusKm >= 2.5 ? '106px' : '78px',
              }}
            >
              <div className="h-3 w-3 rounded-full bg-amber-400 ring-4 ring-stone-950/70" />
            </div>
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-3 py-2 text-xs text-stone-100">
            <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
              <span className="truncate font-sans font-semibold">{customRegionName}</span>
              <span>
                {targetLat.toFixed(3)}, {targetLng.toFixed(3)} · {radiusKm} km
              </span>
            </div>
          </div>
        </div>

        {/* Region Name & Coverage Radius Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="offline-region-name"
              className="block text-xs font-semibold text-stone-600 dark:text-stone-400"
            >
              Region Label
            </label>
            <input
              id="offline-region-name"
              type="text"
              value={customRegionName}
              onChange={(e) => setCustomRegionName(e.target.value)}
              placeholder="e.g., Downtown Home District"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm text-stone-950 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-stone-600 dark:text-stone-400">
              Coverage Radius
            </span>
            <div className="mt-1 grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-white/[0.05]">
              {[1, 2.5, 5].map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => setRadiusKm(km)}
                  aria-pressed={radiusKm === km}
                  className={`min-h-[36px] rounded-lg font-mono text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                    radiusKm === km
                      ? 'bg-amber-400 text-stone-950'
                      : 'text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {km} km
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Download Progress Indicator */}
        {isDownloadingRegion && downloadProgress && (
          <div role="status" aria-live="polite" className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-stone-700 dark:text-amber-300">
              <span>Caching regional map tiles &amp; landmarks...</span>
              <span>
                {downloadProgress.completed}/{downloadProgress.total}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-white/10">
              <div
                className="h-full bg-amber-400 transition-all"
                style={{
                  width: `${Math.round(
                    (downloadProgress.completed / Math.max(1, downloadProgress.total)) * 100
                  )}%`,
                }}
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isDownloadingRegion}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-bold text-stone-950 hover:bg-amber-300 disabled:opacity-60 cursor-pointer"
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {isDownloadingRegion
              ? 'Downloading Offline Map...'
              : 'Download Offline Map'}
          </span>
        </button>
      </form>

      {/* Saved Offline Regions Inventory */}
      <div className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
              Downloaded Offline Maps ({downloadedRegions.length})
            </h3>
          </div>
          <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-stone-400">
            {totalStorageMb} MB saved
          </span>
        </div>

        {downloadedRegions.length === 0 ? (
          <p className="text-xs text-stone-600 dark:text-stone-400">
            No regions downloaded yet. Select a neighborhood above and tap Download Offline Map before traveling without signal.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 dark:divide-white/10">
            {downloadedRegions.map((region) => (
              <li key={region.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                      <p className="font-display text-sm font-bold text-stone-950 dark:text-stone-50 truncate">
                        {region.name}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-stone-600 dark:text-stone-400">
                      <span>{region.radiusKm} km radius</span>
                      <span aria-hidden="true">·</span>
                      <span>{region.cachedTileCount} tiles cached</span>
                      <span aria-hidden="true">·</span>
                      <span>{region.estimatedSizeMb} MB</span>
                      <span aria-hidden="true">·</span>
                      <span>{region.groundedPlaces.length} places</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomRegionName(region.name);
                        setTargetLat(region.centerLat);
                        setTargetLng(region.centerLng);
                        setRadiusKm(region.radiusKm);
                        onSelectRegionForOfflineUse(region);
                      }}
                      aria-label={`Load offline map region ${region.name}`}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-stone-300 px-2.5 text-xs font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <WifiOff className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                      <span>Use</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRegion(region)}
                      aria-label={`Delete offline map ${region.name}`}
                      className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-stone-500 hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {region.landmarkSummary && (
                  <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-300 line-clamp-3">
                    {region.landmarkSummary}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
