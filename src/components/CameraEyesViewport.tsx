import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Compass,
  ImagePlus,
  OctagonAlert,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import type {
  CalibrationState,
  CameraSourceMode,
  PathDirection,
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
  analysis: VisionAnalysisResult | null;
  calibration: CalibrationState;
  onStartLiveCamera: () => void;
  onFlipCamera: () => void;
  onSelectSampleScene: (scene: SampleCameraScene) => void;
  onUploadImage: (file: File) => void;
  onDoubleTapRecalibrate: () => void;
  onReplayAlert: () => void;
}

function getDirectionMeta(dir: PathDirection) {
  switch (dir) {
    case 'straight':
      return { label: 'Walk Straight', Icon: ArrowUp };
    case 'slight_left':
      return { label: 'Bear Slightly Left', Icon: ArrowUpLeft };
    case 'slight_right':
      return { label: 'Bear Slightly Right', Icon: ArrowUpRight };
    case 'turn_left':
      return { label: 'Turn Left', Icon: ArrowLeft };
    case 'turn_right':
      return { label: 'Turn Right', Icon: ArrowRight };
    case 'stop':
      return { label: 'Pause and Check', Icon: OctagonAlert };
    default:
      return { label: 'Walk Straight', Icon: ArrowUp };
  }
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
  analysis,
  calibration,
  onStartLiveCamera,
  onFlipCamera,
  onSelectSampleScene,
  onUploadImage,
  onDoubleTapRecalibrate,
  onReplayAlert,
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
    // Do not intercept taps on interactive overlay buttons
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

  const directionMeta = getDirectionMeta(analysis?.safestPathDirection ?? 'straight');
  const DirectionIcon = directionMeta.Icon;

  const urgencyStyle =
    analysis?.urgencyLevel === 'danger'
      ? 'bg-red-950/92 text-red-50 border-red-400/70'
      : analysis?.urgencyLevel === 'caution'
        ? 'bg-amber-950/92 text-amber-50 border-amber-400/70'
        : 'bg-stone-950/90 text-stone-50 border-emerald-400/50';

  const pulsePerimeterStyle =
    analysis?.urgencyLevel === 'danger'
      ? 'border-red-400/60 shadow-[0_0_24px_rgba(248,113,113,0.28)]'
      : analysis?.urgencyLevel === 'caution'
        ? 'border-amber-400/65 shadow-[0_0_24px_rgba(251,191,36,0.25)]'
        : 'border-emerald-400/55 shadow-[0_0_24px_rgba(52,211,153,0.22)]';

  const pulseRippleBorder =
    analysis?.urgencyLevel === 'danger'
      ? 'border-red-400/55'
      : analysis?.urgencyLevel === 'caution'
        ? 'border-amber-400/55'
        : 'border-emerald-400/50';

  const leftObstacles = analysis?.obstacles.filter((o) => o.zone === 'left') ?? [];
  const centerObstacles = analysis?.obstacles.filter((o) => o.zone === 'center') ?? [];
  const rightObstacles = analysis?.obstacles.filter((o) => o.zone === 'right') ?? [];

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

      {/* Main Camera Viewport with Calming Active-Navigation Pulse & Double-Tap Recalibration Gesture */}
      <div className="relative">
        {isGuidanceActive && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-1 rounded-[18px] border-2 animate-nav-breath-frame motion-reduce:animate-none ${pulsePerimeterStyle}`}
          />
        )}
        <div
          role="region"
          aria-label="Camera eyes feed. Double tap anywhere on the camera image to recalibrate navigation precision."
          onDoubleClick={handleDoubleClick}
          onTouchEnd={handleTouchEnd}
          className={`relative aspect-[16/10] sm:aspect-[16/9] w-full overflow-hidden rounded-2xl border bg-stone-950 select-none transition-colors duration-300 ${
            isGuidanceActive
              ? 'border-amber-400/50 dark:border-amber-400/45'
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

        {/* Top Measured Contrast Scrim: Heading, Precision & Mode Metadata (Unboxed, Zero Pills) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-4 pt-3.5 pb-10">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs font-medium text-stone-100">
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
              <Compass className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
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

            <div className="flex items-center gap-2 text-stone-200">
              <span>{offlineMode ? 'Offline Vision Active' : 'Live AI Vision'}</span>
              <span aria-hidden="true" className="text-stone-400">·</span>
              <span>{isScanning ? 'Scanning scene...' : isGuidanceActive ? 'Continuous Guidance' : 'Standby'}</span>
            </div>
          </div>
        </div>

        {/* Center Spatial Guidance Vector & Corridor Risk Readout */}
        <div className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 flex flex-col items-center gap-3">
          {tapRippleVisible || calibration.isCalibrating ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-amber-300 bg-stone-950/92 px-5 py-3 text-amber-300 shadow-lg">
              <Compass className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span className="font-display text-sm font-bold tracking-wide">
                Recalibrating Compass &amp; Depth Plane
              </span>
            </div>
          ) : (
            (analysis || isGuidanceActive) && (
              <div className="relative flex items-center justify-center">
                {isGuidanceActive && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 rounded-xl border-2 animate-nav-breath-ripple motion-reduce:hidden ${pulseRippleBorder}`}
                  />
                )}
                <div className="relative flex items-center gap-2.5 rounded-xl border border-white/20 bg-stone-950/80 px-4 py-2 text-white backdrop-blur-sm">
                  <DirectionIcon
                    className={`h-5 w-5 shrink-0 ${
                      analysis?.urgencyLevel === 'danger'
                        ? 'text-red-400'
                        : analysis?.urgencyLevel === 'caution'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-display text-sm sm:text-base font-bold whitespace-nowrap">
                    {analysis ? directionMeta.label : 'Guidance Active'}
                  </span>
                </div>
              </div>
            )
          )}

          {/* Subtle Left / Center / Right Obstacle Corridor Readout (never hue-only) */}
          {analysis && analysis.obstacles.length > 0 && (
            <div className="grid w-full max-w-lg grid-cols-3 gap-2 text-center text-[11px] sm:text-xs font-semibold">
              <div
                className={`rounded-lg px-2 py-1 backdrop-blur-sm ${
                  leftObstacles.length > 0
                    ? 'bg-amber-950/80 text-amber-100 border border-amber-400/50'
                    : 'bg-black/45 text-stone-300 border border-white/10'
                }`}
              >
                <span className="inline-flex items-center gap-1">
                  <ArrowDownLeft className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {leftObstacles.length > 0 ? leftObstacles[0].name : 'Left Clear'}
                  </span>
                </span>
              </div>
              <div
                className={`rounded-lg px-2 py-1 backdrop-blur-sm ${
                  centerObstacles.length > 0
                    ? 'bg-red-950/85 text-red-100 border border-red-400/60'
                    : 'bg-black/45 text-stone-300 border border-white/10'
                }`}
              >
                <span className="truncate block">
                  {centerObstacles.length > 0 ? centerObstacles[0].name : 'Ahead Clear'}
                </span>
              </div>
              <div
                className={`rounded-lg px-2 py-1 backdrop-blur-sm ${
                  rightObstacles.length > 0
                    ? 'bg-amber-950/80 text-amber-100 border border-amber-400/50'
                    : 'bg-black/45 text-stone-300 border border-white/10'
                }`}
              >
                <span className="inline-flex items-center gap-1">
                  <span className="truncate">
                    {rightObstacles.length > 0 ? rightObstacles[0].name : 'Right Clear'}
                  </span>
                  <ArrowDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Measured Contrast Scrim: Live Fast Voice Alert Readout */}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-4 pt-12 pb-3.5">
          <div className="flex items-end justify-between gap-3">
            <div
              role="alert"
              aria-live="assertive"
              className={`flex-1 rounded-xl border px-3.5 py-2.5 ${urgencyStyle}`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold opacity-90">
                {analysis?.urgencyLevel === 'danger' ? (
                  <OctagonAlert className="h-4 w-4 text-red-400 shrink-0" aria-hidden="true" />
                ) : analysis?.urgencyLevel === 'caution' ? (
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {analysis?.urgencyLevel === 'danger'
                    ? 'Immediate Hazard Alert'
                    : analysis?.urgencyLevel === 'caution'
                      ? 'Caution Adjustment'
                      : 'Safe Path Guidance'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-normal">Double-tap camera to recalibrate</span>
              </div>
              <p className="mt-1 font-display text-sm sm:text-base font-bold leading-snug">
                {analysis
                  ? analysis.urgentAlert
                  : 'Press Start Guidance or Scan Surroundings to hear your immediate path and obstacles.'}
              </p>
            </div>

            <button
              type="button"
              onClick={onReplayAlert}
              aria-label="Repeat last spoken voice alert"
              className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-xl border border-white/20 bg-stone-900/90 text-amber-400 hover:bg-stone-800 transition-colors cursor-pointer"
            >
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        </div>
      </div>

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
