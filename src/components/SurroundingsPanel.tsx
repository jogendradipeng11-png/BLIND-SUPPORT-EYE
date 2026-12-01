import React, { useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Navigation,
  OctagonAlert,
  Send,
  Sun,
  Moon,
  Volume2,
  WifiOff,
} from 'lucide-react';
import type {
  AudioSettings,
  GuidanceLogEntry,
  SavedRoute,
  SpatialZone,
  VisionAnalysisResult,
} from '../types/navigation';
import type { WorkspaceSection } from './Header';

interface SurroundingsPanelProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  destination: string;
  onChangeDestination: (dest: string) => void;
  onAskCamera: (question: string) => void;
  isAsking: boolean;
  offlineMode: boolean;
  analysis: VisionAnalysisResult | null;
  logs: GuidanceLogEntry[];
  savedRoutes: SavedRoute[];
  activeRouteId: string | null;
  activeStepIndex: number;
  onSelectRoute: (route: SavedRoute) => void;
  onStepRoute: (delta: number) => void;
  onRepeatRouteStep: () => void;
  onSaveCustomRoute: (name: string, destination: string, notes: string) => void;
  onSpeakText: (text: string, urgent?: boolean) => void;
  onReadAllObjects: () => void;
  audioSettings: AudioSettings;
  onUpdateAudioSettings: (patch: Partial<AudioSettings>) => void;
  isDarkTheme: boolean;
  onToggleTheme: () => void;
}

const QUICK_VOICE_QUESTIONS = [
  'What is directly ahead?',
  'Guide me on the safest path',
  'Read any visible signs',
  'Describe every object around me',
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
  logs,
  savedRoutes,
  activeRouteId,
  activeStepIndex,
  onSelectRoute,
  onStepRoute,
  onRepeatRouteStep,
  onSaveCustomRoute,
  onSpeakText,
  onReadAllObjects,
  audioSettings,
  onUpdateAudioSettings,
  isDarkTheme,
  onToggleTheme,
}: SurroundingsPanelProps) {
  const [questionInput, setQuestionInput] = useState('');
  const [zoneFilter, setZoneFilter] = useState<'all' | SpatialZone>('all');
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteNotes, setNewRouteNotes] = useState('');

  const activeRoute = savedRoutes.find((r) => r.id === activeRouteId) ?? null;
  const currentStep = activeRoute ? activeRoute.steps[activeStepIndex] : null;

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
    { id: 'routes', label: 'Offline Routes' },
    { id: 'audio', label: 'Voice & Audio' },
  ];

  return (
    <aside
      aria-label="Spatial Guidance and Surroundings Details"
      className="flex flex-col rounded-2xl border border-stone-200 bg-white dark:border-white/10 dark:bg-[#11151B]"
    >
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
            {/* Destination & Ask Camera Eyes */}
            <div className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="destination-input"
                  className="block text-xs font-semibold text-stone-600 dark:text-stone-400"
                >
                  Active Destination
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <Navigation className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                  <input
                    id="destination-input"
                    type="text"
                    value={destination}
                    onChange={(e) => onChangeDestination(e.target.value)}
                    placeholder="Speak or type destination (e.g., Boots Pharmacy)"
                    className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm font-medium text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50 dark:placeholder:text-stone-500"
                  />
                </div>
              </div>

              <form onSubmit={handleAskSubmit} className="space-y-2.5">
                <label
                  htmlFor="ask-camera-input"
                  className="block text-xs font-semibold text-stone-600 dark:text-stone-400"
                >
                  Ask Camera Eyes
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="ask-camera-input"
                    type="text"
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    placeholder="Ask anything about what is in front of you..."
                    className="min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50 dark:placeholder:text-stone-500"
                  />
                  <button
                    type="submit"
                    disabled={isAsking || !questionInput.trim()}
                    aria-label="Send question to camera eyes"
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
                      onClick={() => onAskCamera(q)}
                      className="min-h-[36px] rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:border-amber-500 hover:text-stone-950 dark:border-white/15 dark:text-stone-300 dark:hover:border-amber-400 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </form>
            </div>

            {/* Active Offline Route Step Banner (if a cached route is active) */}
            {activeRoute && currentStep && (
              <div className="p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                    Active Route Step {activeStepIndex + 1} of {activeRoute.steps.length}
                  </h2>
                  <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-stone-400">
                    {currentStep.distanceMeters}m · {currentStep.targetBearing}°
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-stone-800 dark:text-stone-200">
                  {currentStep.instruction}
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  Landmark cue: {currentStep.landmarkCue}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onStepRoute(-1)}
                    disabled={activeStepIndex === 0}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-stone-300 px-3 text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-40 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    onClick={onRepeatRouteStep}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-300 px-3 text-xs font-semibold text-stone-900 hover:bg-stone-100 dark:border-white/15 dark:text-stone-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                    <span>Speak Step</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStepRoute(1)}
                    disabled={activeStepIndex >= activeRoute.steps.length - 1}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-stone-900 px-3 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-40 dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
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
                  {analysis ? `${analysis.obstacles.length} detected` : 'Awaiting scan'}
                </span>
              </div>

              {!analysis ? (
                <p className="text-sm text-stone-600 dark:text-stone-400">
                  Start Guidance or tap Scan Scene to identify every curb, bollard, sign, pedestrian, or overhead hazard on your path.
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
                              `${obs.name} at ${obs.clockPosition}, ${obs.distanceSteps} steps away, ${obs.heightLevel} level. ${obs.avoidanceTip}`,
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
                        `${analysis.safestPathInstruction} ${analysis.sceneSummary} ${analysis.destinationProgress}`
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-400/10 cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                    <span>Read Full Summary</span>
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
                  Spoken guidance alerts and answers will appear here for quick replay.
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
                  Immediate Surroundings Inventory
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  Every visible object mapped by clock position and height level.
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

            {/* Spatial Zone Filter */}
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
                  {z === 'all' ? 'All Zones' : z}
                </button>
              ))}
            </div>

            {filteredObjects.length === 0 ? (
              <p className="py-6 text-sm text-stone-600 dark:text-stone-400">
                {analysis
                  ? 'No objects recorded in this directional zone.'
                  : 'Run a camera scan to build a full spatial inventory of every visible object around you.'}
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
                            `${obj.name} at ${obj.clockPosition}, ${obj.distanceText}, ${obj.heightLevel} level. ${obj.spatialNote}`,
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
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
                    Offline Cached Routes
                  </h2>
                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    Stored on this device for uninterrupted spoken turn-by-turn guidance without signal.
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
                    <li key={route.id} className="py-3.5 first:pt-0 last:pb-0">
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
                            <span>{route.estimatedMinutes} min walk</span>
                            <span aria-hidden="true">·</span>
                            <span>{route.steps.length} spoken steps</span>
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

            {/* Save Current Destination for Offline Travel */}
            <form onSubmit={handleSaveRouteSubmit} className="p-5 space-y-3">
              <div className="flex items-center gap-2">
                <BookmarkPlus className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
                  Save Route for Offline Travel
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
                Cache Route Offline
              </button>
            </form>
          </>
        )}

        {activeSection === 'audio' && (
          <>
            <div className="p-5 space-y-5">
              <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
                Voice Feedback &amp; Accessibility
              </h2>

              {/* Auto-Scan Cadence */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-stone-600 dark:text-stone-400">
                  Automatic Camera Scan Pace
                </span>
                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-stone-100 p-1 dark:bg-white/[0.05]">
                  {[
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

              {/* Speech Rate Slider */}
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

              {/* Voice Engine */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-stone-600 dark:text-stone-400">
                  Voice Synthesis Engine
                </span>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1 dark:bg-white/[0.05]">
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
                    Instant On-Device
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateAudioSettings({ voiceEngine: 'gemini' })}
                    aria-pressed={audioSettings.voiceEngine === 'gemini'}
                    className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition-colors cursor-pointer ${
                      audioSettings.voiceEngine === 'gemini'
                        ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                        : 'text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    Natural AI Voice
                  </button>
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Urgent hazard warnings always use zero-latency on-device speech and work offline.
                </p>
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
                        item.checked
                          ? 'bg-amber-400'
                          : 'bg-stone-300 dark:bg-stone-700'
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
                  ['S', 'Scan Surroundings'],
                  ['R', 'Recalibrate Precision'],
                  ['O', 'Toggle Offline Mode'],
                  ['G', 'Start / Pause Guidance'],
                  ['A', 'Read All Visible Objects'],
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
