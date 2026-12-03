import type { SavedRoute, VisionAnalysisResult } from '../types/navigation';
import { cardinalFromBearing } from './offlineMapStore';

export type LocalLlmTier = 'small' | 'medium' | 'large';

export interface LocalLlmModelSpec {
  id: string;
  hfModelId: string;
  label: string;
  tier: LocalLlmTier;
  tierLabel: string;
  sizeLabel: string;
  ramNote: string;
  dtype: 'q4' | 'q4f16' | 'q8';
  description: string;
}

export interface CachedLocalLlmRecord {
  id: string;
  hfModelId: string;
  label: string;
  tier: LocalLlmTier;
  sizeLabel: string;
  cachedAt: number;
  deviceUsed: 'webgpu' | 'wasm';
}

export const LOCAL_BROWSER_LLM_CATALOG: LocalLlmModelSpec[] = [
  // Small Support (Phones, low RAM, fastest offline reply)
  {
    id: 'smollm2-135m',
    hfModelId: 'HuggingFaceTB/SmolLM2-135M-Instruct',
    label: 'SmolLM2 135M Instruct',
    tier: 'small',
    tierLabel: 'Small · Fastest',
    sizeLabel: '~120 MB',
    ramNote: 'Any phone / 2GB+ RAM',
    dtype: 'q4',
    description: 'Ultra-lightweight local LLM for instant offline Jarvis answers on low-RAM phones.',
  },
  {
    id: 'qwen25-0.5b',
    hfModelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
    label: 'Qwen 2.5 0.5B Instruct',
    tier: 'small',
    tierLabel: 'Small · Multilingual',
    sizeLabel: '~350 MB',
    ramNote: 'Most phones / 4GB+ RAM',
    dtype: 'q4',
    description: 'Compact multilingual offline LLM supporting English, Hindi, Spanish, Arabic & more.',
  },
  // Medium Support (Balanced quality + speed)
  {
    id: 'smollm2-360m',
    hfModelId: 'HuggingFaceTB/SmolLM2-360M-Instruct',
    label: 'SmolLM2 360M Instruct',
    tier: 'medium',
    tierLabel: 'Medium · Balanced',
    sizeLabel: '~250 MB',
    ramNote: 'Phones & tablets / 4GB+ RAM',
    dtype: 'q4',
    description: 'Balanced speed and conversational clarity for everyday offline voice support.',
  },
  {
    id: 'llama32-1b',
    hfModelId: 'onnx-community/Llama-3.2-1B-Instruct-q4f16',
    label: 'Llama 3.2 1B Instruct',
    tier: 'medium',
    tierLabel: 'Medium · Human Jarvis',
    sizeLabel: '~780 MB',
    ramNote: 'Modern phones & laptops / 6GB+ RAM',
    dtype: 'q4f16',
    description: 'Warm, natural human-like conversational tone with strong step-by-step guidance.',
  },
  // Large Support (Deep reasoning on flagship phones / laptops)
  {
    id: 'qwen25-1.5b',
    hfModelId: 'onnx-community/Qwen2.5-1.5B-Instruct',
    label: 'Qwen 2.5 1.5B Instruct',
    tier: 'large',
    tierLabel: 'Large · Deep Multilingual',
    sizeLabel: '~1.0 GB',
    ramNote: 'Laptops & flagship phones / 8GB+ RAM',
    dtype: 'q4',
    description: 'High-accuracy multilingual offline brain for complex everyday questions & navigation.',
  },
  {
    id: 'phi35-mini',
    hfModelId: 'onnx-community/Phi-3.5-mini-instruct-onnx-web',
    label: 'Phi-3.5 Mini 3.8B Instruct',
    tier: 'large',
    tierLabel: 'Large · Max Intelligence',
    sizeLabel: '~2.1 GB',
    ramNote: 'Desktop / WebGPU 8GB+ RAM',
    dtype: 'q4f16',
    description: 'Full-strength large local LLM cached directly in browser for deep offline reasoning.',
  },
];

const CACHED_LLMS_STORAGE_KEY = 'clearway_cached_local_llms_v1';
const ACTIVE_LLM_STORAGE_KEY = 'clearway_active_local_llm_v1';

interface TextGenPipelineLike {
  (
    input: Array<{ role: string; content: string }>,
    options?: Record<string, unknown>
  ): Promise<Array<{ generated_text: Array<{ role: string; content: string }> | string }>>;
}

let activeLoadedModelId: string | null = null;
let activePipeline: TextGenPipelineLike | null = null;
let activeDevice: 'webgpu' | 'wasm' = 'wasm';

export function loadCachedLocalLlmRecords(): CachedLocalLlmRecord[] {
  try {
    const raw = localStorage.getItem(CACHED_LLMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CachedLocalLlmRecord[]) : [];
  } catch {
    return [];
  }
}

function saveCachedLocalLlmRecord(rec: CachedLocalLlmRecord) {
  try {
    const existing = loadCachedLocalLlmRecords().filter((r) => r.id !== rec.id);
    localStorage.setItem(CACHED_LLMS_STORAGE_KEY, JSON.stringify([rec, ...existing]));
  } catch {
    // Ignore quota errors
  }
}

export function getPreferredLocalLlmId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_LLM_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setPreferredLocalLlmId(id: string | null) {
  try {
    if (id) localStorage.setItem(ACTIVE_LLM_STORAGE_KEY, id);
    else localStorage.removeItem(ACTIVE_LLM_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getActiveLoadedLocalLlm(): { id: string; label: string; device: 'webgpu' | 'wasm' } | null {
  if (!activeLoadedModelId || !activePipeline) return null;
  const spec = LOCAL_BROWSER_LLM_CATALOG.find((m) => m.id === activeLoadedModelId);
  return {
    id: activeLoadedModelId,
    label: spec?.label ?? activeLoadedModelId,
    device: activeDevice,
  };
}

async function detectBestBrowserDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } };
    if (nav.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fallback to WASM
  }
  return 'wasm';
}

/**
 * Downloads (when online) or loads from persistent Browser CacheStorage (`transformers-cache`)
 * any Small, Medium, or Large local LLM so it executes 100% offline inside the browser.
 */
export async function downloadAndLoadLocalLlm(
  modelId: string,
  onProgress?: (status: { percent: number; text: string }) => void
): Promise<CachedLocalLlmRecord> {
  const spec = LOCAL_BROWSER_LLM_CATALOG.find((m) => m.id === modelId);
  if (!spec) {
    throw new Error(`Unknown local LLM: ${modelId}`);
  }

  if (activeLoadedModelId === spec.id && activePipeline) {
    onProgress?.({ percent: 100, text: `${spec.label} already active in browser memory` });
    const existing = loadCachedLocalLlmRecords().find((r) => r.id === spec.id);
    if (existing) return existing;
  }

  onProgress?.({ percent: 4, text: `Initializing browser ONNX runtime for ${spec.label}...` });

  const transformers = await import('@huggingface/transformers');
  // Ensure Browser CacheStorage is enabled so downloaded weights survive offline restarts!
  transformers.env.useBrowserCache = true;
  transformers.env.allowLocalModels = false;
  transformers.env.allowRemoteModels = true;

  const device = await detectBestBrowserDevice();
  onProgress?.({
    percent: 8,
    text: navigator.onLine
      ? `Downloading ${spec.label} (${spec.sizeLabel}) to Browser Cache (${device.toUpperCase()})...`
      : `Loading ${spec.label} from offline Browser Cache (${device.toUpperCase()})...`,
  });

  const pipe = (await transformers.pipeline('text-generation', spec.hfModelId, {
    dtype: spec.dtype,
    device,
    progress_callback: (info: { status?: string; file?: string; progress?: number }) => {
      if (typeof info.progress === 'number') {
        const pct = Math.max(8, Math.min(99, Math.round(info.progress)));
        const shortFile = info.file ? info.file.split('/').pop() : 'weights';
        onProgress?.({
          percent: pct,
          text: `${spec.label}: ${pct}% (${shortFile})`,
        });
      } else if (info.status === 'ready') {
        onProgress?.({ percent: 100, text: `${spec.label} ready 100% offline!` });
      }
    },
  })) as unknown as TextGenPipelineLike;

  activePipeline = pipe;
  activeLoadedModelId = spec.id;
  activeDevice = device;
  setPreferredLocalLlmId(spec.id);

  const record: CachedLocalLlmRecord = {
    id: spec.id,
    hfModelId: spec.hfModelId,
    label: spec.label,
    tier: spec.tier,
    sizeLabel: spec.sizeLabel,
    cachedAt: Date.now(),
    deviceUsed: device,
  };
  saveCachedLocalLlmRecord(record);
  onProgress?.({ percent: 100, text: `${spec.label} cached & active offline (${device.toUpperCase()})` });
  return record;
}

export async function clearAllCachedLocalLlms(): Promise<void> {
  activePipeline = null;
  activeLoadedModelId = null;
  setPreferredLocalLlmId(null);
  try {
    localStorage.removeItem(CACHED_LLMS_STORAGE_KEY);
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.includes('transformers'))
          .map((name) => caches.delete(name))
      );
    }
  } catch {
    // Ignore cache clear failures
  }
}

/**
 * Generates a fast, concise, human-like Jarvis reply from the currently loaded Browser-Cached Local LLM,
 * grounded in live GPS street address, camera detections, and active route step.
 */
export async function generateLocalLlmReply(
  userQuery: string,
  context: {
    analysis: VisionAnalysisResult | null;
    destination: string;
    activeRoute: SavedRoute | null;
    activeStepIndex: number;
    headingDegrees: number;
    liveStreetAddress?: string | null;
    languageName: string;
  }
): Promise<string | null> {
  if (!activePipeline || !activeLoadedModelId) return null;

  const camSummary = context.analysis
    ? `Camera sees: ${context.analysis.urgentAlert} (${context.analysis.visibleObjects
        .slice(0, 4)
        .map((o) => `${o.name} at ${o.clockPosition}`)
        .join(', ') || 'path checked'}).`
    : 'Camera ready.';

  const locSummary = context.liveStreetAddress
    ? `Live location: near ${context.liveStreetAddress}, facing ${cardinalFromBearing(context.headingDegrees)}.`
    : `Facing ${cardinalFromBearing(context.headingDegrees)} (${Math.round(context.headingDegrees)}°).`;

  const routeSummary =
    context.activeRoute && context.activeRoute.steps[context.activeStepIndex]
      ? `Active route to ${context.activeRoute.destination}, step ${context.activeStepIndex + 1}: ${context.activeRoute.steps[context.activeStepIndex].instruction}`
      : context.destination
        ? `Destination: ${context.destination}.`
        : '';

  const messages = [
    {
      role: 'system',
      content:
        `You are ClearWay Jarvis, a warm, calm, human-like voice companion helping a blind user offline. ` +
        `Reply in ${context.languageName} in 1 to 2 short, clear spoken sentences (no markdown or bullets). ` +
        `${locSummary} ${camSummary} ${routeSummary}`,
    },
    {
      role: 'user',
      content: userQuery,
    },
  ];

  try {
    const out = await activePipeline(messages, {
      max_new_tokens: 72,
      do_sample: false,
      temperature: 0.3,
    });
    const first = out?.[0]?.generated_text;
    if (Array.isArray(first)) {
      const lastMsg = first[first.length - 1];
      if (lastMsg && typeof lastMsg.content === 'string' && lastMsg.content.trim()) {
        return lastMsg.content.replace(/[*#_`]/g, '').trim();
      }
    } else if (typeof first === 'string' && first.trim()) {
      return first.replace(/[*#_`]/g, '').trim();
    }
    return null;
  } catch {
    return null;
  }
}
