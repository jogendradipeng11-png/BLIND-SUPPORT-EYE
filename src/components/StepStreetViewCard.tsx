import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Compass,
  ExternalLink,
  Eye,
  Layers,
  Navigation,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { RouteWaypoint } from '../types/navigation';
import { cardinalFromBearing, latLngToWorldPx } from '../lib/offlineMapStore';

interface StepStreetViewCardProps {
  step: RouteWaypoint;
  stepNumber: number;
  totalSteps: number;
  googleMapsEnabled?: boolean;
  offlineMode: boolean;
  compact?: boolean;
  onSpeakText: (text: string, urgent?: boolean) => void;
}

interface FreeStepPhotoState {
  loading: boolean;
  available: boolean;
  source: 'panoramax' | 'wikimedia' | 'satellite-intersection';
  imageUrl: string | null;
  viewerUrl: string | null;
  attribution: string;
  captureDate: string | null;
}

/**
 * 100% Free Zero-API-Key Step Visual Card:
 * 1. Tries real open street-level photos via Panoramax & Wikimedia Commons (/api/maps/free-step-view)
 * 2. Always offers & gracefully falls back to a crisp 19x Close-Up Aerial Satellite / Street Intersection
 *    visual grid (Esri World Imagery + OpenStreetMap) with a vivid walking direction arrow —
 *    works 100% free with ZERO API keys for both fresh Valhalla routes AND reopened Saved Routes!
 */
export function StepStreetViewCard({
  step,
  stepNumber,
  totalSteps,
  offlineMode,
  compact = false,
  onSpeakText,
}: StepStreetViewCardProps) {
  const [preferAerial, setPreferAerial] = useState<boolean>(false);
  const [zoomedIn, setZoomedIn] = useState<boolean>(false);
  const [photoFailed, setPhotoFailed] = useState<boolean>(false);
  const [aerialLayer, setAerialLayer] = useState<'satellite' | 'street'>('satellite');
  const [photoState, setPhotoState] = useState<FreeStepPhotoState>({
    loading: false,
    available: false,
    source: 'satellite-intersection',
    imageUrl: null,
    viewerUrl: null,
    attribution: 'OpenStreetMap & Esri World Imagery (Free)',
    captureDate: null,
  });

  const hasCoords =
    typeof step.lat === 'number' &&
    typeof step.lng === 'number' &&
    Number.isFinite(step.lat) &&
    Number.isFinite(step.lng);

  useEffect(() => {
    setPhotoFailed(false);
    setZoomedIn(false);
    setPreferAerial(false);
  }, [step.id, step.lat, step.lng]);

  useEffect(() => {
    if (!hasCoords || offlineMode) {
      setPhotoState({
        loading: false,
        available: false,
        source: 'satellite-intersection',
        imageUrl: null,
        viewerUrl: null,
        attribution: offlineMode ? 'Offline Close-Up Tile Cache' : 'No step coordinates',
        captureDate: null,
      });
      return;
    }

    let cancelled = false;
    setPhotoState((prev) => ({ ...prev, loading: true }));

    fetch(
      `/api/maps/free-step-view?lat=${step.lat}&lng=${step.lng}&heading=${Math.round(
        step.targetBearing || 0
      )}`
    )
      .then((res) => res.json())
      .then(
        (data: {
          available?: boolean;
          source?: 'panoramax' | 'wikimedia' | 'satellite-intersection';
          imageUrl?: string | null;
          viewerUrl?: string | null;
          attribution?: string;
          credit?: string;
          captureDate?: string | null;
          date?: string | null;
        }) => {
          if (cancelled) return;
          setPhotoState({
            loading: false,
            available: Boolean(data.available && data.imageUrl),
            source: data.source || 'satellite-intersection',
            imageUrl: data.imageUrl || null,
            viewerUrl: data.viewerUrl || null,
            attribution: data.credit || data.attribution || 'Open Street Imagery (Free)',
            captureDate: data.date || data.captureDate || null,
          });
        }
      )
      .catch(() => {
        if (cancelled) return;
        setPhotoState({
          loading: false,
          available: false,
          source: 'satellite-intersection',
          imageUrl: null,
          viewerUrl: null,
          attribution: 'Esri Satellite & OpenStreetMap (Free)',
          captureDate: null,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [hasCoords, offlineMode, step.lat, step.lng, step.targetBearing]);

  // Build crisp 3x3 close-up tile grid centered exactly on (step.lat, step.lng) at zoom 18/19
  const aerialGrid = useMemo(() => {
    if (!hasCoords) return null;
    const z = zoomedIn ? 19 : 18;
    const world = latLngToWorldPx(step.lat!, step.lng!, z);
    const centerTileX = Math.floor(world.x / 256);
    const centerTileY = Math.floor(world.y / 256);
    const offsetX = world.x - centerTileX * 256; // 0..256 within center tile
    const offsetY = world.y - centerTileY * 256;
    const maxIdx = Math.pow(2, z);

    const tiles: Array<{ key: string; url: string; dx: number; dy: number }> = [];
    for (let dy = -1; dy <= 1; dy++) {
      const ty = centerTileY + dy;
      if (ty < 0 || ty >= maxIdx) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const tx = ((centerTileX + dx) % maxIdx + maxIdx) % maxIdx;
        const url =
          aerialLayer === 'satellite'
            ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`
            : `https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`;
        tiles.push({ key: `${aerialLayer}-${z}-${tx}-${ty}`, url, dx, dy });
      }
    }
    return { tiles, offsetX, offsetY, z };
  }, [aerialLayer, hasCoords, step.lat, step.lng, zoomedIn]);

  const showStreetPhoto =
    !preferAerial && !photoFailed && !offlineMode && photoState.available && Boolean(photoState.imageUrl);

  const approxSteps = Math.max(1, Math.round(step.distanceMeters / 0.72));
  const heading = ((Math.round(step.targetBearing) % 360) + 360) % 360;
  const openViewerUrl =
    photoState.viewerUrl ||
    (hasCoords
      ? `https://www.openstreetmap.org/?mlat=${step.lat}&mlon=${step.lng}#map=19/${step.lat}/${step.lng}`
      : null);

  const speakFullStep = () => {
    onSpeakText(
      `Step ${stepNumber} of ${totalSteps}: ${step.instruction} Distance ${step.distanceMeters} meters, about ${approxSteps} walking steps, heading ${cardinalFromBearing(
        heading
      )} at ${heading} degrees. ${step.landmarkCue}`,
      true
    );
  };

  return (
    <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50 dark:border-white/15 dark:bg-[#0D1117]">
      {/* Real Free Street Photo (Panoramax / Wikimedia) OR Guaranteed 19x Close-Up Aerial Intersection View */}
      <div
        className={`relative w-full overflow-hidden bg-stone-900 ${
          compact ? 'h-40 sm:h-44' : 'h-48 sm:h-56'
        }`}
      >
        {showStreetPhoto ? (
          <>
            <img
              src={photoState.imageUrl!}
              alt={`Street view for step ${stepNumber}: ${step.instruction}`}
              onError={() => setPhotoFailed(true)}
              className={`h-full w-full object-cover transition-transform duration-300 ${
                zoomedIn ? 'scale-125' : 'scale-100'
              }`}
            />
            <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-lg bg-stone-950/85 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
              <Eye className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>
                Step {stepNumber}/{totalSteps} ·{' '}
                {photoState.source === 'panoramax' ? 'Panoramax Street View' : 'Street Photo'} (
                {heading}° {cardinalFromBearing(heading)})
              </span>
            </div>
            <div className="pointer-events-none absolute bottom-2 right-2.5 rounded bg-stone-950/80 px-2 py-0.5 text-[10px] font-medium text-stone-200">
              {[photoState.attribution, photoState.captureDate].filter(Boolean).join(' · ')}
            </div>
          </>
        ) : hasCoords && aerialGrid ? (
          <div className="relative h-full w-full overflow-hidden bg-stone-900">
            {/* Centered 3x3 Close-Up Tile Grid */}
            <div
              className="pointer-events-none absolute left-1/2 top-1/2"
              style={{
                transform: `translate(${-aerialGrid.offsetX}px, ${-aerialGrid.offsetY}px)`,
              }}
            >
              {aerialGrid.tiles.map((t) => (
                <img
                  key={t.key}
                  src={t.url}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  style={{
                    position: 'absolute',
                    left: `${t.dx * 256}px`,
                    top: `${t.dy * 256}px`,
                    width: '256px',
                    height: '256px',
                  }}
                  className="max-w-none select-none"
                />
              ))}
            </div>

            {/* Center Step Pin + Walking Heading Arrow */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative flex items-center justify-center">
                <div
                  style={{ transform: `rotate(${heading}deg)` }}
                  className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white bg-amber-400/90 text-stone-950 shadow-lg"
                >
                  <Navigation className="h-6 w-6 fill-stone-950" aria-hidden="true" />
                </div>
              </div>
            </div>

            <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-lg bg-stone-950/85 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
              <Compass className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>
                Step {stepNumber}/{totalSteps} · {aerialGrid.z}x{' '}
                {aerialLayer === 'satellite' ? 'Close-Up Aerial' : 'Street Map'} ({heading}°{' '}
                {cardinalFromBearing(heading)})
              </span>
            </div>

            <div className="pointer-events-none absolute bottom-2 right-2.5 rounded bg-stone-950/80 px-2 py-0.5 text-[10px] font-medium text-stone-200">
              {photoState.loading
                ? 'Checking free street photo...'
                : aerialLayer === 'satellite'
                  ? 'Free Esri Aerial Close-Up'
                  : 'Free OpenStreetMap Close-Up'}
            </div>
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-stone-300">
            <Camera className="h-6 w-6 text-amber-400" aria-hidden="true" />
            <p className="text-xs font-semibold text-stone-100">
              Audio-guided step — follow compass heading {heading}° {cardinalFromBearing(heading)}
            </p>
          </div>
        )}
      </div>

      {/* Free View Mode Toggle, Zoom, Open Map & Speak Controls */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-stone-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#11151B]">
        <div className="flex items-center gap-1">
          {photoState.available && photoState.imageUrl && !photoFailed && (
            <button
              type="button"
              onClick={() => setPreferAerial((prev) => !prev)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 px-2 text-[11px] font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              <span>{preferAerial ? 'Street Photo' : 'Aerial View'}</span>
            </button>
          )}

          {!showStreetPhoto && hasCoords && (
            <button
              type="button"
              onClick={() =>
                setAerialLayer((prev) => (prev === 'satellite' ? 'street' : 'satellite'))
              }
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 px-2 text-[11px] font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              <span>{aerialLayer === 'satellite' ? 'OSM Street' : 'Satellite'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!hasCoords}
            onClick={() => setZoomedIn((prev) => !prev)}
            aria-label={zoomedIn ? 'Zoom out step image' : 'Zoom closer into step image'}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 px-2 text-[11px] font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-40 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
          >
            {zoomedIn ? (
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{zoomedIn ? '18x' : '19x'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {openViewerUrl && (
            <a
              href={openViewerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 px-2 text-[11px] font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-amber-300 dark:hover:bg-white/10"
            >
              <span>{photoState.source === 'panoramax' ? '360° Free' : 'Open OSM'}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
          <button
            type="button"
            data-instant-action="true"
            onClick={speakFullStep}
            aria-label={`Speak step ${stepNumber} walking instructions`}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-amber-400 px-2.5 text-[11px] font-bold text-stone-950 hover:bg-amber-300 cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Speak</span>
          </button>
        </div>
      </div>

      {/* Step Instruction Copy */}
      <div className="space-y-1 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-stone-600 dark:text-stone-400">
          <span className="font-sans font-bold text-stone-950 dark:text-amber-300">
            Step {stepNumber} of {totalSteps}
            {step.maneuver ? ` · ${step.maneuver.replace(/_/g, ' ')}` : ''}
          </span>
          <span>
            {step.distanceMeters}m (~{approxSteps} steps) · {heading}°{' '}
            {cardinalFromBearing(heading)}
          </span>
        </div>
        <p className="text-sm font-semibold leading-snug text-stone-950 dark:text-stone-100">
          {step.instruction}
        </p>
        {step.landmarkCue && (
          <p className="text-xs text-stone-600 dark:text-stone-400">{step.landmarkCue}</p>
        )}
      </div>
    </div>
  );
}
