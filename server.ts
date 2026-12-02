import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

type CloudProvider = 'gemini' | 'groq' | 'xai' | 'nvidia';

interface ServerModelEntry {
  id: string;
  provider: CloudProvider;
  supportsVision: boolean;
  priority: number;
}

const CLOUD_MODEL_ROUTING_TABLE: ServerModelEntry[] = [
  // Google Gemini Free
  { id: 'gemini-4-hydrogen', provider: 'gemini', supportsVision: true, priority: 1 },
  { id: 'gemini-3.1-flash-lite', provider: 'gemini', supportsVision: true, priority: 2 },
  // Groq Fast Cloud Vision & Text
  { id: 'meta-llama/llama-4-scout-17b-16e-instruct', provider: 'groq', supportsVision: true, priority: 5 },
  { id: 'meta-llama/llama-4-maverick-17b-128e-instruct', provider: 'groq', supportsVision: true, priority: 6 },
  { id: 'llama-3.2-90b-vision-preview', provider: 'groq', supportsVision: true, priority: 7 },
  { id: 'llama-3.2-11b-vision-preview', provider: 'groq', supportsVision: true, priority: 8 },
  // xAI Grok Vision
  { id: 'grok-2-vision-1212', provider: 'xai', supportsVision: true, priority: 10 },
  { id: 'grok-2-vision-latest', provider: 'xai', supportsVision: true, priority: 11 },
  { id: 'grok-vision-beta', provider: 'xai', supportsVision: true, priority: 12 },
  // NVIDIA NIM Vision (14 vision models)
  { id: 'meta/llama-4-scout-17b-16e-instruct', provider: 'nvidia', supportsVision: true, priority: 13 },
  { id: 'meta/llama-4-maverick-17b-128e-instruct', provider: 'nvidia', supportsVision: true, priority: 14 },
  { id: 'meta/llama-3.2-90b-vision-instruct', provider: 'nvidia', supportsVision: true, priority: 15 },
  { id: 'meta/llama-3.2-11b-vision-instruct', provider: 'nvidia', supportsVision: true, priority: 16 },
  { id: 'qwen/qwen2.5-vl-72b-instruct', provider: 'nvidia', supportsVision: true, priority: 17 },
  { id: 'qwen/qwen2.5-vl-7b-instruct', provider: 'nvidia', supportsVision: true, priority: 18 },
  { id: 'google/gemma-3-27b-it', provider: 'nvidia', supportsVision: true, priority: 19 },
  { id: 'google/gemma-3-12b-it', provider: 'nvidia', supportsVision: true, priority: 20 },
  { id: 'nvidia/llama-3.1-nemotron-nano-vl-8b-v1', provider: 'nvidia', supportsVision: true, priority: 21 },
  { id: 'microsoft/phi-4-multimodal-instruct', provider: 'nvidia', supportsVision: true, priority: 22 },
  { id: 'microsoft/phi-3.5-vision-instruct', provider: 'nvidia', supportsVision: true, priority: 23 },
  { id: 'mistralai/pixtral-12b-2409', provider: 'nvidia', supportsVision: true, priority: 24 },
  { id: 'nvidia/neva-22b', provider: 'nvidia', supportsVision: true, priority: 25 },
  { id: 'google/paligemma', provider: 'nvidia', supportsVision: true, priority: 26 },
  // Groq Text / Guidance models
  { id: 'llama-3.3-70b-versatile', provider: 'groq', supportsVision: false, priority: 30 },
  { id: 'llama-3.1-8b-instant', provider: 'groq', supportsVision: false, priority: 31 },
  { id: 'gemma2-9b-it', provider: 'groq', supportsVision: false, priority: 32 },
  { id: 'qwen-qwq-32b', provider: 'groq', supportsVision: false, priority: 33 },
  { id: 'deepseek-r1-distill-llama-70b', provider: 'groq', supportsVision: false, priority: 34 },
  { id: 'deepseek-r1-distill-qwen-32b', provider: 'groq', supportsVision: false, priority: 35 },
  { id: 'mixtral-8x7b-32768', provider: 'groq', supportsVision: false, priority: 36 },
  { id: 'llama3-70b-8192', provider: 'groq', supportsVision: false, priority: 37 },
  { id: 'llama3-8b-8192', provider: 'groq', supportsVision: false, priority: 38 },
  // xAI Grok Text / Guidance models
  { id: 'grok-3-mini-fast', provider: 'xai', supportsVision: false, priority: 40 },
  { id: 'grok-3-mini', provider: 'xai', supportsVision: false, priority: 41 },
  { id: 'grok-3', provider: 'xai', supportsVision: false, priority: 42 },
  { id: 'grok-2-latest', provider: 'xai', supportsVision: false, priority: 43 },
  { id: 'grok-2-1212', provider: 'xai', supportsVision: false, priority: 44 },
  // NVIDIA NIM Text / Guidance models (18)
  { id: 'nvidia/llama-3.3-nemotron-super-49b-v1', provider: 'nvidia', supportsVision: false, priority: 55 },
  { id: 'nvidia/llama-3.1-nemotron-70b-instruct', provider: 'nvidia', supportsVision: false, priority: 56 },
  { id: 'nvidia/llama-3.1-nemotron-ultra-253b-v1', provider: 'nvidia', supportsVision: false, priority: 57 },
  { id: 'nvidia/nemotron-mini-4b-instruct', provider: 'nvidia', supportsVision: false, priority: 58 },
  { id: 'nvidia/nemotron-4-340b-instruct', provider: 'nvidia', supportsVision: false, priority: 59 },
  { id: 'meta/llama-3.3-70b-instruct', provider: 'nvidia', supportsVision: false, priority: 60 },
  { id: 'meta/llama-3.1-405b-instruct', provider: 'nvidia', supportsVision: false, priority: 61 },
  { id: 'meta/llama-3.1-70b-instruct', provider: 'nvidia', supportsVision: false, priority: 62 },
  { id: 'meta/llama-3.1-8b-instruct', provider: 'nvidia', supportsVision: false, priority: 63 },
  { id: 'mistralai/mistral-large-2-instruct', provider: 'nvidia', supportsVision: false, priority: 64 },
  { id: 'mistralai/mixtral-8x22b-instruct-v0.1', provider: 'nvidia', supportsVision: false, priority: 65 },
  { id: 'mistralai/mixtral-8x7b-instruct-v0.1', provider: 'nvidia', supportsVision: false, priority: 66 },
  { id: 'mistralai/mistral-7b-instruct-v0.3', provider: 'nvidia', supportsVision: false, priority: 67 },
  { id: 'qwen/qwen2.5-72b-instruct', provider: 'nvidia', supportsVision: false, priority: 68 },
  { id: 'qwen/qwen2.5-7b-instruct', provider: 'nvidia', supportsVision: false, priority: 69 },
  { id: 'deepseek-ai/deepseek-r1', provider: 'nvidia', supportsVision: false, priority: 70 },
  { id: 'deepseek-ai/deepseek-v3', provider: 'nvidia', supportsVision: false, priority: 71 },
  { id: 'google/gemma-2-27b-it', provider: 'nvidia', supportsVision: false, priority: 72 },
];

const PROVIDER_ENDPOINTS: Record<Exclude<CloudProvider, 'gemini'>, { url: string; envVar: string }> = {
  xai: { url: 'https://api.x.ai/v1/chat/completions', envVar: 'XAI_API_KEY' },
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', envVar: 'GROQ_API_KEY' },
  nvidia: { url: 'https://integrate.api.nvidia.com/v1/chat/completions', envVar: 'NVIDIA_API_KEY' },
};

// Runtime quota-cooldown tracker: automatically rotates away from quota-exhausted models
const quotaCooldownUntil = new Map<string, number>();
let lastAutoSelectedModel: string | null = null;
let lastFailoverReason: string | null = null;

function isProviderConfigured(provider: CloudProvider): boolean {
  if (provider === 'gemini') return Boolean(process.env.GEMINI_API_KEY?.trim());
  const keyName = PROVIDER_ENDPOINTS[provider].envVar;
  return Boolean(process.env[keyName]?.trim());
}

function isModelOnCooldown(modelId: string): boolean {
  const until = quotaCooldownUntil.get(modelId);
  if (!until) return false;
  if (Date.now() >= until) {
    quotaCooldownUntil.delete(modelId);
    return false;
  }
  return true;
}

function markModelCooldown(modelId: string, err: unknown) {
  const raw = err instanceof Error ? err.message : String(err);
  const isQuota =
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.toLowerCase().includes('quota') ||
    raw.toLowerCase().includes('rate limit');
  const durationMs = isQuota ? 90_000 : 30_000;
  quotaCooldownUntil.set(modelId, Date.now() + durationMs);
  lastFailoverReason = isQuota
    ? `${modelId} quota reached — auto-switched to next available model`
    : `${modelId} temporarily busy — auto-switched to next available model`;
}

function resolveLanguageName(requested?: unknown): string {
  if (typeof requested === 'string' && requested.trim()) {
    return requested.trim().slice(0, 60);
  }
  return 'English';
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isRetryableOverloadError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    raw.includes('503') ||
    raw.includes('unavailable') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('429') ||
    raw.includes('resource_exhausted') ||
    raw.includes('quota') ||
    raw.includes('rate limit') ||
    raw.includes('402') ||
    raw.includes('502') ||
    raw.includes('504') ||
    raw.includes('timeout')
  );
}

function getThinkingLevelForModel(modelName: string): ThinkingLevel {
  return modelName === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('Model returned non-JSON response.');
  }
}

async function callOpenAICompatibleProvider(options: {
  provider: Exclude<CloudProvider, 'gemini'>;
  modelId: string;
  systemInstruction: string;
  userPrompt: string;
  imageBase64?: string;
  mimeType?: string;
  jsonKeysHint?: string;
}): Promise<string> {
  const endpoint = PROVIDER_ENDPOINTS[options.provider];
  const apiKey = process.env[endpoint.envVar]?.trim();
  if (!apiKey) {
    throw new Error(`${endpoint.envVar} is not configured.`);
  }

  const userContent: Array<
    { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
  > = [];

  if (options.imageBase64) {
    userContent.push({
      type: 'image_url',
      image_url: {
        url: `data:${options.mimeType || 'image/jpeg'};base64,${options.imageBase64}`,
      },
    });
  }

  userContent.push({
    type: 'text',
    text: options.jsonKeysHint
      ? `${options.userPrompt}\n\nRespond ONLY with a valid JSON object matching these exact keys: ${options.jsonKeysHint}. No markdown fences.`
      : options.userPrompt,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 16_000);

  try {
    const res = await fetch(endpoint.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: options.modelId,
        messages: [
          { role: 'system', content: options.systemInstruction },
          {
            role: 'user',
            content: options.imageBase64 ? userContent : userContent[0].type === 'text' ? userContent[0].text : options.userPrompt,
          },
        ],
        max_tokens: 1024,
        temperature: 0.2,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`${options.provider.toUpperCase()} HTTP ${res.status}: ${errText.slice(0, 260)}`);
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error(`${options.provider.toUpperCase()} returned empty content.`);
    }
    return content;
  } finally {
    clearTimeout(timeout);
  }
}

function buildFailoverCandidateList(
  requestedModel: unknown,
  requireVision: boolean,
  autoFailover = true
): ServerModelEntry[] {
  const pool = CLOUD_MODEL_ROUTING_TABLE.filter(
    (m) => (!requireVision || m.supportsVision) && isProviderConfigured(m.provider)
  ).sort((a, b) => a.priority - b.priority);

  const requestedId =
    typeof requestedModel === 'string' && requestedModel.trim() && requestedModel !== 'auto'
      ? requestedModel.trim()
      : null;

  const preferred = requestedId ? pool.find((m) => m.id === requestedId) : undefined;
  const healthyRest = pool.filter((m) => m.id !== preferred?.id && !isModelOnCooldown(m.id));
  const cooledRest = pool.filter((m) => m.id !== preferred?.id && isModelOnCooldown(m.id));

  if (!autoFailover && preferred) {
    return [preferred];
  }

  const ordered: ServerModelEntry[] = [];
  if (preferred && !isModelOnCooldown(preferred.id)) {
    ordered.push(preferred);
  }
  ordered.push(...healthyRest);
  if (preferred && isModelOnCooldown(preferred.id)) {
    ordered.push(preferred);
  }
  ordered.push(...cooledRest);

  return ordered.slice(0, 8);
}

async function generateStructuredWithMultiProviderFailover(options: {
  requestedModel: unknown;
  autoFailover?: boolean;
  systemInstruction: string;
  userPrompt: string;
  imageBase64?: string;
  mimeType?: string;
  geminiSchema: Record<string, unknown>;
  jsonKeysHint: string;
}): Promise<{ data: Record<string, unknown>; modelUsed: string; providerUsed: CloudProvider }> {
  const requireVision = Boolean(options.imageBase64);
  const candidates = buildFailoverCandidateList(
    options.requestedModel,
    requireVision,
    options.autoFailover !== false
  );

  if (candidates.length === 0) {
    throw new Error(
      'No cloud AI provider keys are configured (GEMINI_API_KEY, GROQ_API_KEY, XAI_API_KEY, or NVIDIA_API_KEY). Local Web-Cached Offline Models are ready to guide you.'
    );
  }

  let lastError: unknown;
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    if (i > 0) {
      await sleep(220);
    }

    try {
      if (candidate.provider === 'gemini') {
        const ai = getGeminiClient();
        const parts: Array<
          { inlineData: { mimeType: string; data: string } } | { text: string }
        > = [];
        if (options.imageBase64) {
          parts.push({
            inlineData: {
              mimeType: options.mimeType || 'image/jpeg',
              data: options.imageBase64,
            },
          });
        }
        parts.push({ text: options.userPrompt });

        const response = await ai.models.generateContent({
          model: candidate.id,
          contents: { parts },
          config: {
            systemInstruction: options.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: options.geminiSchema,
            thinkingConfig: { thinkingLevel: getThinkingLevelForModel(candidate.id) },
          },
        });

        const parsed = extractJsonObject(response.text ?? '');
        lastAutoSelectedModel = candidate.id;
        return { data: parsed, modelUsed: candidate.id, providerUsed: 'gemini' };
      }

      const rawText = await callOpenAICompatibleProvider({
        provider: candidate.provider,
        modelId: candidate.id,
        systemInstruction: options.systemInstruction,
        userPrompt: options.userPrompt,
        imageBase64: options.imageBase64,
        mimeType: options.mimeType,
        jsonKeysHint: options.jsonKeysHint,
      });

      const parsed = extractJsonObject(rawText);
      lastAutoSelectedModel = candidate.id;
      return { data: parsed, modelUsed: candidate.id, providerUsed: candidate.provider };
    } catch (err) {
      lastError = err;
      if (isRetryableOverloadError(err)) {
        markModelCooldown(candidate.id, err);
        continue;
      }
      // If a non-Gemini model fails with invalid model/400/404, continue failing over to healthy providers
      if (candidate.provider !== 'gemini') {
        markModelCooldown(candidate.id, err);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

function getFriendlyApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY') || raw.includes('No cloud AI provider keys')) {
    return {
      status: 503,
      message:
        'Cloud API keys are not configured. Set GEMINI_API_KEY (or GROQ_API_KEY / XAI_API_KEY / NVIDIA_API_KEY) in environment variables, or use Local Web-Cached Offline Models.',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API key permission error. Please verify your provider API key in Environment Variables.',
    };
  }
  if (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('overloaded')
  ) {
    return {
      status: 503,
      message:
        'Configured cloud models are temporarily busy. Automatic failover switched to Local Web-Cached Vision.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || raw.toLowerCase().includes('quota')) {
    return {
      status: 429,
      message:
        'Configured cloud quotas are currently exhausted. Automatic failover switched to Local Web-Cached Vision.',
    };
  }
  return {
    status: 500,
    message: `Service error: ${raw}`,
  };
}

const VISION_ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    urgentAlert: {
      type: Type.STRING,
      description:
        'Fast, unmistakable 6 to 18 word Jarvis-style spoken instruction in the requested language telling the user what object is directly ahead/left/right and which way to turn or walk right now.',
    },
    urgencyLevel: {
      type: Type.STRING,
      enum: ['clear', 'caution', 'danger'],
      description: 'Immediate walking safety level for the next 3 meters.',
    },
    safestPathDirection: {
      type: Type.STRING,
      enum: ['straight', 'slight_left', 'slight_right', 'turn_left', 'turn_right', 'stop'],
      description: 'Recommended immediate walking vector.',
    },
    directionalTurnCue: {
      type: Type.STRING,
      description:
        'Crystal-clear left/right/straight turn instruction in the requested language naming the exact objects on left, ahead, and right (e.g., "Chair on your left, doorway straight ahead — take 2 steps right then turn left").',
    },
    safestPathInstruction: {
      type: Type.STRING,
      description:
        'Calm, reassuring 1-2 sentence Jarvis-style guidance in the requested language explaining the safest corridor step by step.',
    },
    sceneSummary: {
      type: Type.STRING,
      description:
        'Concise 1-2 sentence overview in the requested language describing whether the user is indoors or outdoors, floor surface, and immediate spatial layout.',
    },
    destinationProgress: {
      type: Type.STRING,
      description:
        'Specific guidance in the requested language connecting visible landmarks, rooms, doors, signs, or crosswalks to the stated destination.',
    },
    environmentType: {
      type: Type.STRING,
      enum: ['indoor', 'outdoor'],
    },
    matchedMemoryName: {
      type: Type.STRING,
      description:
        'If the current camera view clearly matches one of the user previously recorded saved places provided in context, output its exact saved place name; otherwise output empty string.',
    },
    lightingCondition: {
      type: Type.STRING,
      enum: ['bright', 'moderate', 'dim'],
    },
    obstacles: {
      type: Type.ARRAY,
      description: 'Every obstacle or hazard along or near the walking route that requires caution or avoidance.',
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          clockPosition: {
            type: Type.STRING,
            description: 'Clock-face direction relative to user heading, e.g., 10 o clock, 12 o clock, 2 o clock.',
          },
          distanceMeters: { type: Type.NUMBER },
          distanceSteps: { type: Type.INTEGER },
          zone: { type: Type.STRING, enum: ['left', 'center', 'right'] },
          heightLevel: { type: Type.STRING, enum: ['ground', 'waist', 'head'] },
          severity: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
          avoidanceTip: {
            type: Type.STRING,
            description: 'Concrete physical turn or step movement in the requested language to clear this obstacle safely.',
          },
        },
        required: [
          'id',
          'name',
          'clockPosition',
          'distanceMeters',
          'distanceSteps',
          'zone',
          'heightLevel',
          'severity',
          'avoidanceTip',
        ],
      },
    },
    visibleObjects: {
      type: Type.ARRAY,
      description:
        'Comprehensive object recognition inventory of EVERY visible object, furniture piece, doorway, person, sign, curb, stair, vehicle, or landmark in immediate surroundings.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          clockPosition: { type: Type.STRING },
          distanceText: { type: Type.STRING, description: 'Natural distance like 1.5 meters (2 steps) in requested language.' },
          zone: { type: Type.STRING, enum: ['left', 'center', 'right'] },
          heightLevel: { type: Type.STRING, enum: ['ground', 'waist', 'head'] },
          spatialNote: {
            type: Type.STRING,
            description: 'Clear spatial description in the requested language useful to a blind user.',
          },
        },
        required: ['name', 'clockPosition', 'distanceText', 'zone', 'heightLevel', 'spatialNote'],
      },
    },
  },
  required: [
    'urgentAlert',
    'urgencyLevel',
    'safestPathDirection',
    'directionalTurnCue',
    'safestPathInstruction',
    'sceneSummary',
    'destinationProgress',
    'environmentType',
    'matchedMemoryName',
    'lightingCondition',
    'obstacles',
    'visibleObjects',
  ],
};

const ASK_CAMERA_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    spokenAnswer: {
      type: Type.STRING,
      description:
        'Direct, warm Jarvis-style spoken answer in the requested language based strictly on the camera image. Clearly mention objects on left/right/ahead and exact turn directions.',
    },
    actionHint: {
      type: Type.STRING,
      description: 'Short 5-12 word actionable turn or step instruction in the requested language.',
    },
    safestPathDirection: {
      type: Type.STRING,
      enum: ['straight', 'slight_left', 'slight_right', 'turn_left', 'turn_right', 'stop'],
    },
  },
  required: ['spokenAnswer', 'actionHint', 'safestPathDirection'],
};

const LENS_INSPECT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    headline: {
      type: Type.STRING,
      description: 'Clear 4 to 10 word title in the requested language identifying the primary subject or scene.',
    },
    spokenGuide: {
      type: Type.STRING,
      description:
        'Complete, calm Jarvis-style spoken visual explanation in the requested language describing everything the Lens camera sees, exact text on signs or labels, and safe next action.',
    },
    detectedText: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Every verbatim readable sign, label, storefront name, street number, or warning text visible in the image.',
    },
    identifiedEntities: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          category: { type: Type.STRING },
          clockPosition: { type: Type.STRING },
          detail: { type: Type.STRING },
        },
        required: ['label', 'category', 'clockPosition', 'detail'],
      },
    },
    safetyInstruction: {
      type: Type.STRING,
      description: 'Immediate practical directional instruction in the requested language.',
    },
  },
  required: ['headline', 'spokenGuide', 'detectedText', 'identifiedEntities', 'safetyInstruction'],
};

const MEMORY_MATCH_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    matchedPlaceId: {
      type: Type.STRING,
      description: 'Exact ID of the matching recorded place from the user memory list, or empty string if this is a brand new unrecorded spot.',
    },
    matchedPlaceName: {
      type: Type.STRING,
      description: 'Exact name of the matched place, or a descriptive name for the current spot if new.',
    },
    confidencePercent: {
      type: Type.INTEGER,
      description: 'Visual match confidence from 0 to 100.',
    },
    standingPositionSpoken: {
      type: Type.STRING,
      description:
        'Calm Jarvis-style real-time spoken readout in the requested language telling the blind user exactly where they are standing right now (indoors or outdoors), what objects surround them left/ahead/right, and which direction to turn or walk next.',
    },
    nextTurnGuidance: {
      type: Type.STRING,
      description: 'Immediate next turn or walking cue from this spot in the requested language.',
    },
  },
  required: [
    'matchedPlaceId',
    'matchedPlaceName',
    'confidencePercent',
    'standingPositionSpoken',
    'nextTurnGuidance',
  ],
};

const HELP_ASSIST_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reassuranceSpoken: {
      type: Type.STRING,
      description:
        'Calm, clear, reassuring Jarvis-style spoken guidance in the requested language telling the blind user to pause safely, describing their immediate physical surroundings, and guiding them to the nearest safe spot.',
    },
    locationDescriptionForCaregiver: {
      type: Type.STRING,
      description:
        'Concise visual landmark summary the user can send to a helper or emergency contact so they can be found quickly.',
    },
    immediateSafetyAction: {
      type: Type.STRING,
      description: 'One clear immediate physical step in the requested language.',
    },
  },
  required: ['reassuranceSpoken', 'locationDescriptionForCaregiver', 'immediateSafetyAction'],
};

const VOICE_ORCHESTRATE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    action: {
      type: Type.STRING,
      enum: [
        'scan_path',
        'start_guidance',
        'stop_guidance',
        'lens_inspect',
        'recalibrate',
        'where_am_i',
        'save_place',
        'open_memory',
        'set_destination',
        'read_all_objects',
        'toggle_offline',
        'ask_help',
        'complete_route',
        'next_step',
        'prev_step',
        'repeat_step',
        'switch_language',
        'start_camera',
        'flip_camera',
        'open_tab',
        'cache_offline_model',
        'open_map',
        'toggle_safe_tap',
        'explain_buttons',
        'answer_camera',
        'none',
      ],
      description:
        'Exact app action or button to trigger for the blind user. Use "answer_camera" when the user asks a visual question about what is in front of them and your spokenResponse directly answers it using the camera frame.',
    },
    actionTarget: {
      type: Type.STRING,
      description:
        'Optional parameter for the action: destination name (set_destination), place name (save_place / open_memory), language name or BCP-47 code (switch_language), tab name "guidance"|"objects"|"routes"|"audio" (open_tab), or "offline"|"online"|"toggle" (toggle_offline). Empty string if unused.',
    },
    actionSummary: {
      type: Type.STRING,
      description:
        'Short 2 to 6 word status label describing what AI is executing (e.g. "Scanning path ahead", "Reading signs with Lens", "Explaining app buttons").',
    },
    spokenResponse: {
      type: Type.STRING,
      description:
        'Warm, fast, crystal-clear Gemini-Voice spoken reply strictly in the requested language. If answering a camera question or giving walking guidance, clearly tell the user what is on their left, straight ahead, and right with immediate turn/step instructions. Keep under 3 short sentences for fast blind support.',
    },
    urgentInstruction: {
      type: Type.STRING,
      description:
        'Optional short 6 to 16 word walking direction cue in the requested language derived from the camera frame (e.g. "Clear ahead, doorway 3 steps forward on your slight left"). Empty string if not a visual/navigation cue.',
    },
    safestPathDirection: {
      type: Type.STRING,
      enum: ['straight', 'slight_left', 'slight_right', 'turn_left', 'turn_right', 'stop'],
      description: 'Immediate walking vector if visible in the camera frame; default "straight".',
    },
    environmentType: {
      type: Type.STRING,
      enum: ['indoor', 'outdoor'],
      description: 'Whether the camera view or place is indoor or outdoor.',
    },
  },
  required: [
    'action',
    'actionTarget',
    'actionSummary',
    'spokenResponse',
    'urgentInstruction',
    'safestPathDirection',
    'environmentType',
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.get('/api/models/status', (_req, res) => {
    const now = Date.now();
    const cooldownModelIds: string[] = [];
    for (const [id, until] of quotaCooldownUntil.entries()) {
      if (until > now) cooldownModelIds.push(id);
      else quotaCooldownUntil.delete(id);
    }
    res.json({
      totalModels: CLOUD_MODEL_ROUTING_TABLE.length + 7, // 55 routing + TTS + 6 local web-cache
      providers: {
        gemini: isProviderConfigured('gemini'),
        xai: isProviderConfigured('xai'),
        groq: isProviderConfigured('groq'),
        nvidia: isProviderConfigured('nvidia'),
        local: true,
      },
      cooldownModelIds,
      lastAutoSelectedModel,
      lastFailoverReason,
    });
  });

  // Real-time camera frame object recognition, directional guidance & memory-aware analysis
  app.post('/api/vision/analyze', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        destination = '',
        headingDegrees = null,
        recalibrated = false,
        model: requestedModel,
        language: requestedLanguage,
        savedPlacesSummary = [],
      } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing camera image data.' });
        return;
      }

      const languageName = resolveLanguageName(requestedLanguage);
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const autoFailover = req.body?.autoFailover !== false;

      const memoryContext =
        Array.isArray(savedPlacesSummary) && savedPlacesSummary.length > 0
          ? `User previously recorded indoor/outdoor places (check if this live camera frame matches any of them): ${JSON.stringify(
              savedPlacesSummary.slice(0, 12)
            )}.`
          : '';

      const contextLines = [
        `Respond in natural, clear ${languageName} (write all user-facing spoken alerts, object names, directional turns, and descriptions in ${languageName}).`,
        destination
          ? `Active spoken destination: "${destination}". Identify any visible signs, doors, rooms, crossings, or paths leading toward it.`
          : 'No specific destination set yet; focus on safest continuous forward walking path indoors or outdoors.',
        headingDegrees !== null && headingDegrees !== undefined
          ? `User compass heading: ${Math.round(Number(headingDegrees))} degrees.`
          : 'Compass heading unavailable.',
        recalibrated
          ? 'The user just double-tapped to recalibrate navigation precision. Give extra-precise alignment and ground-plane feedback.'
          : '',
        memoryContext,
      ]
        .filter(Boolean)
        .join(' ');

      const { data: parsed, modelUsed, providerUsed } =
        await generateStructuredWithMultiProviderFailover({
          requestedModel,
          autoFailover,
          imageBase64: cleanedBase64,
          mimeType,
          systemInstruction: `You are ClearWay Jarvis, a calm, intelligent, attentive personal mobility AI companion for blind and visually impaired people, working seamlessly both indoors (rooms, furniture, doorways, stairs) and outdoors (sidewalks, crosswalks, bollards, traffic). Speak EVERY user-facing text field strictly in ${languageName}. Always give crystal-clear spatial object recognition ("On your left is..., ahead is..., on your right is...") and direct actionable turn instructions ("Turn left here", "Step slightly right", "Walk 3 steps straight"). Keep urgentAlert crisp and fast for immediate on-the-go adjustments. Never invent objects not visible in the frame.`,
          userPrompt: `Analyze this first-person camera view for a blind traveler (works both indoors inside home/buildings and outdoors on streets). ${contextLines} Perform complete object recognition: name what is on the left, straight ahead, and on the right; give unmistakable turn-by-turn directions (turn left, turn right, walk straight, pause) with step counts and clock-face positions; and report every visible object and obstacle.`,
          geminiSchema: VISION_ANALYSIS_SCHEMA,
          jsonKeysHint:
            'urgentAlert, urgencyLevel ("clear"|"caution"|"danger"), safestPathDirection ("straight"|"slight_left"|"slight_right"|"turn_left"|"turn_right"|"stop"), directionalTurnCue, safestPathInstruction, sceneSummary, destinationProgress, environmentType ("indoor"|"outdoor"), matchedMemoryName, lightingCondition ("bright"|"moderate"|"dim"), obstacles (array of {id,name,clockPosition,distanceMeters,distanceSteps,zone,heightLevel,severity,avoidanceTip}), visibleObjects (array of {name,clockPosition,distanceText,zone,heightLevel,spatialNote})',
        });

      res.json({
        ...parsed,
        obstacles: Array.isArray(parsed.obstacles) ? parsed.obstacles : [],
        visibleObjects: Array.isArray(parsed.visibleObjects) ? parsed.visibleObjects : [],
        analyzedAt: Date.now(),
        source: 'online-gemini',
        modelUsed: `${providerUsed.toUpperCase()}: ${modelUsed}`,
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Real-Time Indoor & Outdoor Location Memory Matcher ("Where am I standing right now?")
  app.post('/api/memory/match', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        savedPlaces = [],
        headingDegrees = null,
        latitude = null,
        longitude = null,
        destination = '',
        model: requestedModel,
        language: requestedLanguage,
      } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing camera image data.' });
        return;
      }

      const languageName = resolveLanguageName(requestedLanguage);
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const autoFailover = req.body?.autoFailover !== false;

      const { data: parsed, modelUsed, providerUsed } =
        await generateStructuredWithMultiProviderFailover({
          requestedModel,
          autoFailover,
          imageBase64: cleanedBase64,
          mimeType,
          systemInstruction: `You are ClearWay Jarvis Location Memory Assistant. Respond strictly in ${languageName}. Speak warmly, clearly, and precisely like a personal AI guide helping a blind person orient inside their home or anywhere outdoors.`,
          userPrompt: `The blind user wants to know where they are standing right now using their recorded location memory. Respond strictly in ${languageName}. Saved indoor/outdoor places memory: ${JSON.stringify(
            Array.isArray(savedPlaces) ? savedPlaces.slice(0, 15) : []
          )}. Current heading: ${headingDegrees ?? 'unknown'}°. GPS: ${
            latitude !== null && longitude !== null ? `${latitude}, ${longitude}` : 'indoor/unavailable'
          }. Active destination: ${destination || 'none'}. Compare the live camera view with the saved places list. If it matches a saved place, state clearly that they have returned to that place, explain where they are standing relative to its recorded objects/landmarks, and tell them which way to turn or walk next. If it is a new place, describe their exact indoor/outdoor standing location clearly and suggest saving it.`,
          geminiSchema: MEMORY_MATCH_SCHEMA,
          jsonKeysHint:
            'matchedPlaceId, matchedPlaceName, confidencePercent, standingPositionSpoken, nextTurnGuidance',
        });

      res.json({
        ...parsed,
        matchedAt: Date.now(),
        modelUsed: `${providerUsed.toUpperCase()}: ${modelUsed}`,
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Google Lens-style Live Camera Visual Inspection & Verbatim Sign/Text Reader
  app.post('/api/lens/inspect', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        focusPrompt = 'Read every sign, label, storefront, and identify all landmarks or objects clearly.',
        model: requestedModel,
        language: requestedLanguage,
      } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing camera image data.' });
        return;
      }

      const languageName = resolveLanguageName(requestedLanguage);
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const autoFailover = req.body?.autoFailover !== false;

      const { data: parsed, modelUsed, providerUsed } =
        await generateStructuredWithMultiProviderFailover({
          requestedModel,
          autoFailover,
          imageBase64: cleanedBase64,
          mimeType,
          systemInstruction: `You are ClearWay Jarvis Lens, a high-clarity visual recognition and OCR reader for blind travelers. Respond strictly in ${languageName} (while keeping detectedText verbatim as printed on signs). Present clear left/right/ahead directions and practical guidance.`,
          userPrompt: `Perform a thorough Lens visual inspection of this live camera frame for a blind user. Respond in ${languageName}. Focus: ${focusPrompt}. Extract every readable text string verbatim, identify key landmarks and objects with left/center/right clock-face directions, and give clear spoken guidance in ${languageName}.`,
          geminiSchema: LENS_INSPECT_SCHEMA,
          jsonKeysHint:
            'headline, spokenGuide, detectedText (string array), identifiedEntities (array of {label,category,clockPosition,detail}), safetyInstruction',
        });

      res.json({
        ...parsed,
        detectedText: Array.isArray(parsed.detectedText) ? parsed.detectedText : [],
        identifiedEntities: Array.isArray(parsed.identifiedEntities) ? parsed.identifiedEntities : [],
        inspectedAt: Date.now(),
        modelUsed: `${providerUsed.toUpperCase()}: ${modelUsed}`,
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Conversational Jarvis "Say & Navigate with Camera Eyes" question endpoint
  app.post('/api/vision/ask', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        question = '',
        destination = '',
        headingDegrees = null,
        model: requestedModel,
        language: requestedLanguage,
        savedPlacesSummary = [],
      } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing camera image data.' });
        return;
      }
      if (!question || typeof question !== 'string') {
        res.status(400).json({ error: 'Missing spoken question.' });
        return;
      }

      const languageName = resolveLanguageName(requestedLanguage);
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const autoFailover = req.body?.autoFailover !== false;

      const memoryHint =
        Array.isArray(savedPlacesSummary) && savedPlacesSummary.length > 0
          ? `Recorded places memory: ${JSON.stringify(savedPlacesSummary.slice(0, 10))}.`
          : '';

      const { data: parsed, modelUsed, providerUsed } =
        await generateStructuredWithMultiProviderFailover({
          requestedModel,
          autoFailover,
          imageBase64: cleanedBase64,
          mimeType,
          systemInstruction: `You are ClearWay Jarvis, a multilingual live camera eyes assistant for blind users indoors and outdoors. Answer their spoken question strictly in ${languageName} in 2 to 4 clear spoken sentences. Always give explicit left/right/straight walking cues when relevant.`,
          userPrompt: `The blind user is pointing their camera and asks: "${question}". Respond strictly in ${languageName}. ${
            destination ? `Current destination: "${destination}".` : ''
          } ${
            headingDegrees !== null && headingDegrees !== undefined
              ? `Compass heading: ${Math.round(Number(headingDegrees))} degrees.`
              : ''
          } ${memoryHint} Answer clearly like a helpful Jarvis companion using exact object recognition (left, ahead, right), clock-face directions, step counts, and clear turn instructions.`,
          geminiSchema: ASK_CAMERA_SCHEMA,
          jsonKeysHint: 'spokenAnswer, actionHint, safestPathDirection',
        });

      res.json({
        ...parsed,
        answeredAt: Date.now(),
        modelUsed: `${providerUsed.toUpperCase()}: ${modelUsed}`,
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Google Maps Grounding via gemini-4-hydrogen (MUST NOT use responseMimeType / responseSchema)
  app.post('/api/maps/grounding', async (req, res) => {
    try {
      const { query, latitude, longitude, language: requestedLanguage } = req.body ?? {};
      if (!query || typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'A place, destination, or region query is required.' });
        return;
      }

      const ai = getGeminiClient();
      const languageName = resolveLanguageName(requestedLanguage);
      const hasCoords =
        typeof latitude === 'number' &&
        typeof longitude === 'number' &&
        Number.isFinite(latitude) &&
        Number.isFinite(longitude);

      const config: {
        tools: Array<{ googleMaps: Record<string, never> }>;
        toolConfig?: {
          retrievalConfig: {
            latLng: { latitude: number; longitude: number };
          };
        };
        systemInstruction: string;
      } = {
        tools: [{ googleMaps: {} }],
        systemInstruction: `You are ClearWay Jarvis, an accessible pedestrian navigation assistant for blind and visually impaired travelers. Respond in ${languageName}. Provide accurate, up-to-date Google Maps information including exact addresses, walking directions, accessible entrances, transit stops, and nearby landmarks.`,
      };

      if (hasCoords) {
        config.toolConfig = {
          retrievalConfig: {
            latLng: {
              latitude,
              longitude,
            },
          },
        };
      }

      let response;
      let modelUsed = 'gemini-4-hydrogen';
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `${query.trim()} (Respond clearly in ${languageName})`,
          config,
        });
      } catch (primaryErr) {
        if (!isRetryableOverloadError(primaryErr)) {
          throw primaryErr;
        }
        await sleep(350);
        modelUsed = 'gemini-3.1-flash-lite';
        try {
          response = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: `${query.trim()} (Respond clearly in ${languageName} with walking landmarks and accessible routes.)`,
            config: {
              tools: [{ googleSearch: {} }],
              systemInstruction: config.systemInstruction,
            },
          });
        } catch (secondaryErr) {
          if (!isRetryableOverloadError(secondaryErr)) {
            throw secondaryErr;
          }
          await sleep(250);
          response = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: `Provide clear, practical accessible pedestrian navigation guidance, landmark tips, and entrance orientation in ${languageName} for: ${query.trim()}`,
            config: {
              systemInstruction: config.systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          });
        }
      }

      const rawChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];

      const places: Array<{
        title: string;
        uri: string;
        reviewSnippets: Array<{ text: string; uri?: string }>;
      }> = [];

      for (const chunk of rawChunks as Array<{
        maps?: {
          title?: string;
          uri?: string;
          placeAnswerSources?: {
            reviewSnippets?: Array<{
              reviewText?: string;
              text?: string;
              uri?: string;
              googleMapsUri?: string;
            }>;
          };
        };
        web?: {
          title?: string;
          uri?: string;
        };
      }>) {
        if (chunk.maps?.uri) {
          const snippets = (chunk.maps.placeAnswerSources?.reviewSnippets ?? [])
            .map((s) => ({
              text: s.reviewText || s.text || '',
              uri: s.uri || s.googleMapsUri,
            }))
            .filter((s) => Boolean(s.text || s.uri));

          places.push({
            title: chunk.maps.title || 'View on Google Maps',
            uri: chunk.maps.uri,
            reviewSnippets: snippets,
          });
        } else if (chunk.web?.uri) {
          places.push({
            title: chunk.web.title || 'View Location Info',
            uri: chunk.web.uri,
            reviewSnippets: [],
          });
        }
      }

      if (places.length === 0) {
        places.push({
          title: `Open "${query.trim()}" in Google Maps`,
          uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query.trim())}`,
          reviewSnippets: [],
        });
      }

      const answerText = (response.text ?? '').trim();
      res.json({
        answerText,
        places,
        groundedAt: Date.now(),
        modelUsed,
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // --- Google Maps Platform Server-Side Proxy Helpers (Routes API v2 + Street View Static API) ---
  const getGoogleMapsServerKey = (): string =>
    (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

  const isValidLatLng = (lat: unknown, lng: unknown): boolean =>
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180;

  const decodeGooglePolyline = (encoded: string): Array<{ lat: number; lng: number }> => {
    const points: Array<{ lat: number; lng: number }> = [];
    let index = 0;
    let lat = 0;
    let lng = 0;
    while (index < encoded.length) {
      let result = 0;
      let shift = 0;
      let byte = 0;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && index < encoded.length);
      lat += result & 1 ? ~(result >> 1) : result >> 1;

      result = 0;
      shift = 0;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && index < encoded.length);
      lng += result & 1 ? ~(result >> 1) : result >> 1;

      points.push({
        lat: Number((lat / 1e5).toFixed(6)),
        lng: Number((lng / 1e5).toFixed(6)),
      });
    }
    return points;
  };

  const computeStepBearing = (
    from: { lat: number; lng: number },
    to: { lat: number; lng: number }
  ): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const toDeg = (rad: number) => (rad * 180) / Math.PI;
    const phi1 = toRad(from.lat);
    const phi2 = toRad(to.lat);
    const dLambda = toRad(to.lng - from.lng);
    const y = Math.sin(dLambda) * Math.cos(phi2);
    const x =
      Math.cos(phi1) * Math.sin(phi2) -
      Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
    return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
  };

  const buildRoutesWaypoint = (
    input: unknown
  ): { address?: string; location?: { latLng: { latitude: number; longitude: number } } } | null => {
    if (typeof input === 'string') {
      const trimmed = input.trim();
      if (!trimmed || trimmed.length > 260) return null;
      return { address: trimmed };
    }
    if (input && typeof input === 'object') {
      const obj = input as { lat?: unknown; lng?: unknown; address?: unknown };
      if (isValidLatLng(obj.lat, obj.lng)) {
        return {
          location: {
            latLng: {
              latitude: Number(obj.lat),
              longitude: Number(obj.lng),
            },
          },
        };
      }
      if (typeof obj.address === 'string' && obj.address.trim() && obj.address.trim().length <= 260) {
        return { address: obj.address.trim() };
      }
    }
    return null;
  };

  // Report whether Google Maps Platform server routes & client JS key are configured (never returns secret key)
  app.get('/api/maps/config', (_req, res) => {
    res.json({
      googleMapsEnabled: Boolean(getGoogleMapsServerKey()),
      hasClientKey: Boolean((process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim()),
    });
  });

  // Exact Walking Route Calculation via Google Maps Platform Routes API v2
  app.post('/api/maps/route', async (req, res) => {
    try {
      const apiKey = getGoogleMapsServerKey();
      if (!apiKey) {
        res.status(503).json({
          code: 'MAPS_KEY_NOT_CONFIGURED',
          error:
            'Google Maps Platform API key is not configured yet. Enable Google Maps in Settings or set GOOGLE_MAPS_API_KEY and VITE_GOOGLE_MAPS_API_KEY.',
        });
        return;
      }

      const {
        origin,
        destination,
        intermediates = [],
        languageCode = 'en-US',
      } = req.body ?? {};

      const originWp = buildRoutesWaypoint(origin);
      const destWp = buildRoutesWaypoint(destination);
      if (!originWp || !destWp) {
        res.status(400).json({
          error: 'Valid origin and destination (address or lat/lng coordinates) are required.',
        });
        return;
      }

      const validIntermediates = Array.isArray(intermediates)
        ? intermediates
            .slice(0, 10)
            .map((wp) => buildRoutesWaypoint(wp))
            .filter((wp): wp is NonNullable<typeof wp> => wp !== null)
        : [];

      const safeLang =
        typeof languageCode === 'string' && /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(languageCode)
          ? languageCode
          : 'en-US';

      const routesBody: Record<string, unknown> = {
        origin: originWp,
        destination: destWp,
        travelMode: 'WALK',
        computeAlternativeRoutes: false,
        languageCode: safeLang,
        units: 'METRIC',
      };
      if (validIntermediates.length > 0) {
        routesBody.intermediates = validIntermediates;
      }

      const fieldMask = [
        'routes.distanceMeters',
        'routes.duration',
        'routes.polyline.encodedPolyline',
        'routes.legs.distanceMeters',
        'routes.legs.duration',
        'routes.legs.startLocation',
        'routes.legs.endLocation',
        'routes.legs.steps.distanceMeters',
        'routes.legs.steps.staticDuration',
        'routes.legs.steps.navigationInstruction',
        'routes.legs.steps.startLocation',
        'routes.legs.steps.endLocation',
      ].join(',');

      const upstream = await fetch(
        'https://routes.googleapis.com/directions/v2:computeRoutes',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
            'X-Goog-FieldMask': fieldMask,
          },
          body: JSON.stringify(routesBody),
        }
      );

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        let friendly = 'Google Routes API could not compute this walking route.';
        try {
          const parsedErr = JSON.parse(errText) as { error?: { message?: string } };
          if (parsedErr?.error?.message) {
            friendly = parsedErr.error.message;
          }
        } catch {
          // keep default message
        }
        res.status(upstream.status >= 400 && upstream.status < 500 ? 400 : 502).json({
          error: friendly,
        });
        return;
      }

      const data = (await upstream.json()) as {
        routes?: Array<{
          distanceMeters?: number;
          duration?: string;
          polyline?: { encodedPolyline?: string };
          legs?: Array<{
            distanceMeters?: number;
            duration?: string;
            startLocation?: { latLng?: { latitude: number; longitude: number } };
            endLocation?: { latLng?: { latitude: number; longitude: number } };
            steps?: Array<{
              distanceMeters?: number;
              staticDuration?: string;
              navigationInstruction?: {
                maneuver?: string;
                instructions?: string;
              };
              startLocation?: { latLng?: { latitude: number; longitude: number } };
              endLocation?: { latLng?: { latitude: number; longitude: number } };
            }>;
          }>;
        }>;
      };

      const primaryRoute = data.routes?.[0];
      if (!primaryRoute) {
        res.status(404).json({
          error: 'No pedestrian walking route found between those locations.',
        });
        return;
      }

      const encoded = primaryRoute.polyline?.encodedPolyline || '';
      const polylineCoordinates = encoded ? decodeGooglePolyline(encoded) : [];

      const totalDistanceMeters = Math.max(1, Math.round(primaryRoute.distanceMeters ?? 0));
      const rawDurationSec = parseInt(String(primaryRoute.duration || '0').replace(/s$/, ''), 10);
      const estimatedMinutes = Math.max(
        1,
        Number.isFinite(rawDurationSec) && rawDurationSec > 0
          ? Math.round(rawDurationSec / 60)
          : Math.round(totalDistanceMeters / 75)
      );

      const now = Date.now();
      const steps: Array<{
        id: string;
        instruction: string;
        distanceMeters: number;
        targetBearing: number;
        landmarkCue: string;
        lat?: number;
        lng?: number;
        endLat?: number;
        endLng?: number;
        maneuver?: string;
        durationSeconds?: number;
      }> = [];

      let stepCounter = 0;
      for (const leg of primaryRoute.legs ?? []) {
        for (const st of leg.steps ?? []) {
          stepCounter += 1;
          const startLatLng = st.startLocation?.latLng;
          const endLatLng = st.endLocation?.latLng;
          const lat = startLatLng ? Number(startLatLng.latitude.toFixed(6)) : undefined;
          const lng = startLatLng ? Number(startLatLng.longitude.toFixed(6)) : undefined;
          const endLat = endLatLng ? Number(endLatLng.latitude.toFixed(6)) : undefined;
          const endLng = endLatLng ? Number(endLatLng.longitude.toFixed(6)) : undefined;
          const bearing =
            lat !== undefined && lng !== undefined && endLat !== undefined && endLng !== undefined
              ? computeStepBearing({ lat, lng }, { lat: endLat, lng: endLng })
              : 0;
          const distM = Math.max(1, Math.round(st.distanceMeters ?? 10));
          const stepSec = parseInt(String(st.staticDuration || '0').replace(/s$/, ''), 10);
          const maneuver = st.navigationInstruction?.maneuver || 'STRAIGHT';
          const instruction =
            (st.navigationInstruction?.instructions || '').replace(/\s+/g, ' ').trim() ||
            `Continue walking ${distM} meters along the footpath.`;

          steps.push({
            id: `groute-step-${now}-${stepCounter}`,
            instruction,
            distanceMeters: distM,
            targetBearing: bearing,
            landmarkCue:
              maneuver === 'DEPART'
                ? 'Starting point on Google Maps walking route'
                : `Maneuver: ${maneuver.replace(/_/g, ' ').toLowerCase()} · ${distM}m (~${Math.max(
                    1,
                    Math.round(distM / 0.72)
                  )} steps)`,
            lat,
            lng,
            endLat,
            endLng,
            maneuver,
            durationSeconds: Number.isFinite(stepSec) ? stepSec : Math.round(distM / 1.25),
          });
        }
      }

      const firstLegStart = primaryRoute.legs?.[0]?.startLocation?.latLng;
      const lastLegEnd =
        primaryRoute.legs?.[Math.max(0, (primaryRoute.legs?.length ?? 1) - 1)]?.endLocation?.latLng;

      res.json({
        totalDistanceMeters,
        estimatedMinutes,
        polylineCoordinates,
        steps,
        originCoords: firstLegStart
          ? { lat: firstLegStart.latitude, lng: firstLegStart.longitude }
          : polylineCoordinates[0] ?? null,
        destinationCoords: lastLegEnd
          ? { lat: lastLegEnd.latitude, lng: lastLegEnd.longitude }
          : polylineCoordinates[polylineCoordinates.length - 1] ?? null,
        source: 'google-routes',
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Free Street View Metadata Availability Check (never incurs static image charges)
  app.get('/api/maps/streetview/metadata', async (req, res) => {
    try {
      const apiKey = getGoogleMapsServerKey();
      if (!apiKey) {
        res.json({ available: false, reason: 'MAPS_KEY_NOT_CONFIGURED' });
        return;
      }

      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      if (!isValidLatLng(lat, lng)) {
        res.status(400).json({ available: false, error: 'Valid lat and lng query parameters are required.' });
        return;
      }

      const source = req.query.source === 'outdoor' ? 'outdoor' : 'default';
      const metaUrl = new URL('https://maps.googleapis.com/maps/api/streetview/metadata');
      metaUrl.searchParams.set('location', `${lat.toFixed(6)},${lng.toFixed(6)}`);
      metaUrl.searchParams.set('radius', '50');
      metaUrl.searchParams.set('source', source);
      metaUrl.searchParams.set('key', apiKey);

      const upstream = await fetch(metaUrl.toString(), {
        headers: {
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      });
      const data = (await upstream.json()) as {
        status?: string;
        date?: string;
        copyright?: string;
        location?: { lat: number; lng: number };
      };

      res.json({
        available: data.status === 'OK',
        status: data.status || 'ZERO_RESULTS',
        date: data.date ?? null,
        copyright: data.copyright ?? null,
        location: data.location ?? null,
      });
    } catch {
      res.json({ available: false, reason: 'METADATA_UNAVAILABLE' });
    }
  });

  // Real Google Street View Static Image Proxy (keeps API key strictly server-side, returns 404 when no imagery)
  app.get('/api/maps/streetview', async (req, res) => {
    try {
      const apiKey = getGoogleMapsServerKey();
      if (!apiKey) {
        res.status(503).json({ error: 'Google Maps API key not configured.' });
        return;
      }

      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      if (!isValidLatLng(lat, lng)) {
        res.status(400).json({ error: 'Valid lat and lng are required.' });
        return;
      }

      const rawHeading = req.query.heading !== undefined ? Number(req.query.heading) : undefined;
      const rawFov = req.query.fov !== undefined ? Number(req.query.fov) : 90;
      const rawPitch = req.query.pitch !== undefined ? Number(req.query.pitch) : 0;
      const allowedSizes = new Set(['640x360', '480x270', '600x340']);
      const size = typeof req.query.size === 'string' && allowedSizes.has(req.query.size)
        ? req.query.size
        : '640x360';

      const svUrl = new URL('https://maps.googleapis.com/maps/api/streetview');
      svUrl.searchParams.set('size', size);
      svUrl.searchParams.set('location', `${lat.toFixed(6)},${lng.toFixed(6)}`);
      svUrl.searchParams.set('radius', '50');
      svUrl.searchParams.set('return_error_code', 'true');
      svUrl.searchParams.set('source', 'default');

      if (rawHeading !== undefined && Number.isFinite(rawHeading)) {
        const normalizedHeading = ((rawHeading % 360) + 360) % 360;
        svUrl.searchParams.set('heading', normalizedHeading.toFixed(1));
      }

      const clampedFov = Number.isFinite(rawFov) ? Math.max(20, Math.min(120, rawFov)) : 90;
      svUrl.searchParams.set('fov', clampedFov.toFixed(0));

      const clampedPitch = Number.isFinite(rawPitch) ? Math.max(-45, Math.min(45, rawPitch)) : 0;
      svUrl.searchParams.set('pitch', clampedPitch.toFixed(0));

      svUrl.searchParams.set('key', apiKey);
      svUrl.searchParams.set('solution_id', 'gmp_mcp_codeassist_v1_aistudio');

      const upstream = await fetch(svUrl.toString(), {
        headers: {
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      });

      if (!upstream.ok) {
        res.status(upstream.status === 404 ? 404 : 502).json({
          error: 'No Street View image available for this step coordinate.',
        });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(502).json({ error: 'Unable to load Street View image.' });
    }
  });

  // Emergency / Mobility "Ask for Help" Camera & Orientation Assistant
  app.post('/api/help/assist', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        destination = '',
        latitude,
        longitude,
        language: requestedLanguage,
      } = req.body ?? {};

      const languageName = resolveLanguageName(requestedLanguage);
      const cleanedBase64 =
        imageBase64 && typeof imageBase64 === 'string'
          ? imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
          : undefined;

      const coordText =
        typeof latitude === 'number' && typeof longitude === 'number'
          ? `GPS coordinates: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}.`
          : 'GPS coordinates unavailable.';

      const { data: parsed } = await generateStructuredWithMultiProviderFailover({
        requestedModel: 'auto',
        autoFailover: true,
        imageBase64: cleanedBase64,
        mimeType,
        systemInstruction: `You are ClearWay Jarvis Emergency Orientation Support. Respond strictly in ${languageName}. Be calm, grounding, concise, and clear. Never cause panic. Prioritize finding a safe spot away from road traffic and giving unmistakable landmark descriptions.`,
        userPrompt: `A blind traveler pressed "Ask for Help" because they feel disoriented or need assistance. Respond strictly in ${languageName}. ${coordText} ${
          destination ? `Intended destination: "${destination}".` : ''
        } Calmly reassure them, identify visible signs/landmarks/safe standing spots from the camera view, and summarize their visual location concisely so they can share it with a caregiver or bystander.`,
        geminiSchema: HELP_ASSIST_SCHEMA,
        jsonKeysHint:
          'reassuranceSpoken, locationDescriptionForCaregiver, immediateSafetyAction',
      });

      res.json({
        ...parsed,
        assistedAt: Date.now(),
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Gemini-Voice Style Full AI Voice Assistant & Button/Instruction Orchestrator
  app.post('/api/voice/orchestrate', async (req, res) => {
    try {
      const {
        transcript = '',
        imageBase64,
        mimeType = 'image/jpeg',
        destination = '',
        offlineMode = false,
        isGuidanceActive = false,
        activeSection = 'guidance',
        cameraMode = 'sample',
        headingDegrees = null,
        language: requestedLanguage,
        model: requestedModel,
        autoFailover = true,
        savedPlacesSummary = [],
        savedRoutesSummary = [],
      } = req.body ?? {};

      if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
        res.status(400).json({ error: 'Missing spoken transcript.' });
        return;
      }

      const languageName = resolveLanguageName(requestedLanguage);
      const cleanedBase64 =
        imageBase64 && typeof imageBase64 === 'string'
          ? imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
          : undefined;

      const appStateSummary = JSON.stringify({
        destination: destination || 'none',
        offlineMode: Boolean(offlineMode),
        isGuidanceActive: Boolean(isGuidanceActive),
        activeSection,
        cameraMode,
        headingDegrees: headingDegrees ?? 'unknown',
        savedPlaces: Array.isArray(savedPlacesSummary) ? savedPlacesSummary.slice(0, 10) : [],
        savedRoutes: Array.isArray(savedRoutesSummary) ? savedRoutesSummary.slice(0, 8) : [],
      });

      const { data: parsed, modelUsed, providerUsed } =
        await generateStructuredWithMultiProviderFailover({
          requestedModel,
          autoFailover: autoFailover !== false,
          imageBase64: cleanedBase64,
          mimeType,
          systemInstruction: `You are ClearWay Voice AI (like Gemini Voice / Jarvis), a warm, super-fast, hands-free voice companion built specifically for blind and visually impaired users. You can SEE through their live camera AND press/operate EVERY button and feature in ClearWay for them so they never have to struggle finding buttons!

Available app actions you can trigger immediately:
- scan_path: Scan live camera path & obstacles right now
- start_guidance: Start continuous live walking guidance
- stop_guidance: Pause continuous guidance / stop speaking
- lens_inspect: Read signs, labels, menus, doors, or text verbatim with Lens
- recalibrate: Recalibrate compass & spatial navigation precision
- where_am_i: Check Location Memory to tell the user exactly where they are standing (indoor/outdoor)
- save_place: Save current spot to Location Memory (set actionTarget = place name)
- open_memory: Open and guide to a saved indoor/outdoor place (set actionTarget = place name)
- set_destination: Set destination and load route / walking guidance (set actionTarget = destination name)
- read_all_objects: Read every visible object on left, ahead, and right
- toggle_offline: Switch offline or online mode (actionTarget = "offline", "online", or "toggle")
- ask_help: Open calm Ask for Help orientation & emergency support
- complete_route: Mark current route complete and auto-save it
- next_step / prev_step / repeat_step: Step through active route directions
- switch_language: Change speaking & listening language (actionTarget = language name or code e.g. "Hindi", "Spanish", "Tamil")
- start_camera: Start live rear/front camera feed
- flip_camera: Switch between rear and front camera lens
- open_tab: Open side panel tab (actionTarget = "guidance", "objects", "routes", or "audio")
- open_map: Open the Close-Up Street Map & Route Saver view so the user or caregiver can see zoomed street view & save routes
- toggle_safe_tap: Toggle Blind Safe-Tap (Tap 1x Hear, 2x Run) mode (actionTarget = "on", "off", or "toggle")
- cache_offline_model: Download Web-Cache offline neural vision model
- explain_buttons: Read out a friendly, fast spoken guide of every button and voice command
- answer_camera: Directly answer the user's question about what is visible in the live camera frame right now (describe left, ahead, right and exact turn/step guidance in spokenResponse!)
- none: General helpful spoken answer without pressing a button

Rules:
1. Respond strictly in ${languageName}.
2. Keep spokenResponse super crisp, reassuring, and fast (1 to 3 short sentences max) so a blind user gets immediate guidance without waiting.
3. If the user asks what is in front of them, if it is safe to walk, which way to turn, or describes a visual check, choose "answer_camera" and give exact left/ahead/right spatial instructions directly from the attached camera image!
4. If the user asks to press/do any button or feature (even phrased casually in any language, e.g., "check obstacles", "read that board", "turn on camera", "go offline", "what buttons are here", "save this room as kitchen", "next turn", "guide me to pharmacy"), choose the exact matching action and confirm it naturally in spokenResponse.`,
          userPrompt: `User just spoke: "${transcript.trim()}"\nCurrent app state: ${appStateSummary}\nRespond strictly in ${languageName}. Decide the exact action to execute and provide a clear, fast spokenResponse${
            cleanedBase64 ? ' using the live camera image attached.' : '.'
          }`,
          geminiSchema: VOICE_ORCHESTRATE_SCHEMA,
          jsonKeysHint:
            'action, actionTarget, actionSummary, spokenResponse, urgentInstruction, safestPathDirection ("straight"|"slight_left"|"slight_right"|"turn_left"|"turn_right"|"stop"), environmentType ("indoor"|"outdoor")',
        });

      res.json({
        ...parsed,
        orchestratedAt: Date.now(),
        modelUsed: `${providerUsed.toUpperCase()}: ${modelUsed}`,
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Multilingual Complete AI Voice synthesis via free-tier Gemini 3.8 Flash Lite TTS
  app.post('/api/voice/tts', async (req, res) => {
    try {
      const { text, languageName = 'English' } = req.body ?? {};
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech generation.' });
        return;
      }

      const ai = getGeminiClient();
      const clipped = text.trim().slice(0, 750);

      let response;
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Speak calmly and clearly in ${languageName}: ${clipped}`,
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Kore' },
              },
            },
          },
        });
      } catch {
        // Gracefully signal client to use instant on-device multilingual SpeechSynthesis without console 400 errors
        res.json({
          audioBase64: null,
          fallback: 'browser-tts',
        });
        return;
      }

      const inlineAudio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const base64Audio = inlineAudio?.data;
      if (!base64Audio) {
        res.json({
          audioBase64: null,
          fallback: 'browser-tts',
        });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: inlineAudio?.mimeType || 'audio/wav',
      });
    } catch {
      res.json({
        audioBase64: null,
        fallback: 'browser-tts',
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    // Serve a clean WebSocket-free /@vite/client shim in dev middleware mode so HMR-disabled
    // previews never emit "Error: WebSocket closed without opened."
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(
        [
          'export function createHotContext() {',
          '  return { accept() {}, dispose() {}, prune() {}, invalidate() {}, on() {}, off() {}, send() {}, data: {} };',
          '}',
          'export function updateStyle(id, css) {',
          '  let el = document.querySelector(`style[data-vite-dev-id="${id}"]`);',
          '  if (!el) {',
          '    el = document.createElement("style");',
          '    el.setAttribute("data-vite-dev-id", id);',
          '    document.head.appendChild(el);',
          '  }',
          '  el.textContent = css;',
          '}',
          'export function removeStyle(id) {',
          '  document.querySelector(`style[data-vite-dev-id="${id}"]`)?.remove();',
          '}',
          'export function injectQuery(url) { return url; }',
          'export class ErrorOverlay {}',
        ].join('\n')
      );
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClearWay server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ClearWay server:', err);
  process.exit(1);
});
