import React, { useEffect, useState } from 'react';
import {
  Camera,
  Compass,
  ExternalLink,
  Eye,
  RotateCcw,
  RotateCw,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { RouteWaypoint } from '../types/navigation';
import { cardinalFromBearing } from '../lib/offlineMapStore';

interface StepStreetViewCardProps {
  step: RouteWaypoint;
  stepNumber: number;
  totalSteps: number;
  googleMapsEnabled: boolean;
  offlineMode: boolean;
  compact?: boolean;
  onSpeakText: (text: string, urgent?: boolean) => void;
}

interface StreetViewMetaState {
  checkedKey: string;
  loading: boolean;
  available: boolean;
  date: string | null;
  copyright: string | null;
  reason?: string;
}

export function StepStreetViewCard({
  step,
  stepNumber,
  totalSteps,
  googleMapsEnabled,
  offlineMode,
  compact = false,
  onSpeakText,
}: StepStreetViewCardProps) {
  const [headingOffset, setHeadingOffset] = useState<number>(0);
  const [fov, setFov] = useState<number>(90);
  const [imgFailed, setImgFailed] = useState<boolean>(false);
  const [meta, setMeta] = useState<StreetViewMetaState>({
    checkedKey: '',
    loading: false,
    available: false,
    date: null,
    copyright: null,
  });

  const hasCoords =
    typeof step.lat === 'number' &&
    typeof step.lng === 'number' &&
    Number.isFinite(step.lat) &&
    Number.isFinite(step.lng);

  // Reset camera POV offset whenever user switches steps
  useEffect(() => {
    setHeadingOffset(0);
    setFov(90);
    setImgFailed(false);
  }, [step.id, step.lat, step.lng]);

  // Query free Street View Metadata endpoint before loading static Street View image
  useEffect(() => {
    if (!hasCoords || !googleMapsEnabled || offlineMode) {
      setMeta({
        checkedKey: '',
        loading: false,
        available: false,
        date: null,
        copyright: null,
        reason: offlineMode
          ? 'OFFLINE'
          : !googleMapsEnabled
            ? 'MAPS_KEY_NOT_CONFIGURED'
            : 'NO_COORDS',
      });
      return;
    }

    const key = `${step.lat!.toFixed(5)},${step.lng!.toFixed(5)}`;
    let cancelled = false;
    setMeta((prev) => ({ ...prev, checkedKey: key, loading: true }));
    setImgFailed(false);

    fetch(`/api/maps/streetview/metadata?lat=${step.lat}&lng=${step.lng}`)
      .then((res) => res.json())
      .then((data: { available?: boolean; date?: string | null; copyright?: string | null; reason?: string }) => {
        if (cancelled) return;
        setMeta({
          checkedKey: key,
          loading: false,
          available: Boolean(data.available),
          date: data.date ?? null,
          copyright: data.copyright ?? null,
          reason: data.reason,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setMeta({
          checkedKey: key,
          loading: false,
          available: false,
          date: null,
          copyright: null,
          reason: 'NETWORK_ERROR',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [googleMapsEnabled, hasCoords, offlineMode, step.lat, step.lng]);

  const effectiveHeading = ((Math.round(step.targetBearing + headingOffset) % 360) + 360) % 360;
  const approxSteps = Math.max(1, Math.round(step.distanceMeters / 0.72));

  const streetViewImageUrl =
    hasCoords && googleMapsEnabled && !offlineMode && meta.available
      ? `/api/maps/streetview?lat=${step.lat}&lng=${step.lng}&heading=${effectiveHeading}&fov=${fov}&pitch=0&size=640x360`
      : null;

  const externalStreetViewUrl = hasCoords
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${step.lat},${step.lng}&heading=${effectiveHeading}&pitch=0&fov=${fov}`
    : null;

  const speakFullStep = () => {
    onSpeakText(
      `Step ${stepNumber} of ${totalSteps}: ${step.instruction} Distance ${step.distanceMeters} meters, about ${approxSteps} walking steps, heading ${cardinalFromBearing(
        step.targetBearing
      )} at ${step.targetBearing} degrees. ${step.landmarkCue}`,
      true
    );
  };

  return (
    <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50 dark:border-white/15 dark:bg-[#0D1117]">
      {/* Real Google Street View Visual Frame */}
      <div
        className={`relative w-full overflow-hidden bg-stone-900 ${
          compact ? 'h-40 sm:h-44' : 'h-48 sm:h-56'
        }`}
      >
        {streetViewImageUrl && !imgFailed ? (
          <>
            <img
              src={streetViewImageUrl}
              alt={`Google Street View for step ${stepNumber}: ${step.instruction}`}
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
            />
            {/* Top-left Step Badge + Walking Direction */}
            <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-lg bg-stone-950/85 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
              <Eye className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>
                Step {stepNumber}/{totalSteps} · Street View ({effectiveHeading}°{' '}
                {cardinalFromBearing(effectiveHeading)})
              </span>
            </div>

            {/* Bottom attribution & capture date from Street View Metadata */}
            {(meta.date || meta.copyright) && (
              <div className="pointer-events-none absolute bottom-2 right-2.5 rounded bg-stone-950/80 px-2 py-0.5 text-[10px] font-medium text-stone-200">
                {[meta.copyright || '© Google', meta.date].filter(Boolean).join(' · ')}
              </div>
            )}
          </>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-stone-300">
            <Camera className="h-6 w-6 text-amber-400" aria-hidden="true" />
            <p className="text-xs font-semibold text-stone-100">
              {meta.loading
                ? 'Loading real Google Street View image for this step...'
                : offlineMode
                  ? 'Offline Mode — Saved compass & spoken step guidance active'
                  : !googleMapsEnabled
                    ? 'Enable Google Maps Platform to display live Street View photos for each step'
                    : !hasCoords
                      ? 'Audio-only step (no GPS coordinates saved on this step)'
                      : 'No outdoor Google Street View panorama within 50m of this footpath step'}
            </p>
            {hasCoords && (
              <p className="font-mono text-[11px] text-stone-400">
                {step.lat!.toFixed(5)}, {step.lng!.toFixed(5)} · Heading {step.targetBearing}°{' '}
                {cardinalFromBearing(step.targetBearing)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Camera POV Rotation Controls & 360° Deep Link */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-stone-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#11151B]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!streetViewImageUrl || imgFailed}
            onClick={() => setHeadingOffset((prev) => prev - 45)}
            aria-label="Rotate Street View left 45 degrees"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 px-2 text-[11px] font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-40 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Left</span>
          </button>
          <button
            type="button"
            disabled={!streetViewImageUrl || imgFailed || headingOffset === 0}
            onClick={() => setHeadingOffset(0)}
            aria-label="Center Street View straight ahead along walking path"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 px-2 text-[11px] font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-40 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <span>Ahead</span>
          </button>
          <button
            type="button"
            disabled={!streetViewImageUrl || imgFailed}
            onClick={() => setHeadingOffset((prev) => prev + 45)}
            aria-label="Rotate Street View right 45 degrees"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 px-2 text-[11px] font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-40 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
          >
            <span>Right</span>
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!streetViewImageUrl || imgFailed}
            onClick={() => setFov((prev) => (prev <= 60 ? 90 : 55))}
            aria-label={fov <= 60 ? 'Zoom out Street View' : 'Zoom in Street View'}
            className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-stone-300 px-2 text-[11px] font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-40 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
          >
            {fov <= 60 ? (
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {externalStreetViewUrl && (
            <a
              href={externalStreetViewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 px-2 text-[11px] font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-amber-300 dark:hover:bg-white/10"
            >
              <span>360° View</span>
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
            {step.distanceMeters}m (~{approxSteps} steps) · {step.targetBearing}°{' '}
            {cardinalFromBearing(step.targetBearing)}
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
