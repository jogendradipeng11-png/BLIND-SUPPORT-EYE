import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  AudioLines,
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  Flag,
  Focus,
  Globe,
  HelpCircle,
  Moon,
  Navigation,
  OctagonAlert,
  Radar,
  Send,
  Sparkles,
  Sun,
  Volume2,
  WifiOff,
} from 'lucide-react';
import type {
  AudioSettings,
  EnvironmentType,
  GuidanceLogEntry,
  LensInspectionResult,
  LocationMemoryRecord,
  MapsGroundingResult,
  ModelRuntimeStatus,
  OfflineMapRegion,
  PathDirection,
  RecordedObstaclePin,
  RecordedSafeRoute,
  RouteCoordinate,
  SavedRoute,
  SpatialZone,
  VisionAnalysisResult,
} from '../types/navigation';
import type { WorkspaceSection } from './Header';
import { OfflineMapRegionPanel } from './OfflineMapRegionPanel';
import { LocationMemoryPanel } from './LocationMemoryPanel';
import { ModelHubPanel } from './ModelHubPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { StepStreetViewCard } from './StepStreetViewCard';
import type { SaveMapRoutePayload } from './InteractiveStreetMap';
import { SUPPORTED_LANGUAGES } from '../lib/languages';
import type { WebCachedModelStatus } from '../lib/localWebCacheModels';
import type { CachedLocalLlmRecord } from '../lib/localBrowserLlm';

interface SurroundingsPanelProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  destination: string;
  onChangeDestination: (dest: string) => void;
  onAskCamera: (question: string) => void;
  isAsking: boolean;
  offlineMode: boolean;
  analysis: VisionAnalysisResult | null;
  lensResult: LensInspectionResult | null;
  logs: GuidanceLogEntry[];
  savedRoutes: SavedRoute[];
  activeRouteId: string | null;
  activeStepIndex: number;
  onSelectRoute: (route: SavedRoute) => void;
  onStepRoute: (delta: number) => void;
  onCompleteRouteAndAutoSave: () => void;
  onRepeatRouteStep: () => void;
  onSaveCustomRoute: (name: string, destination: string, notes: string) => void;
  onSpeakText: (text: string, urgent?: boolean) => void;
  onReadAllObjects: () => void;
  audioSettings: AudioSettings;
  onUpdateAudioSettings: (patch: Partial<AudioSettings>) => void;
  onSelectLanguage: (langCode: string) => void;
  isDarkTheme: boolean;
  onToggleTheme: () => void;
  // Location Memory (Indoor & Outdoor)
  memories: LocationMemoryRecord[];
  activeMemoryId: string | null;
  isRecallingLocation: boolean;
  lastRecallSummary: string | null;
  onRecordCurrentPlace: (name: string, environment: EnvironmentType, notes: string) => void;
  onRecallWhereAmI: () => void;
  onOpenAndGuideMemory: (record: LocationMemoryRecord) => void;
  onDeleteMemory: (id: string) => void;
  // Offline map & Google Maps grounding props
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  liveStreetAddress?: string | null;
  compassHeading: number | null;
  routesSubView: 'memory' | 'maps';
  onChangeRoutesSubView: (view: 'memory' | 'maps') => void;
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
  onRequestCurrentGps: () => void;
  // 62-model hub & Web-Cache offline models + Browser-Cached Local LLMs
  modelStatus: ModelRuntimeStatus | null;
  webCachedModels: WebCachedModelStatus[];
  cachingModelId: string | null;
  cachingProgressText: string | null;
  onCacheWebModel: (modelId: 'local-coco-ssd-lite' | 'local-coco-ssd-mobilenet') => void;
  onClearWebModelCache: () => void;
  onRefreshModelStatus: () => void;
  cachedLocalLlms: CachedLocalLlmRecord[];
  activeLocalLlmId: string | null;
  downloadingLlmId: string | null;
  llmDownloadProgress: { percent: number; text: string } | null;
  onDownloadLocalLlm: (llmId: string) => void;
  onClearLocalLlmCache: () => void;
  // Side Instruction & Gemini Voice companion props
  isGuidanceActive: boolean;
  handsFreeVoice: boolean;
  isListening: boolean;
  isVoiceOrchestrating: boolean;
  isAssistantSpeaking: boolean;
  lastAiActionLabel: string | null;
  onReplayAlert: () => void;
  onExplainAllButtons: () => void;
  // Recorded Route + Obstacles for Safe Return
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

function getSideDirectionMeta(dir: PathDirection) {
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

const QUICK_VOICE_QUESTIONS = [
  'What is on my left, ahead, and right?',
  'Which way should I turn right now?',
  'Where am I standing right now?',
  'Read any visible signs',
];

export function SurroundingsPanel({
  activeSection,
  onSelectSection,
  destination,
  onChangeDestination,
  onAskCamera,
  isAsking,
  offlineMode,
  analysis,
  lensResult,
  logs,
  savedRoutes,
  activeRouteId,
  activeStepIndex,
  onSelectRoute,
  onStepRoute,
  onCompleteRouteAndAutoSave,
  onRepeatRouteStep,
  onSaveCustomRoute,
  onSpeakText,
  onReadAllObjects,
  audioSettings,
  onUpdateAudioSettings,
  onSelectLanguage,
  isDarkTheme,
  onToggleTheme,
  memories,
  activeMemoryId,
  isRecallingLocation,
  lastRecallSummary,
  onRecordCurrentPlace,
  onRecallWhereAmI,
  onOpenAndGuideMemory,
  onDeleteMemory,
  gpsLatitude,
  gpsLongitude,
  liveStreetAddress,
  compassHeading,
  routesSubView,
  onChangeRoutesSubView,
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
  onRequestCurrentGps,
  modelStatus,
  webCachedModels,
  cachingModelId,
  cachingProgressText,
  onCacheWebModel,
  onClearWebModelCache,
  onRefreshModelStatus,
  cachedLocalLlms,
  activeLocalLlmId,
  downloadingLlmId,
  llmDownloadProgress,
  onDownloadLocalLlm,
  onClearLocalLlmCache,
  isGuidanceActive,
  handsFreeVoice,
  isListening,
  isVoiceOrchestrating,
  isAssistantSpeaking,
  lastAiActionLabel,
  onReplayAlert,
  onExplainAllButtons,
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
}: SurroundingsPanelProps) {
  const [questionInput, setQuestionInput] = useState('');
  const [zoneFilter, setZoneFilter] = useState<'all' | SpatialZone>('all');
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteNotes, setNewRouteNotes] = useState('');
  const [googleMapsEnabled, setGoogleMapsEnabled] = useState<boolean>(
    Boolean((import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim())
  );

  useEffect(() => {
    let cancelled = false;
    fetch('/api/maps/config')
      .then((res) => res.json())
      .then((data: { googleMapsEnabled?: boolean }) => {
        if (!cancelled && typeof data.googleMapsEnabled === 'boolean') {
          setGoogleMapsEnabled(data.googleMapsEnabled);
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const directionMeta = getSideDirectionMeta(analysis?.safestPathDirection ?? 'straight');
  const DirectionIcon = directionMeta.Icon;
  const leftObstacles = analysis?.obstacles.filter((o) => o.zone === 'left') ?? [];
  const centerObstacles = analysis?.obstacles.filter((o) => o.zone === 'center') ?? [];
  const rightObstacles = analysis?.obstacles.filter((o) => o.zone === 'right') ?? [];

  const urgencyPanelClass =
    analysis?.urgencyLevel === 'danger'
      ? 'border-red-500/60 bg-red-50 text-red-950 dark:border-red-400/50 dark:bg-red-950/45 dark:text-red-50'
      : analysis?.urgencyLevel === 'caution'
        ? 'border-amber-500/60 bg-amber-50 text-amber-950 dark:border-amber-400/50 dark:bg-amber-950/40 dark:text-amber-50'
        : 'border-emerald-500/45 bg-emerald-50/70 text-stone-950 dark:border-emerald-400/35 dark:bg-emerald-950/25 dark:text-stone-50';

  const activeRoute = savedRoutes.find((r) => r.id === activeRouteId) ?? null;
  const currentStep = activeRoute ? activeRoute.steps[activeStepIndex] : null;
  const isOnFinalStep = activeRoute ? activeStepIndex >= activeRoute.steps.length - 1 : false;

  const filteredObjects =
    analysis?.visibleObjects.filter((obj) =>
      zoneFilter === 'all' ? true : obj.zone === zoneFilter
    ) ?? [];

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = questionInput.trim();
    if (!trimmed) return;
    onAskCamera(trimmed);
    setQuestionInput('');
  };

  const handleSaveRouteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetDest = destination.trim() || newRouteName.trim();
    if (!targetDest) return;
    const title = newRouteName.trim() || `Saved route to ${targetDest}`;
    onSaveCustomRoute(title, targetDest, newRouteNotes.trim());
    setNewRouteName('');
    setNewRouteNotes('');
  };

  const tabs: { id: WorkspaceSection; label: string }[] = [
    { id: 'guidance', label: 'Guidance' },
    { id: 'objects', label: `Objects (${analysis?.visibleObjects.length ?? 0})` },
    { id: 'routes', label: 'Memory & Maps' },
    { id: 'audio', label: 'AI & Voice' },
  ];

  return (
    <aside
      aria-label="Live Side Instructions, AI Voice Companion, Location Memory, and Settings Panel"
      className="flex flex-col rounded-2xl border border-stone-200 bg-white dark:border-white/10 dark:bg-[#11151B] overflow-hidden"
    >
      {/* Dedicated Side Instruction Card (Moved cleanly out of Camera Viewport!) */}
      <section
        aria-label="Live Walking Instruction"
        className="border-b border-stone-200 p-4 space-y-3 dark:border-white/10 bg-stone-50/70 dark:bg-[#0D1117]"
      >
        <div className={`rounded-xl border p-3.5 space-y-2.5 ${urgencyPanelClass}`}>
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                <DirectionIcon
                  className={`h-4 w-4 shrink-0 ${
                    analysis?.urgencyLevel === 'danger'
                      ? 'text-red-600 dark:text-red-400'
                      : analysis?.urgencyLevel === 'caution'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-display text-sm font-extrabold tracking-tight">
                  {analysis
                    ? directionMeta.label
                    : isGuidanceActive
                      ? 'Guidance Active'
                      : 'Side Instruction Ready'}
                </span>
                <span aria-hidden="true" className="opacity-50">·</span>
                <span className="inline-flex items-center gap-1 font-semibold opacity-90">
                  {analysis?.urgencyLevel === 'danger' ? (
                    <>
                      <OctagonAlert className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                      <span>Immediate Hazard</span>
                    </>
                  ) : analysis?.urgencyLevel === 'caution' ? (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      <span>Caution</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <span>Safe Path</span>
                    </>
                  )}
                </span>
              </div>

              <p
                role="alert"
                aria-live="assertive"
                className="font-display text-sm sm:text-base font-bold leading-snug"
              >
                {analysis
                  ? analysis.urgentAlert
                  : 'Speak naturally with Hands-Free AI Voice or tap Scan Path to hear your left, ahead, and right instructions here.'}
              </p>

              {analysis?.directionalTurnCue && (
                <p className="text-xs font-medium opacity-90 leading-relaxed">
                  {analysis.directionalTurnCue}
                </p>
              )}
            </div>

            <button
              type="button"
              data-instant-action="true"
              onClick={onReplayAlert}
              aria-label="Repeat spoken walking instruction"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-stone-300 bg-white text-stone-900 hover:bg-stone-100 dark:border-white/15 dark:bg-stone-900 dark:text-amber-400 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Left / Ahead / Right Corridor Clearance Strip (Cleanly positioned in Side Panel) */}
          <div
            aria-label="Left, straight ahead, and right obstacle clearance"
            className="grid grid-cols-3 gap-1.5 pt-1 text-center text-[11px] font-bold"
          >
            <div
              className={`rounded-lg border px-2 py-1.5 ${
                leftObstacles.length > 0
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-950 dark:text-amber-200'
                  : 'border-stone-300/80 bg-white/75 text-stone-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300'
              }`}
            >
              <span className="inline-flex max-w-full items-center justify-center gap-1">
                <ArrowDownLeft className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {leftObstacles.length > 0 ? leftObstacles[0].name : 'Left Clear'}
                </span>
              </span>
            </div>

            <div
              className={`rounded-lg border px-2 py-1.5 ${
                centerObstacles.length > 0
                  ? 'border-red-500/65 bg-red-500/15 text-red-950 dark:text-red-200'
                  : 'border-stone-300/80 bg-white/75 text-stone-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300'
              }`}
            >
              <span className="block truncate">
                {centerObstacles.length > 0 ? centerObstacles[0].name : 'Ahead Clear'}
              </span>
            </div>

            <div
              className={`rounded-lg border px-2 py-1.5 ${
                rightObstacles.length > 0
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-950 dark:text-amber-200'
                  : 'border-stone-300/80 bg-white/75 text-stone-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300'
              }`}
            >
              <span className="inline-flex max-w-full items-center justify-center gap-1">
                <span className="truncate">
                  {rightObstacles.length > 0 ? rightObstacles[0].name : 'Right Clear'}
                </span>
                <ArrowDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>

        {/* Live AI Voice Companion Strip & Quick Spoken Button Guide */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 items-center gap-2 text-stone-700 dark:text-stone-300">
            {isVoiceOrchestrating ? (
              <Sparkles className="h-4 w-4 shrink-0 animate-spin text-amber-500 dark:text-amber-400" aria-hidden="true" />
            ) : (
              <AudioLines
                className={`h-4 w-4 shrink-0 ${
                  handsFreeVoice || isListening
                    ? 'text-emerald-600 dark:text-emerald-400 animate-pulse'
                    : 'text-amber-500 dark:text-amber-400'
                }`}
                aria-hidden="true"
              />
            )}
            <span className="truncate font-semibold">
              {isVoiceOrchestrating
                ? 'AI executing spoken request...'
                : isAssistantSpeaking
                  ? 'ClearWay Voice speaking...'
                  : handsFreeVoice
                    ? 'Hands-Free AI Voice listening'
                    : isListening
                      ? 'Listening for voice command...'
                      : lastAiActionLabel
                        ? `Last AI action: ${lastAiActionLabel}`
                        : 'AI controls every button by voice'}
            </span>
          </div>

          <button
            type="button"
            data-instant-action="true"
            onClick={onExplainAllButtons}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 text-[11px] font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:bg-white/[0.04] dark:text-stone-200 dark:hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <HelpCircle className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <span>Speak Button Guide</span>
          </button>
        </div>
      </section>

      {/* Segmented Control Tabs */}
      <div
        role="tablist"
        aria-label="Guidance panels"
        className="grid grid-cols-4 gap-1 border-b border-stone-200 p-2 dark:border-white/10"
      >
        {tabs.map((tab) => {
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectSection(tab.id)}
              className={`min-h-[44px] rounded-xl px-2 py-2 text-xs font-bold transition-colors whitespace-nowrap truncate cursor-pointer ${
                active
                  ? 'bg-amber-400 text-stone-950'
                  : 'text-stone-600 hover:bg-stone-100 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Panel Body */}
      <div className="flex-1 divide-y divide-stone-200 dark:divide-white/10">
        {activeSection === 'guidance' && (
          <>
            {/* Multilingual Voice Selector + Destination + Ask Jarvis */}
            <div className="p-5 space-y-4">
              {/* Quick Multilingual Jarvis Language Bar */}
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="quick-language-select"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-700 dark:text-stone-300 shrink-0"
                >
                  <Globe className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                  <span>Voice Language</span>
                </label>
                <select
                  id="quick-language-select"
                  value={audioSettings.languageCode}
                  onChange={(e) => onSelectLanguage(e.target.value)}
                  className="min-h-[40px] max-w-[220px] flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3 text-xs font-semibold text-stone-950 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50 cursor-pointer"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nativeLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="destination-input"
                  className="block text-xs font-semibold text-stone-600 dark:text-stone-400"
                >
                  Active Destination (Indoor Room or Outdoor Place)
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <Navigation className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                  <input
                    id="destination-input"
                    type="text"
                    value={destination}
                    onChange={(e) => onChangeDestination(e.target.value)}
                    placeholder="e.g., Kitchen, Main Gate, Boots Pharmacy"
                    className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm font-medium text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50 dark:placeholder:text-stone-500"
                  />
                </div>
              </div>

              {/* Quick One-Tap "Where Am I?" Memory Recall right in Guidance */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRecallWhereAmI}
                  disabled={isRecallingLocation}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-400/10 px-3 text-xs font-bold text-amber-950 hover:bg-amber-400/20 dark:text-amber-300 cursor-pointer"
                >
                  <Radar className={`h-4 w-4 ${isRecallingLocation ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{isRecallingLocation ? 'Locating You...' : 'Where Am I Standing?'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeRoutesSubView('memory');
                    onSelectSection('routes');
                  }}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-stone-300 px-3 text-xs font-bold text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer"
                >
                  Memory ({memories.length})
                </button>
              </div>

              <form onSubmit={handleAskSubmit} className="space-y-2.5">
                <label
                  htmlFor="ask-camera-input"
                  className="block text-xs font-semibold text-stone-600 dark:text-stone-400"
                >
                  Ask Jarvis Camera Eyes (Any Language)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="ask-camera-input"
                    type="text"
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    placeholder="Ask in English, Hindi, or any language..."
                    className="min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50 dark:placeholder:text-stone-500"
                  />
                  <button
                    type="submit"
                    disabled={isAsking || !questionInput.trim()}
                    aria-label="Send question to Jarvis camera eyes"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-stone-900 px-3.5 text-white hover:bg-stone-800 disabled:opacity-50 dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300 cursor-pointer"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {QUICK_VOICE_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isAsking}
                      onClick={() =>
                        q === 'Where am I standing right now?'
                          ? onRecallWhereAmI()
                          : onAskCamera(q)
                      }
                      className="min-h-[36px] rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:border-amber-500 hover:text-stone-950 dark:border-white/15 dark:text-stone-300 dark:hover:border-amber-400 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </form>
            </div>

            {/* Clear Turn-by-Turn & Recognized Place Readout */}
            {analysis && (analysis.directionalTurnCue || analysis.matchedMemoryName) && (
              <div className="p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-stone-600 dark:text-stone-400">
                  <span className="font-sans font-bold text-stone-950 dark:text-amber-300">
                    Clear Turn Direction
                  </span>
                  <span>
                    {analysis.environmentType ? `${analysis.environmentType} view` : 'Live view'}
                    {analysis.matchedMemoryName ? ` · Matched: ${analysis.matchedMemoryName}` : ''}
                  </span>
                </div>
                {analysis.directionalTurnCue && (
                  <p className="font-display text-sm font-bold leading-snug text-stone-950 dark:text-stone-50">
                    {analysis.directionalTurnCue}
                  </p>
                )}
              </div>
            )}

            {/* Lens Visual Inspection & Sign Reader Result */}
            {lensResult && (
              <div className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Focus className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                    <h2 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                      Lens Readout: {lensResult.headline}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSpeakText(
                        `${lensResult.spokenGuide} ${lensResult.safetyInstruction}`,
                        false
                      )
                    }
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-bold text-amber-700 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-400/10 cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Speak</span>
                  </button>
                </div>

                <p className="text-sm leading-relaxed text-stone-800 dark:text-stone-200">
                  {lensResult.spokenGuide}
                </p>

                {lensResult.detectedText.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-stone-600 dark:text-stone-400">
                      Readable Signs &amp; Text Detected
                    </p>
                    <p className="font-mono text-xs text-stone-900 dark:text-amber-200">
                      {lensResult.detectedText.join(' · ')}
                    </p>
                  </div>
                )}

                {lensResult.identifiedEntities.length > 0 && (
                  <ul className="divide-y divide-stone-200 dark:divide-white/10">
                    {lensResult.identifiedEntities.slice(0, 5).map((ent, idx) => (
                      <li key={idx} className="py-2 text-xs">
                        <span className="font-bold text-stone-950 dark:text-stone-100">
                          {ent.label}
                        </span>
                        <span className="text-stone-500 dark:text-stone-400">
                          {' '}
                          · {ent.category} · {ent.clockPosition}
                        </span>
                        <p className="mt-0.5 text-stone-700 dark:text-stone-300">
                          {ent.detail}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Active Route Step Banner with Real Street View Photo & Auto-Save on Completion */}
            {activeRoute && currentStep && (
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                    Route Step {activeStepIndex + 1} of {activeRoute.steps.length}
                  </h2>
                  <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-stone-400">
                    {currentStep.distanceMeters}m · {currentStep.targetBearing}°
                  </span>
                </div>

                {typeof currentStep.lat === 'number' && typeof currentStep.lng === 'number' ? (
                  <StepStreetViewCard
                    step={currentStep}
                    stepNumber={activeStepIndex + 1}
                    totalSteps={activeRoute.steps.length}
                    googleMapsEnabled={googleMapsEnabled}
                    offlineMode={offlineMode}
                    compact={true}
                    onSpeakText={onSpeakText}
                  />
                ) : (
                  <>
                    <p className="text-sm leading-relaxed text-stone-800 dark:text-stone-200">
                      {currentStep.instruction}
                    </p>
                    <p className="text-xs text-stone-600 dark:text-stone-400">
                      Landmark cue: {currentStep.landmarkCue}
                    </p>
                  </>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onStepRoute(-1)}
                    disabled={activeStepIndex === 0}
                    className="inline-flex min-h-[42px] items-center gap-1 rounded-lg border border-stone-300 px-3 text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-40 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    onClick={onRepeatRouteStep}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-300 px-3 text-xs font-semibold text-stone-900 hover:bg-stone-100 dark:border-white/15 dark:text-stone-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                    <span>Speak Step</span>
                  </button>
                  {isOnFinalStep ? (
                    <button
                      type="button"
                      onClick={onCompleteRouteAndAutoSave}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-500 whitespace-nowrap cursor-pointer"
                    >
                      <Flag className="h-4 w-4" aria-hidden="true" />
                      <span>Finish &amp; Auto-Save</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStepRoute(1)}
                      className="inline-flex min-h-[42px] items-center gap-1 rounded-lg bg-stone-900 px-3 text-xs font-semibold text-white hover:bg-stone-800 dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Detected Route Obstacles */}
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
                  Route Obstacles
                </h2>
                <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-stone-400">
                  {analysis
                    ? `${analysis.obstacles.length} detected · ${analysis.modelUsed ?? 'local'}`
                    : 'Awaiting scan'}
                </span>
              </div>

              {!analysis ? (
                <p className="text-sm text-stone-600 dark:text-stone-400">
                  Start Guidance, tap Scan Path, or run Lens Inspect to recognize every object ahead and hear clear left/right turn guidance in your language.
                </p>
              ) : analysis.obstacles.length === 0 ? (
                <div className="flex items-start gap-2.5 text-sm text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>No close obstacles detected along the immediate walking corridor.</p>
                </div>
              ) : (
                <ul className="divide-y divide-stone-200 dark:divide-white/10" aria-label="Detected obstacles on route">
                  {analysis.obstacles.map((obs) => (
                    <li key={obs.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            {obs.severity === 'high' ? (
                              <OctagonAlert className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400" aria-hidden="true" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                            )}
                            <span className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                              {obs.name}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-stone-600 dark:text-stone-400">
                            <span>{obs.clockPosition}</span>
                            <span aria-hidden="true">·</span>
                            <span>{obs.distanceSteps} steps ({obs.distanceMeters.toFixed(1)}m)</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{obs.heightLevel} level</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize font-sans font-semibold text-stone-800 dark:text-stone-200">
                              {obs.severity} risk
                            </span>
                          </div>
                          <p className="text-sm text-stone-700 dark:text-stone-300">
                            {obs.avoidanceTip}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onSpeakText(
                              `${obs.name} at ${obs.clockPosition}, ${obs.distanceSteps} steps away. ${obs.avoidanceTip}`,
                              true
                            )
                          }
                          aria-label={`Read details for ${obs.name}`}
                          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-100 dark:border-white/10 dark:text-stone-300 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Volume2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Full Scene & Safest Path Explanation */}
            {analysis && (
              <div className="p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
                    Safest Path &amp; Surroundings
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      onSpeakText(
                        `${analysis.directionalTurnCue ?? ''} ${analysis.safestPathInstruction} ${analysis.sceneSummary} ${analysis.destinationProgress}`,
                        false
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-400/10 cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                    <span>Jarvis Summary</span>
                  </button>
                </div>
                <p className="text-sm leading-relaxed text-stone-800 dark:text-stone-200">
                  {analysis.safestPathInstruction}
                </p>
                <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                  {analysis.sceneSummary}
                </p>
                <p className="text-xs font-medium text-stone-600 dark:text-stone-300">
                  Destination progress: {analysis.destinationProgress}
                </p>
              </div>
            )}

            {/* Recent Voice Guidance Log */}
            <div className="p-5 space-y-3">
              <h2 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                Recent Voice Feed
              </h2>
              {logs.length === 0 ? (
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Spoken guidance alerts, recalled locations, and Lens answers will appear here for quick replay.
                </p>
              ) : (
                <ul className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                  {logs.slice(0, 6).map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400">
                          {new Date(entry.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}{' '}
                          · {entry.type}
                        </span>
                        <p className="text-sm text-stone-800 dark:text-stone-200 leading-snug">
                          {entry.text}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSpeakText(entry.text, true)}
                        aria-label="Replay spoken message"
                        className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        {activeSection === 'objects' && (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
                  Real-Time Object Recognition
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  Every object identified on your left, straight ahead, and on your right.
                </p>
              </div>
              <button
                type="button"
                onClick={onReadAllObjects}
                disabled={!analysis || analysis.visibleObjects.length === 0}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-stone-950 hover:bg-amber-300 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                <span>Read All Objects</span>
              </button>
            </div>

            <div
              role="group"
              aria-label="Filter objects by direction"
              className="grid grid-cols-4 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-white/[0.05]"
            >
              {(['all', 'left', 'center', 'right'] as const).map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoneFilter(z)}
                  aria-pressed={zoneFilter === z}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    zoneFilter === z
                      ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                      : 'text-stone-600 hover:text-stone-950 dark:text-stone-300 dark:hover:text-white'
                  }`}
                >
                  {z === 'all' ? 'All Sides' : z}
                </button>
              ))}
            </div>

            {filteredObjects.length === 0 ? (
              <p className="py-6 text-sm text-stone-600 dark:text-stone-400">
                {analysis
                  ? 'No objects recorded on this side.'
                  : 'Run Scan Path to recognize every object in front of your camera.'}
              </p>
            ) : (
              <ul className="divide-y divide-stone-200 dark:divide-white/10">
                {filteredObjects.map((obj, idx) => (
                  <li key={`${obj.name}-${idx}`} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                          {obj.name}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-stone-600 dark:text-stone-400">
                          <span className="capitalize font-sans font-semibold text-amber-700 dark:text-amber-300">
                            {obj.zone}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{obj.clockPosition}</span>
                          <span aria-hidden="true">·</span>
                          <span>{obj.distanceText}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{obj.heightLevel} level</span>
                        </div>
                        <p className="text-sm text-stone-700 dark:text-stone-300">
                          {obj.spatialNote}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onSpeakText(
                            `${obj.name}, ${obj.zone}, ${obj.clockPosition}, ${obj.distanceText}. ${obj.spatialNote}`,
                            true
                          )
                        }
                        aria-label={`Speak details about ${obj.name}`}
                        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-100 dark:border-white/10 dark:text-stone-300 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeSection === 'routes' && (
          <>
            {/* Clean 2-Way Sub-Switch: Close-Up Map & Routes vs Location Memory */}
            <div className="p-3">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-white/[0.05]">
                <button
                  type="button"
                  onClick={() => onChangeRoutesSubView('maps')}
                  aria-pressed={routesSubView === 'maps'}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    routesSubView === 'maps'
                      ? 'bg-amber-400 text-stone-950'
                      : 'text-stone-700 dark:text-stone-300'
                  }`}
                >
                  Close-Up Map &amp; Routes
                </button>
                <button
                  type="button"
                  onClick={() => onChangeRoutesSubView('memory')}
                  aria-pressed={routesSubView === 'memory'}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    routesSubView === 'memory'
                      ? 'bg-amber-400 text-stone-950'
                      : 'text-stone-700 dark:text-stone-300'
                  }`}
                >
                  Location Memory ({memories.length})
                </button>
              </div>
            </div>

            {routesSubView === 'memory' ? (
              <LocationMemoryPanel
                memories={memories}
                activeMemoryId={activeMemoryId}
                autoRecordMemory={audioSettings.autoRecordMemory}
                isRecallingLocation={isRecallingLocation}
                lastRecallSummary={lastRecallSummary}
                onToggleAutoRecord={() =>
                  onUpdateAudioSettings({
                    autoRecordMemory: !audioSettings.autoRecordMemory,
                  })
                }
                onRecordCurrentPlace={onRecordCurrentPlace}
                onRecallWhereAmI={onRecallWhereAmI}
                onOpenAndGuideMemory={onOpenAndGuideMemory}
                onDeleteMemory={onDeleteMemory}
              />
            ) : (
              <>
                <OfflineMapRegionPanel
                  offlineMode={offlineMode}
                  languageCode={audioSettings.languageCode}
                  gpsLatitude={gpsLatitude}
                  gpsLongitude={gpsLongitude}
                  liveStreetAddress={liveStreetAddress}
                  compassHeading={compassHeading}
                  activeRoute={activeRoute}
                  downloadedRegions={downloadedRegions}
                  isDownloadingRegion={isDownloadingRegion}
                  downloadProgress={downloadProgress}
                  mapsGroundingResult={mapsGroundingResult}
                  isSearchingMaps={isSearchingMaps}
                  onDownloadRegion={onDownloadRegion}
                  onDeleteRegion={onDeleteRegion}
                  onSelectRegionForOfflineUse={onSelectRegionForOfflineUse}
                  onSaveMapRoute={onSaveMapRoute}
                  onSearchMapsGrounding={onSearchMapsGrounding}
                  onSpeakText={onSpeakText}
                  onRequestCurrentGps={onRequestCurrentGps}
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

                {/* Saved & Auto-Completed Offline Routes */}
                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
                        Saved &amp; Completed Routes
                      </h2>
                      <p className="text-xs text-stone-600 dark:text-stone-400">
                        Finished routes are automatically saved offline for instant future replay.
                      </p>
                    </div>
                    {offlineMode && (
                      <WifiOff className="h-5 w-5 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                    )}
                  </div>

                  <ul className="divide-y divide-stone-200 dark:divide-white/10">
                    {savedRoutes.map((route) => {
                      const selected = route.id === activeRouteId;
                      return (
                        <li key={route.id} className="py-3 first:pt-0 last:pb-0">
                          <button
                            type="button"
                            onClick={() => onSelectRoute(route)}
                            aria-pressed={selected}
                            className={`flex w-full items-center justify-between gap-3 rounded-xl p-3 text-left transition-colors cursor-pointer ${
                              selected
                                ? 'bg-amber-400/15 text-stone-950 dark:text-amber-200'
                                : 'hover:bg-stone-100 dark:hover:bg-white/[0.05]'
                            }`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="font-display text-sm font-bold text-stone-950 dark:text-stone-50 truncate">
                                {route.name}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-stone-600 dark:text-stone-400">
                                <span>{route.totalDistanceText}</span>
                                <span aria-hidden="true">·</span>
                                <span>{route.steps.length} steps</span>
                                {route.completedCount && route.completedCount > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                                      Completed {route.completedCount}x
                                    </span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span>Saved Offline</span>
                              </div>
                            </div>
                            <span className="text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0">
                              {selected ? 'Active' : 'Start'}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <form onSubmit={handleSaveRouteSubmit} className="p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <BookmarkPlus className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                    <h3 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                      Save New Offline Route
                    </h3>
                  </div>
                  <input
                    type="text"
                    value={newRouteName}
                    onChange={(e) => setNewRouteName(e.target.value)}
                    placeholder="Route title (e.g., Home to Neighborhood Clinic)"
                    aria-label="Offline route title"
                    className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
                  />
                  <input
                    type="text"
                    value={newRouteNotes}
                    onChange={(e) => setNewRouteNotes(e.target.value)}
                    placeholder="Key landmark cue (e.g., Crosswalk after tactile curb)"
                    aria-label="Key landmark cue"
                    className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] w-full rounded-xl bg-stone-900 px-4 text-sm font-bold text-white hover:bg-stone-800 dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300 cursor-pointer"
                  >
                    Save Route Offline
                  </button>
                </form>
              </>
            )}
          </>
        )}

        {activeSection === 'audio' && (
          <>
            {/* Language & Free Cloud / Local Models Selector */}
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
                    Jarvis Language &amp; Free/Local Models
                  </h2>
                </div>
                <PWAInstallButton onAnnounce={(msg) => onSpeakText(msg, true)} />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-language-select"
                  className="block text-xs font-semibold text-stone-600 dark:text-stone-400"
                >
                  Spoken &amp; Listening Language (19+ Languages)
                </label>
                <select
                  id="settings-language-select"
                  value={audioSettings.languageCode}
                  onChange={(e) => onSelectLanguage(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm font-semibold text-stone-950 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50 cursor-pointer"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nativeLabel}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  You can also switch by voice anytime — say &quot;Hindi mein bolo&quot;, &quot;Speak in Tamil&quot;, or &quot;Switch to English&quot;.
                </p>
              </div>

              {/* 62-Model Multi-Provider Hub + Browser-Cached Local LLMs (Small/Medium/Large) + Offline Vision */}
              <ModelHubPanel
                audioSettings={audioSettings}
                onUpdateAudioSettings={onUpdateAudioSettings}
                modelStatus={modelStatus}
                webCachedModels={webCachedModels}
                cachingModelId={cachingModelId}
                cachingProgressText={cachingProgressText}
                onCacheWebModel={onCacheWebModel}
                onClearWebModelCache={onClearWebModelCache}
                onRefreshModelStatus={onRefreshModelStatus}
                cachedLocalLlms={cachedLocalLlms}
                activeLocalLlmId={activeLocalLlmId}
                downloadingLlmId={downloadingLlmId}
                llmDownloadProgress={llmDownloadProgress}
                onDownloadLocalLlm={onDownloadLocalLlm}
                onClearLocalLlmCache={onClearLocalLlmCache}
              />
            </div>

            {/* Complete AI Voice & Accessibility Settings */}
            <div className="p-5 space-y-5">
              <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
                Complete AI Voice &amp; Safety Settings
              </h2>

              <div className="space-y-2">
                <span className="block text-xs font-semibold text-stone-600 dark:text-stone-400">
                  Voice Synthesis Engine
                </span>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1 dark:bg-white/[0.05]">
                  <button
                    type="button"
                    onClick={() => onUpdateAudioSettings({ voiceEngine: 'gemini' })}
                    aria-pressed={audioSettings.voiceEngine === 'gemini'}
                    className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition-colors cursor-pointer ${
                      audioSettings.voiceEngine === 'gemini'
                        ? 'bg-amber-400 text-stone-950'
                        : 'text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    Complete AI Voice (Free)
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateAudioSettings({ voiceEngine: 'device' })}
                    aria-pressed={audioSettings.voiceEngine === 'device'}
                    className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition-colors cursor-pointer ${
                      audioSettings.voiceEngine === 'device'
                        ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                        : 'text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    Local Device Speech
                  </button>
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Uses Gemini 3.8 Flash Lite TTS online in all languages, with instant local fallback offline or for urgent hazard warnings.
                </p>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold text-stone-600 dark:text-stone-400">
                  Automatic Camera Scan Pace
                </span>
                <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-stone-100 p-1 dark:bg-white/[0.05]">
                  {[
                    { value: 1, label: 'Live 1s' },
                    { value: 3, label: 'Rapid 3s' },
                    { value: 5, label: 'Balanced 5s' },
                    { value: 0, label: 'Manual' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateAudioSettings({ autoScanIntervalSec: opt.value })}
                      aria-pressed={audioSettings.autoScanIntervalSec === opt.value}
                      className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        audioSettings.autoScanIntervalSec === opt.value
                          ? 'bg-amber-400 text-stone-950'
                          : 'text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <label htmlFor="speech-rate-range" className="text-stone-600 dark:text-stone-400">
                    Voice Speaking Speed
                  </label>
                  <span className="font-mono tabular-nums text-stone-950 dark:text-stone-100">
                    {audioSettings.speechRate.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="speech-rate-range"
                  type="range"
                  min={0.85}
                  max={1.65}
                  step={0.05}
                  value={audioSettings.speechRate}
                  onChange={(e) =>
                    onUpdateAudioSettings({ speechRate: parseFloat(e.target.value) })
                  }
                  className="h-2 w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <label
                  htmlFor="trusted-helper-phone"
                  className="block text-xs font-semibold text-stone-600 dark:text-stone-400"
                >
                  Trusted Helper / Caregiver Phone (for Ask for Help)
                </label>
                <input
                  id="trusted-helper-phone"
                  type="tel"
                  value={audioSettings.trustedHelperPhone}
                  onChange={(e) =>
                    onUpdateAudioSettings({ trustedHelperPhone: e.target.value })
                  }
                  placeholder="Optional phone number for one-tap call"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
                />
              </div>

              {/* Accessibility Switches */}
              <div className="divide-y divide-stone-200 dark:divide-white/10">
                {[
                  {
                    label: 'Directional Stereo Earcons',
                    desc: 'Left/center/right panned audio pings before obstacle speech',
                    checked: audioSettings.spatialEarcons,
                    onToggle: () =>
                      onUpdateAudioSettings({ spatialEarcons: !audioSettings.spatialEarcons }),
                  },
                  {
                    label: 'Tactile Haptic Vibrations',
                    desc: 'Distinct vibration pulses for hazards and recalibration',
                    checked: audioSettings.hapticFeedback,
                    onToggle: () =>
                      onUpdateAudioSettings({ hapticFeedback: !audioSettings.hapticFeedback }),
                  },
                  {
                    label: 'Read Full Object List Automatically',
                    desc: 'Announce surrounding objects after each manual scan',
                    checked: audioSettings.announceAllObjectsOnScan,
                    onToggle: () =>
                      onUpdateAudioSettings({
                        announceAllObjectsOnScan: !audioSettings.announceAllObjectsOnScan,
                      }),
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-semibold text-stone-950 dark:text-stone-100">
                        {item.label}
                      </p>
                      <p className="text-xs text-stone-600 dark:text-stone-400">{item.desc}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.checked}
                      aria-label={item.label}
                      onClick={item.onToggle}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        item.checked ? 'bg-amber-400' : 'bg-stone-300 dark:bg-stone-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-stone-950 transition-transform ${
                          item.checked ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                ))}

                {/* High-Contrast Theme Switch */}
                <div className="flex items-center justify-between gap-4 pt-3">
                  <div>
                    <p className="text-sm font-semibold text-stone-950 dark:text-stone-100">
                      High-Contrast Visual Theme
                    </p>
                    <p className="text-xs text-stone-600 dark:text-stone-400">
                      Switch between low-glare Obsidian Dark and Daylight Contrast
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-300 px-3 text-xs font-bold text-stone-900 hover:bg-stone-100 dark:border-white/15 dark:text-stone-100 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer"
                  >
                    {isDarkTheme ? (
                      <>
                        <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                        <span>Daylight</span>
                      </>
                    ) : (
                      <>
                        <Moon className="h-4 w-4 text-stone-700" aria-hidden="true" />
                        <span>Obsidian</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Screen Reader & Keyboard Shortcuts Reference */}
            <div className="p-5 space-y-2.5">
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                  Keyboard &amp; Screen Reader Shortcuts
                </h3>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                {[
                  ['V', 'Voice Command Mic'],
                  ['S', 'Scan Path & Objects'],
                  ['L', 'Lens Inspect Signs'],
                  ['M', 'Where Am I? (Recall)'],
                  ['R', 'Recalibrate Precision'],
                  ['O', 'Toggle Offline Mode'],
                  ['H', 'Ask for Help'],
                  ['G', 'Start / Pause Guidance'],
                ].map(([key, action]) => (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <dt className="text-stone-600 dark:text-stone-400">{action}</dt>
                    <dd className="font-mono font-semibold text-stone-950 dark:text-amber-400">
                      {key}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
