import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  MODEL_CATALOG,
  PROVIDER_META,
  TOTAL_MODEL_COUNT,
  type ModelProvider,
} from '../lib/modelRegistry';
import type { WebCachedModelStatus } from '../lib/localWebCacheModels';
import type { AudioSettings, LocalVisionModelId, ModelRuntimeStatus } from '../types/navigation';

interface ModelHubPanelProps {
  audioSettings: AudioSettings;
  onUpdateAudioSettings: (patch: Partial<AudioSettings>) => void;
  modelStatus: ModelRuntimeStatus | null;
  webCachedModels: WebCachedModelStatus[];
  cachingModelId: string | null;
  cachingProgressText: string | null;
  onCacheWebModel: (modelId: 'local-coco-ssd-lite' | 'local-coco-ssd-mobilenet') => void;
  onClearWebModelCache: () => void;
  onRefreshModelStatus: () => void;
}

const PROVIDER_TABS: Array<{ id: 'all' | ModelProvider; label: string }> = [
  { id: 'all', label: `All (${TOTAL_MODEL_COUNT})` },
  { id: 'local', label: 'Web-Cache Local (6)' },
  { id: 'gemini', label: 'Gemini (3)' },
  { id: 'xai', label: 'xAI Grok (8)' },
  { id: 'groq', label: 'Groq (13)' },
  { id: 'nvidia', label: 'NVIDIA NIM (32)' },
];

export function ModelHubPanel({
  audioSettings,
  onUpdateAudioSettings,
  modelStatus,
  webCachedModels,
  cachingModelId,
  cachingProgressText,
  onCacheWebModel,
  onClearWebModelCache,
  onRefreshModelStatus,
}: ModelHubPanelProps) {
  const [providerFilter, setProviderFilter] = useState<'all' | ModelProvider>('all');
  const [visionOnly, setVisionOnly] = useState(false);

  const filteredModels = useMemo(() => {
    return MODEL_CATALOG.filter((m) => {
      if (providerFilter !== 'all' && m.provider !== providerFilter) return false;
      if (visionOnly && !m.supportsVision) return false;
      return true;
    });
  }, [providerFilter, visionOnly]);

  const liteCached = webCachedModels.find((m) => m.modelId === 'local-coco-ssd-lite');
  const fullCached = webCachedModels.find((m) => m.modelId === 'local-coco-ssd-mobilenet');

  const cooldownSet = useMemo(
    () => new Set(modelStatus?.cooldownModelIds ?? []),
    [modelStatus?.cooldownModelIds]
  );

  return (
    <div className="space-y-4">
      {/* Automatic Quota Failover Banner */}
      <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-white/10 dark:bg-[#090B0E] space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-amber-500 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <p className="font-display text-xs font-bold text-stone-950 dark:text-stone-50">
                Auto-Select Next Model on Quota Finish
              </p>
            </div>
            <p className="mt-0.5 text-[11px] text-stone-600 dark:text-stone-400">
              Rotates automatically across Gemini, Groq, xAI Grok, NVIDIA NIM, and Web-Cached Offline Models if any model reaches quota.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={audioSettings.autoQuotaFailover}
            onClick={() =>
              onUpdateAudioSettings({
                autoQuotaFailover: !audioSettings.autoQuotaFailover,
              })
            }
            className={`min-h-[38px] shrink-0 rounded-xl px-3.5 text-xs font-bold transition-colors cursor-pointer ${
              audioSettings.autoQuotaFailover
                ? 'bg-emerald-600 text-white'
                : 'bg-stone-200 text-stone-700 dark:bg-white/10 dark:text-stone-300'
            }`}
          >
            {audioSettings.autoQuotaFailover ? 'Auto ON' : 'Manual'}
          </button>
        </div>

        {/* Live Provider Readiness Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-2 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-stone-600 dark:text-stone-400">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              Local: Ready
            </span>
            <span
              className={
                modelStatus?.providers.gemini
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-stone-500'
              }
            >
              Gemini: {modelStatus?.providers.gemini ? 'Ready' : 'Env Key'}
            </span>
            <span
              className={
                modelStatus?.providers.xai
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-stone-500'
              }
            >
              Grok: {modelStatus?.providers.xai ? 'Ready' : 'Env Key'}
            </span>
            <span
              className={
                modelStatus?.providers.groq
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-stone-500'
              }
            >
              Groq: {modelStatus?.providers.groq ? 'Ready' : 'Env Key'}
            </span>
            <span
              className={
                modelStatus?.providers.nvidia
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-stone-500'
              }
            >
              NVIDIA: {modelStatus?.providers.nvidia ? 'Ready' : 'Env Key'}
            </span>
          </div>

          <button
            type="button"
            onClick={onRefreshModelStatus}
            aria-label="Refresh provider status"
            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-300 px-2 text-[11px] font-semibold text-stone-700 hover:bg-stone-100 dark:border-white/15 dark:text-stone-300 dark:hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Check</span>
          </button>
        </div>

        {modelStatus?.lastAutoSelectedModel && (
          <p className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
            Last active model: {modelStatus.lastAutoSelectedModel}
            {modelStatus.lastFailoverReason ? ` · ${modelStatus.lastFailoverReason}` : ''}
          </p>
        )}
      </div>

      {/* Web-Cache Offline Neural Model Downloader */}
      <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-white/10 dark:bg-[#090B0E] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <HardDrive className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <p className="font-display text-xs font-bold text-stone-950 dark:text-stone-50">
              Web-Cache Offline AI Models (Works Without Internet)
            </p>
          </div>
          {webCachedModels.length > 0 && (
            <button
              type="button"
              onClick={onClearWebModelCache}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-300 px-2 text-[11px] font-semibold text-stone-600 hover:bg-stone-200 dark:border-white/15 dark:text-stone-400 dark:hover:bg-white/10 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>Clear Cache</span>
            </button>
          )}
        </div>

        <p className="text-[11px] text-stone-600 dark:text-stone-400">
          Save real 80-object neural detectors into your browser Web Cache once so ClearWay recognizes people, chairs, cars, signs, and doors 100% offline.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={Boolean(cachingModelId)}
            onClick={() => onCacheWebModel('local-coco-ssd-lite')}
            className={`flex min-h-[46px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer disabled:opacity-60 ${
              liteCached
                ? 'border-emerald-500/50 bg-emerald-500/10 text-stone-950 dark:text-emerald-100'
                : 'border-stone-300 bg-white text-stone-900 hover:bg-stone-100 dark:border-white/15 dark:bg-white/[0.03] dark:text-stone-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <div className="min-w-0">
              <p className="font-display text-xs font-bold truncate">COCO-SSD Lite (~12 MB)</p>
              <p className="text-[11px] text-stone-600 dark:text-stone-400">
                {liteCached ? `Cached (${liteCached.sizeNote})` : 'Tap to save in Web Cache'}
              </p>
            </div>
            {liteCached ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            disabled={Boolean(cachingModelId)}
            onClick={() => onCacheWebModel('local-coco-ssd-mobilenet')}
            className={`flex min-h-[46px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer disabled:opacity-60 ${
              fullCached
                ? 'border-emerald-500/50 bg-emerald-500/10 text-stone-950 dark:text-emerald-100'
                : 'border-stone-300 bg-white text-stone-900 hover:bg-stone-100 dark:border-white/15 dark:bg-white/[0.03] dark:text-stone-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <div className="min-w-0">
              <p className="font-display text-xs font-bold truncate">COCO-SSD Full (~27 MB)</p>
              <p className="text-[11px] text-stone-600 dark:text-stone-400">
                {fullCached ? `Cached (${fullCached.sizeNote})` : 'Higher offline precision'}
              </p>
            </div>
            {fullCached ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            )}
          </button>
        </div>

        {cachingProgressText && (
          <p className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
            {cachingProgressText}
          </p>
        )}
      </div>

      {/* Primary Mode Quick Selector: Auto vs Specific Model */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() =>
            onUpdateAudioSettings({ cloudVisionModel: 'auto', autoQuotaFailover: true })
          }
          aria-pressed={audioSettings.cloudVisionModel === 'auto'}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors cursor-pointer ${
            audioSettings.cloudVisionModel === 'auto'
              ? 'bg-amber-400 text-stone-950'
              : 'border border-stone-300 text-stone-700 hover:bg-stone-100 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/10'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Auto-Select Best ({TOTAL_MODEL_COUNT} Models)</span>
        </button>

        <button
          type="button"
          onClick={() => setVisionOnly((prev) => !prev)}
          aria-pressed={visionOnly}
          className={`min-h-[36px] rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer ${
            visionOnly
              ? 'border-amber-400 bg-amber-400/15 text-stone-950 dark:text-amber-200'
              : 'border-stone-300 text-stone-600 dark:border-white/15 dark:text-stone-300'
          }`}
        >
          {visionOnly ? 'Camera Vision Only' : 'Showing Vision + Text'}
        </button>
      </div>

      {/* Provider Filter Bar */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter AI models by provider">
        {PROVIDER_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setProviderFilter(tab.id)}
            aria-pressed={providerFilter === tab.id}
            className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition-colors cursor-pointer ${
              providerFilter === tab.id
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-white/[0.06] dark:text-stone-300 dark:hover:bg-white/10'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Scrollable 62-Model Catalog List */}
      <div className="max-h-64 overflow-y-auto rounded-xl border border-stone-200 divide-y divide-stone-200 dark:border-white/10 dark:divide-white/10">
        {filteredModels.map((model) => {
          const isLocal = model.provider === 'local';
          const isSelected = isLocal
            ? audioSettings.localVisionModel === model.id
            : audioSettings.cloudVisionModel === model.id;
          const isCooling = cooldownSet.has(model.id);

          return (
            <button
              key={model.id}
              type="button"
              onClick={() => {
                if (isLocal) {
                  onUpdateAudioSettings({
                    localVisionModel: model.id as LocalVisionModelId,
                  });
                } else {
                  onUpdateAudioSettings({
                    cloudVisionModel: model.id,
                  });
                }
              }}
              aria-pressed={isSelected}
              className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-amber-400/15 text-stone-950 dark:text-amber-100'
                  : 'hover:bg-stone-50 dark:hover:bg-white/[0.04]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Cpu className="h-3.5 w-3.5 shrink-0 text-stone-500 dark:text-stone-400" aria-hidden="true" />
                  <p className="font-display text-xs font-bold text-stone-950 dark:text-stone-50 truncate">
                    {model.label}
                  </p>
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-stone-600 dark:text-stone-400 truncate">
                  {PROVIDER_META[model.provider].shortTag} ·{' '}
                  {model.supportsVision ? 'Vision' : 'Guidance'} · {model.tierNote}
                </p>
              </div>
              <span
                className={`shrink-0 font-mono text-[11px] font-bold ${
                  isSelected
                    ? 'text-amber-700 dark:text-amber-300'
                    : isCooling
                      ? 'text-rose-500'
                      : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                {isSelected ? 'Active' : isCooling ? 'Cooldown' : isLocal ? 'Offline' : 'Select'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
