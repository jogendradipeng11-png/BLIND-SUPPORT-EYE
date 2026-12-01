import React, { useState } from 'react';
import {
  BookmarkCheck,
  Building2,
  Compass,
  History,
  Home,
  MapPin,
  Radar,
  Trash2,
  TreePine,
  Volume2,
} from 'lucide-react';
import type { EnvironmentType, LocationMemoryRecord } from '../types/navigation';

interface LocationMemoryPanelProps {
  memories: LocationMemoryRecord[];
  activeMemoryId: string | null;
  autoRecordMemory: boolean;
  isRecallingLocation: boolean;
  lastRecallSummary: string | null;
  onToggleAutoRecord: () => void;
  onRecordCurrentPlace: (name: string, environment: EnvironmentType, notes: string) => void;
  onRecallWhereAmI: () => void;
  onOpenAndGuideMemory: (record: LocationMemoryRecord) => void;
  onDeleteMemory: (id: string) => void;
}

export function LocationMemoryPanel({
  memories,
  activeMemoryId,
  autoRecordMemory,
  isRecallingLocation,
  lastRecallSummary,
  onToggleAutoRecord,
  onRecordCurrentPlace,
  onRecallWhereAmI,
  onOpenAndGuideMemory,
  onDeleteMemory,
}: LocationMemoryPanelProps) {
  const [placeName, setPlaceName] = useState('');
  const [environment, setEnvironment] = useState<EnvironmentType>('indoor');
  const [notes, setNotes] = useState('');
  const [filterEnv, setFilterEnv] = useState<'all' | EnvironmentType>('all');

  const filtered = memories.filter((m) =>
    filterEnv === 'all' ? true : m.environment === filterEnv
  );

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = placeName.trim();
    if (!trimmed) return;
    onRecordCurrentPlace(trimmed, environment, notes.trim());
    setPlaceName('');
    setNotes('');
  };

  return (
    <div className="divide-y divide-stone-200 dark:divide-white/10">
      {/* Real-Time "Where Am I Standing?" Recall Action */}
      <div className="p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-stone-950 dark:text-stone-50">
              Indoor &amp; Outdoor Location Memory
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Records rooms at home and places outdoors so ClearWay recognizes where you are standing whenever you return.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRecallWhereAmI}
          disabled={isRecallingLocation}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-bold text-stone-950 hover:bg-amber-300 disabled:opacity-60 cursor-pointer"
        >
          <Radar
            className={`h-4 w-4 shrink-0 ${isRecallingLocation ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {isRecallingLocation
              ? 'Matching Camera to Saved Places...'
              : 'Where Am I Standing? (Recall Place)'}
          </span>
        </button>

        {lastRecallSummary && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-amber-400/40 bg-amber-50 p-3 text-sm leading-relaxed text-stone-900 dark:bg-amber-400/10 dark:text-amber-100"
          >
            {lastRecallSummary}
          </div>
        )}

        {/* Auto-Record History Toggle */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div>
            <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
              Automatic Spatial Recording
            </p>
            <p className="text-[11px] text-stone-600 dark:text-stone-400">
              Automatically logs every new indoor room or outdoor spot you scan
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoRecordMemory}
            aria-label="Toggle automatic location memory recording"
            onClick={onToggleAutoRecord}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              autoRecordMemory ? 'bg-amber-400' : 'bg-stone-300 dark:bg-stone-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-stone-950 transition-transform ${
                autoRecordMemory ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Record Current Place Form (Home Rooms or Outdoor Landmarks) */}
      <form onSubmit={handleSaveSubmit} className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <BookmarkCheck className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
          <h3 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
            Save Current Camera View to Memory
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1 dark:bg-white/[0.05]">
          <button
            type="button"
            onClick={() => setEnvironment('indoor')}
            aria-pressed={environment === 'indoor'}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              environment === 'indoor'
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                : 'text-stone-700 dark:text-stone-300'
            }`}
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Indoor (Home/Room)</span>
          </button>
          <button
            type="button"
            onClick={() => setEnvironment('outdoor')}
            aria-pressed={environment === 'outdoor'}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              environment === 'outdoor'
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                : 'text-stone-700 dark:text-stone-300'
            }`}
          >
            <TreePine className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Outdoor (Street/Gate)</span>
          </button>
        </div>

        <input
          type="text"
          value={placeName}
          onChange={(e) => setPlaceName(e.target.value)}
          placeholder={
            environment === 'indoor'
              ? 'Place name (e.g., My Kitchen, Bedroom Door, Living Room)'
              : 'Place name (e.g., Front Gate, Bus Stop, Pharmacy Corner)'
          }
          aria-label="Place name to record"
          className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
        />

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional turn cue (e.g., Turn left for hallway, chair on right)"
          aria-label="Navigation note for this saved spot"
          className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm text-stone-950 placeholder:text-stone-500 dark:border-white/15 dark:bg-[#090B0E] dark:text-stone-50"
        />

        <button
          type="submit"
          disabled={!placeName.trim()}
          className="min-h-[44px] w-full rounded-xl bg-stone-900 px-4 text-sm font-bold text-white hover:bg-stone-800 disabled:opacity-50 dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300 cursor-pointer"
        >
          Record This Place Now
        </button>
      </form>

      {/* Recorded Places & Visit History List */}
      <div className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-stone-950 dark:text-stone-50">
              Recorded Places ({memories.length})
            </h3>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-stone-100 p-0.5 dark:bg-white/[0.05]">
            {(['all', 'indoor', 'outdoor'] as const).map((env) => (
              <button
                key={env}
                type="button"
                onClick={() => setFilterEnv(env)}
                aria-pressed={filterEnv === env}
                className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold capitalize cursor-pointer ${
                  filterEnv === env
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                    : 'text-stone-600 dark:text-stone-300'
                }`}
              >
                {env}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-stone-600 dark:text-stone-400">
            No {filterEnv === 'all' ? '' : filterEnv} places recorded yet. Save your room or street corner above, or say &quot;Save this place as Kitchen&quot;.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 dark:divide-white/10">
            {filtered.map((rec) => {
              const isCurrent = rec.id === activeMemoryId;
              return (
                <li key={rec.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-start gap-3">
                    {/* Thumbnail or clean icon fallback */}
                    {rec.thumbnailDataUrl ? (
                      <img
                        src={rec.thumbnailDataUrl}
                        alt={`${rec.name} visual memory snapshot`}
                        referrerPolicy="no-referrer"
                        className="h-14 w-20 shrink-0 rounded-lg object-cover border border-stone-200 dark:border-white/10"
                      />
                    ) : (
                      <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg bg-stone-100 dark:bg-white/[0.05]">
                        {rec.environment === 'indoor' ? (
                          <Building2 className="h-5 w-5 text-amber-500" aria-hidden="true" />
                        ) : (
                          <MapPin className="h-5 w-5 text-amber-500" aria-hidden="true" />
                        )}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display text-sm font-bold text-stone-950 dark:text-stone-50 truncate">
                          {rec.name}
                          {isCurrent ? ' (Current Spot)' : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums text-stone-600 dark:text-stone-400">
                        <span className="capitalize font-sans font-semibold text-stone-800 dark:text-stone-200">
                          {rec.environment}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Visited {rec.visitCount}x</span>
                        {rec.headingDegrees !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{rec.headingDegrees}°</span>
                          </>
                        )}
                      </div>
                      <p className="text-xs leading-snug text-stone-700 dark:text-stone-300 line-clamp-2">
                        {rec.navigationNotes || rec.sceneSummary}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenAndGuideMemory(rec)}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-300 px-3 text-xs font-bold text-stone-900 hover:bg-stone-100 dark:border-white/15 dark:text-stone-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                      <span>Open Record &amp; Guide Me</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMemory(rec.id)}
                      aria-label={`Delete saved place ${rec.name}`}
                      className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-stone-500 hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
