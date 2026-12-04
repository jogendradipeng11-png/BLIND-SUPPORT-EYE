import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Compass,
  ImagePlus,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import type {
  CalibrationState,
  CameraSourceMode,
  SampleCameraScene,
  VisionAnalysisResult,
} from '../types/navigation';
import { SAMPLE_CAMERA_SCENES } from '../lib/offlineRoutes';

interface CameraEyesViewportProps {
  cameraMode: CameraSourceMode;
  activeSample: SampleCameraScene;
  uploadedImageUrl: string | null;
  cameraError: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  imageRef: React.RefObject<HTMLImageElement | null>;
  facingMode: 'environment' | 'user';
  offlineMode: boolean;
  isScanning: boolean;
  isGuidanceActive: boolean;
  scanIntervalSec?: number;
  liveScanTicks?: number;
  analysis: VisionAnalysisResult | null;
  calibration: CalibrationState;
  onStartLiveCamera: () => void;
  onFlipCamera: () => void;
  onSelectSampleScene: (scene: SampleCameraScene) => void;
  onUploadImage: (file: File) => void;
  onDoubleTapRecalibrate: () => void;
  onReplayAnswer?: () => void;
}

function formatBearing(deg: number | null, fallback: number): string {
  const val = deg !== null ? Math.round(((deg % 360) + 360) % 360) : fallback;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = dirs[Math.round(val / 45) % 8];
  return `${String(val).padStart(3, '0')}° ${cardinal}`;
}

export function CameraEyesViewport({
  cameraMode,
  activeSample,
  uploadedImageUrl,
  cameraError,
  videoRef,
  imageRef,
  facingMode,
  offlineMode,
  isScanning,
  isGuidanceActive,
  scanIntervalSec = 1,
  liveScanTicks = 0,
  analysis,
  calibration,
  onStartLiveCamera,
  onFlipCamera,
  onSelectSampleScene,
  onUploadImage,
  onDoubleTapRecalibrate,
  onReplayAnswer,
}: CameraEyesViewportProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastTapRef = useRef<number>(0);
  const [imageLoadError, setImageLoadError] = useState(false);
  const [tapRippleVisible, setTapRippleVisible] = useState(false);

  useEffect(() => {
    setImageLoadError(false);
  }, [activeSample.imageUrl, uploadedImageUrl, cameraMode]);

  const triggerCalibrationGesture = () => {
    setTapRippleVisible(true);
    onDoubleTapRecalibrate();
    window.setTimeout(() => setTapRippleVisible(false), 900);
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, label')) return;
    const now = Date.now();
    if (now - lastTapRef.current < 340) {
      e.preventDefault();
      lastTapRef.current = 0;
      triggerCalibrationGesture();
    } else {
      lastTapRef.current = now;
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, label')) return;
    triggerCalibrationGesture();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadImage(file);
      e.target.value = '';
    }
  };

  const currentImageSrc =
    cameraMode === 'upload' && uploadedImageUrl ? uploadedImageUrl : activeSample.imageUrl;

  const pulsePerimeterStyle =
    analysis?.urgencyLevel === 'danger'
      ? 'border-red-400/65 shadow-[0_0_24px_rgba(248,113,113,0.28)]'
      : analysis?.urgencyLevel === 'caution'
        ? 'border-amber-400/65 shadow-[0_0_24px_rgba(251,191,36,0.25)]'
        : 'border-emerald-400/55 shadow-[0_0_24px_rgba(52,211,153,0.22)]';

  return (
    <section aria-label="Live Camera Eyes Viewport" className="space-y-3">
      {/* Source Selector Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Camera input source"
          className="flex flex-wrap items-center gap-1.5 rounded-xl bg-stone-200/80 p-1 dark:bg-white/[0.06]"
        >
          <button
            type="button"
            onClick={onStartLiveCamera}
            aria-pressed={cameraMode === 'live'}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              cameraMode === 'live'
                ? 'bg-amber-400 text-stone-950'
                : 'text-stone-700 hover:text-stone-950 dark:text-stone-300 dark:hover:text-white'
            }`}
          >
            <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Live Camera</span>
          </button>

          {SAMPLE_CAMERA_SCENES.map((scene) => {
            const active = cameraMode === 'sample' && activeSample.id === scene.id;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => onSelectSampleScene(scene)}
                aria-pressed={active}
                className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                    : 'text-stone-700 hover:text-stone-950 dark:text-stone-300 dark:hover:text-white'
                }`}
              >
                {scene.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-pressed={cameraMode === 'upload'}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              cameraMode === 'upload'
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                : 'text-stone-700 hover:text-stone-950 dark:text-stone-300 dark:hover:text-white'
            }`}
          >
            <ImagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Upload Photo</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Upload or capture a camera frame for spatial explanation"
          />
        </div>

        {cameraMode === 'live' && (
          <button
            type="button"
            onClick={onFlipCamera}
            aria-label={`Switch to ${facingMode === 'environment' ? 'front' : 'rear'} camera`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-200 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{facingMode === 'environment' ? 'Rear Lens' : 'Front Lens'}</span>
          </button>
        )}
      </div>

      {/* Clean, Unobstructed Camera Viewport (All instructions live in the Side Panel!) */}
      <div className="relative">
        {isGuidanceActive && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-1 rounded-[18px] border-2 animate-nav-breath-frame motion-reduce:animate-none ${pulsePerimeterStyle}`}
          />
        )}
        <div
          role="region"
          aria-label="Unobstructed camera eyes feed. All live instructions appear in the Side Instruction Panel. Double tap camera to recalibrate compass."
          onDoubleClick={handleDoubleClick}
          onTouchEnd={handleTouchEnd}
          className={`relative aspect-[16/10] sm:aspect-[16/9] w-full overflow-hidden rounded-2xl border bg-stone-950 select-none transition-colors duration-300 ${
            isGuidanceActive
              ? 'border-amber-400/55 dark:border-amber-400/45'
              : 'border-stone-300 dark:border-white/15'
          }`}
        >
          {/* Live Video Stream */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover ${cameraMode === 'live' ? 'block' : 'hidden'}`}
          />

          {/* Sample / Uploaded Still Camera Feed */}
          {cameraMode !== 'live' && !imageLoadError && (
            <img
              ref={imageRef}
              src={currentImageSrc}
              alt={
                cameraMode === 'upload'
                  ? 'Uploaded camera photo for spatial obstacle guidance'
                  : activeSample.environment
              }
              referrerPolicy="no-referrer"
              onError={() => setImageLoadError(true)}
              className="h-full w-full object-cover"
            />
          )}

          {/* Zero-Broken-Image Styled Fallback */}
          {cameraMode !== 'live' && imageLoadError && (
            <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-stone-900 via-stone-950 to-amber-950/30 p-6 text-center text-stone-200">
              <Camera className="mb-3 h-10 w-10 text-amber-400" aria-hidden="true" />
              <p className="font-display text-base font-bold">{activeSample.label}</p>
              <p className="mt-1 max-w-md text-sm text-stone-400">{activeSample.environment}</p>
            </div>
          )}

          {/* Brief transient recalibration indicator ONLY while actively double-tap recalibrating */}
          {(tapRippleVisible || calibration.isCalibrating) && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 backdrop-blur-[2px]">
              <div className="flex items-center gap-2.5 rounded-xl border border-amber-300 bg-stone-950/95 px-5 py-3 text-amber-300 shadow-lg">
                <Compass className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span className="font-display text-sm font-bold tracking-wide">
                  Recalibrating Compass &amp; Depth Plane
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Clean External Camera Telemetry Strip (Outside the video so nothing obscures the lens) */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 dark:border-white/10 dark:bg-[#11151B] dark:text-stone-300">
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          <Compass className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
          <span>{formatBearing(calibration.compassHeading, calibration.referenceBearing)}</span>
          <span aria-hidden="true" className="text-stone-400">·</span>
          <span>{calibration.precisionLabel}</span>
          {calibration.gpsAccuracyMeters !== null && (
            <>
              <span aria-hidden="true" className="text-stone-400">·</span>
              <span>±{Math.round(calibration.gpsAccuracyMeters)}m GPS</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-stone-600 dark:text-stone-400">
          <span className="font-semibold text-stone-900 dark:text-stone-100">
            {offlineMode ? 'Offline Vision' : 'Live AI Vision'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {isGuidanceActive && scanIntervalSec > 0
              ? `Every ${scanIntervalSec}s Scan${liveScanTicks > 0 ? ` (#${liveScanTicks})` : ''}`
              : isScanning
                ? 'Scanning scene...'
                : 'Double-tap camera to recalibrate'}
          </span>
        </div>
      </div>

      {/* Live Walk-Forward Instant Identification, Objects & Route Suggestion Banner */}
      {analysis && (
        <div
          role="status"
          aria-live="polite"
          className={`space-y-1.5 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
            analysis.urgencyLevel === 'danger'
              ? 'border-red-500/60 bg-red-600/12 text-red-900 dark:text-red-100'
              : analysis.urgencyLevel === 'caution'
                ? 'border-amber-400/65 bg-amber-400/14 text-amber-950 dark:text-amber-100'
                : 'border-emerald-500/55 bg-emerald-500/12 text-emerald-950 dark:text-emerald-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold leading-snug">{analysis.urgentAlert}</span>
            <div className="flex shrink-0 items-center gap-2">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wide opacity-90">
                {analysis.safestPathDirection.replace(/_/g, ' ')}
              </span>
              {onReplayAnswer && (
                <button
                  type="button"
                  data-instant-action="true"
                  onClick={onReplayAnswer}
                  aria-label="Replay identified objects and suggested walking route aloud"
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-stone-950/85 px-2.5 text-[11px] font-bold text-amber-300 hover:bg-stone-900 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Replay</span>
                </button>
              )}
            </div>
          </div>

          {analysis.visibleObjects.length > 0 && (
            <p className="text-[11px] sm:text-xs font-medium opacity-90">
              <span className="font-bold">Objects:</span>{' '}
              {analysis.visibleObjects
                .slice(0, 4)
                .map((o) => o.name)
                .join(' · ')}
            </p>
          )}

          {analysis.safestPathInstruction &&
            analysis.safestPathInstruction.toLowerCase() !== analysis.urgentAlert.toLowerCase() && (
              <p className="text-[11px] sm:text-xs font-semibold">
                <span className="font-bold">Route:</span> {analysis.safestPathInstruction}
              </p>
            )}
        </div>
      )}

      {cameraError && (
        <p
          role="status"
          className="text-sm font-medium text-amber-700 dark:text-amber-300"
        >
          {cameraError}
        </p>
      )}
    </section>
  );
}
