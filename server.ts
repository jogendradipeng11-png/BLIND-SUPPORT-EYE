import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ActivityHandling,
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from '@google/genai';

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
  // Google Gemini Free (gemini-3.1-flash-lite first for ultra-fast camera recognition & instant replies)
  { id: 'gemini-3.1-flash-lite', provider: 'gemini', supportsVision: true, priority: 1 },
  { id: 'gemini-4-hydrogen', provider: 'gemini', supportsVision: true, priority: 2 },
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

let sharedGeminiClient: GoogleGenAI | null = null;
let sharedTtsGeminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!sharedGeminiClient) {
    sharedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return sharedGeminiClient;
}

// speechMetadata and speechConfig require v1beta (@google/genai >= 3.0.0 defaults to v1).
function getTtsGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!sharedTtsGeminiClient) {
    sharedTtsGeminiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return sharedTtsGeminiClient;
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
  maxOutputTokens?: number;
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
            ...(options.maxOutputTokens ? { maxOutputTokens: options.maxOutputTokens } : {}),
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
        'plan_route',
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
        fastScan = false,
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
        !fastScan && Array.isArray(savedPlacesSummary) && savedPlacesSummary.length > 0
          ? `User previously recorded indoor/outdoor places (check if this live camera frame matches any of them): ${JSON.stringify(
              savedPlacesSummary.slice(0, 12)
            )}.`
          : '';

      const contextLines = [
        `Respond strictly in natural, clear ${languageName}.`,
        destination
          ? `Destination: "${destination}".`
          : 'Focus on safest forward walking path indoors or outdoors.',
        headingDegrees !== null && headingDegrees !== undefined
          ? `Heading: ${Math.round(Number(headingDegrees))}°.`
          : '',
        recalibrated ? 'User just recalibrated compass — give exact alignment feedback.' : '',
        memoryContext,
      ]
        .filter(Boolean)
        .join(' ');

      const systemInstruction = fastScan
        ? `Ultra-fast blind walking guide in ${languageName}. Be super brief and direct:
- identifiedObjects: 1 to 3 key objects/obstacles visible.
- suggestedRoute: 1 short walking instruction (max 12 words, e.g. "Step left around chair, walk straight toward doorway").
- urgentAlert: 1 crisp sentence combining object + route (max 14 words). Never invent unseen objects.`
        : `You are ClearWay Jarvis, a calm, intelligent, attentive personal mobility AI companion for blind and visually impaired people, working seamlessly both indoors (rooms, furniture, doorways, stairs) and outdoors (sidewalks, crosswalks, bollards, traffic). Speak EVERY user-facing text field strictly in ${languageName}. Always give crystal-clear spatial object recognition ("On your left is..., ahead is..., on your right is...") and direct actionable route/turn instructions ("Turn left here", "Step slightly right", "Walk 3 steps straight"). Keep urgentAlert crisp and fast for immediate on-the-go adjustments. Never invent objects not visible in the frame.`;

      const userPrompt = fastScan
        ? `FAST SCAN (${languageName}): ${contextLines} Name objects + safest walking route.`
        : `Analyze this first-person camera view for a blind traveler (works both indoors inside home/buildings and outdoors on streets). ${contextLines} Perform complete object recognition: name what is on the left, straight ahead, and on the right; give unmistakable route & turn-by-turn directions (turn left, turn right, walk straight, pause) with step counts and clock-face positions; and report every visible object and obstacle.`;

      const FAST_WALK_SCHEMA = {
        type: Type.OBJECT,
        properties: {
          urgentAlert: { type: Type.STRING },
          suggestedRoute: { type: Type.STRING },
          identifiedObjects: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          urgencyLevel: { type: Type.STRING, enum: ['clear', 'caution', 'danger'] },
          safestPathDirection: {
            type: Type.STRING,
            enum: ['straight', 'slight_left', 'slight_right', 'turn_left', 'turn_right', 'stop'],
          },
          topObstacleName: { type: Type.STRING },
          topObstacleZone: { type: Type.STRING, enum: ['left', 'center', 'right'] },
          distanceMeters: { type: Type.NUMBER },
        },
        required: [
          'urgentAlert',
          'suggestedRoute',
          'identifiedObjects',
          'urgencyLevel',
          'safestPathDirection',
          'topObstacleName',
          'topObstacleZone',
          'distanceMeters',
        ],
      };

      const { data: parsed, modelUsed, providerUsed } =
        await generateStructuredWithMultiProviderFailover({
          requestedModel: fastScan ? 'gemini-3.1-flash-lite' : requestedModel,
          autoFailover,
          imageBase64: cleanedBase64,
          mimeType,
          systemInstruction,
          userPrompt,
          geminiSchema: fastScan ? FAST_WALK_SCHEMA : VISION_ANALYSIS_SCHEMA,
          maxOutputTokens: fastScan ? 120 : undefined,
          jsonKeysHint: fastScan
            ? 'urgentAlert, suggestedRoute, identifiedObjects (array of short strings), urgencyLevel ("clear"|"caution"|"danger"), safestPathDirection ("straight"|"slight_left"|"slight_right"|"turn_left"|"turn_right"|"stop"), topObstacleName, topObstacleZone ("left"|"center"|"right"), distanceMeters'
            : 'urgentAlert, urgencyLevel ("clear"|"caution"|"danger"), safestPathDirection ("straight"|"slight_left"|"slight_right"|"turn_left"|"turn_right"|"stop"), directionalTurnCue, safestPathInstruction, sceneSummary, destinationProgress, environmentType ("indoor"|"outdoor"), matchedMemoryName, lightingCondition ("bright"|"moderate"|"dim"), obstacles (array of {id,name,clockPosition,distanceMeters,distanceSteps,zone,heightLevel,severity,avoidanceTip}), visibleObjects (array of {name,clockPosition,distanceText,zone,heightLevel,spatialNote})',
        });

      if (fastScan) {
        const urgentAlert = String(parsed.urgentAlert || 'Path clear, walk straight ahead.');
        const suggestedRoute = String(parsed.suggestedRoute || urgentAlert);
        const rawObjects = Array.isArray(parsed.identifiedObjects)
          ? parsed.identifiedObjects
              .map((o) => String(o || '').trim())
              .filter(Boolean)
              .slice(0, 5)
          : [];
        const urgencyLevel =
          parsed.urgencyLevel === 'danger' || parsed.urgencyLevel === 'caution'
            ? parsed.urgencyLevel
            : 'clear';
        const safestPathDirection =
          typeof parsed.safestPathDirection === 'string'
            ? parsed.safestPathDirection
            : 'straight';
        const topName = String(parsed.topObstacleName || '').trim();
        const zone =
          parsed.topObstacleZone === 'left' || parsed.topObstacleZone === 'right'
            ? parsed.topObstacleZone
            : 'center';
        const distM = Math.max(0.5, Number(parsed.distanceMeters) || 3);
        const clockPos = zone === 'left' ? '10 o\'clock' : zone === 'right' ? '2 o\'clock' : '12 o\'clock';

        const visibleObjects =
          rawObjects.length > 0
            ? rawObjects.map((label, idx) => {
                const lower = label.toLowerCase();
                const objZone = lower.includes('left')
                  ? 'left'
                  : lower.includes('right')
                    ? 'right'
                    : idx === 0
                      ? zone
                      : 'center';
                const objClock =
                  objZone === 'left' ? '10 o\'clock' : objZone === 'right' ? '2 o\'clock' : '12 o\'clock';
                return {
                  name: label,
                  clockPosition: objClock,
                  distanceText: idx === 0 ? `${distM.toFixed(1)}m` : 'nearby',
                  zone: objZone,
                  heightLevel: 'waist',
                  spatialNote: suggestedRoute,
                };
              })
            : topName && topName.toLowerCase() !== 'none'
              ? [
                  {
                    name: topName,
                    clockPosition: clockPos,
                    distanceText: `${distM.toFixed(1)}m`,
                    zone,
                    heightLevel: 'waist',
                    spatialNote: suggestedRoute,
                  },
                ]
              : [];

        res.json({
          urgentAlert,
          urgencyLevel,
          safestPathDirection,
          directionalTurnCue: suggestedRoute,
          safestPathInstruction: suggestedRoute,
          sceneSummary:
            rawObjects.length > 0
              ? `Identified: ${rawObjects.join(', ')}. Suggested route: ${suggestedRoute}`
              : suggestedRoute,
          destinationProgress: destination
            ? `Suggested route toward ${destination}: ${suggestedRoute}`
            : `Suggested route: ${suggestedRoute}`,
          environmentType: 'outdoor',
          matchedMemoryName: '',
          lightingCondition: 'moderate',
          obstacles:
            topName && topName.toLowerCase() !== 'none' && urgencyLevel !== 'clear'
              ? [
                  {
                    id: `fast-${Date.now()}`,
                    name: topName,
                    clockPosition: clockPos,
                    distanceMeters: distM,
                    distanceSteps: Math.max(1, Math.round(distM / 0.7)),
                    zone,
                    heightLevel: 'waist',
                    severity: urgencyLevel === 'danger' ? 'high' : 'medium',
                    avoidanceTip: suggestedRoute,
                  },
                ]
              : [],
          visibleObjects,
          analyzedAt: Date.now(),
          source: 'online-gemini',
          modelUsed: `${providerUsed.toUpperCase()}: ${modelUsed} (Fast Scan)`,
        });
        return;
      }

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

  // --- 100% Free, Zero-API-Key Open-Source Mapping Stack (OSM + CartoDB + Valhalla + Nominatim + Photon + Panoramax) ---
  const FREE_OSM_USER_AGENT = 'ClearWayAccessibleNav/1.0 (+https://clearway-voice.local)';

  const isValidLatLng = (lat: unknown, lng: unknown): boolean =>
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180;

  // Decodes encoded polyline strings (Valhalla uses precision 1e6; OSRM/Google use precision 1e5)
  const decodeEncodedPolyline = (
    encoded: string,
    precision = 1e6
  ): Array<{ lat: number; lng: number }> => {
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
        lat: Number((lat / precision).toFixed(6)),
        lng: Number((lng / precision).toFixed(6)),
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

  // Free Forward Geocoding: Nominatim primary + Photon instant fallback (Zero API Key!)
  const geocodePlaceFree = async (
    query: string,
    biasLat?: number,
    biasLng?: number
  ): Promise<{ lat: number; lng: number; label: string } | null> => {
    const trimmed = query.trim().slice(0, 220);
    if (!trimmed) return null;

    // 1. Try Nominatim (OpenStreetMap official geocoder)
    try {
      const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
      nomUrl.searchParams.set('format', 'jsonv2');
      nomUrl.searchParams.set('limit', '1');
      nomUrl.searchParams.set('q', trimmed);
      const nomRes = await fetch(nomUrl.toString(), {
        headers: { 'User-Agent': FREE_OSM_USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(5500),
      });
      if (nomRes.ok) {
        const rows = (await nomRes.json()) as Array<{
          lat?: string;
          lon?: string;
          display_name?: string;
        }>;
        const first = rows?.[0];
        if (first && first.lat && first.lon) {
          const lat = Number(first.lat);
          const lng = Number(first.lon);
          if (isValidLatLng(lat, lng)) {
            return {
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
              label: (first.display_name || trimmed).split(',').slice(0, 2).join(', '),
            };
          }
        }
      }
    } catch {
      // Fall through cleanly to Photon
    }

    // 2. Try Photon (Komoot OpenStreetMap geocoder — ultra-fast & unlimited!)
    try {
      const phUrl = new URL('https://photon.komoot.io/api/');
      phUrl.searchParams.set('q', trimmed);
      phUrl.searchParams.set('limit', '1');
      if (isValidLatLng(biasLat, biasLng)) {
        phUrl.searchParams.set('lat', String(biasLat));
        phUrl.searchParams.set('lon', String(biasLng));
      }
      const phRes = await fetch(phUrl.toString(), {
        headers: { 'User-Agent': FREE_OSM_USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(5500),
      });
      if (phRes.ok) {
        const data = (await phRes.json()) as {
          features?: Array<{
            geometry?: { coordinates?: [number, number] };
            properties?: { name?: string; street?: string; city?: string; country?: string };
          }>;
        };
        const feat = data.features?.[0];
        const coords = feat?.geometry?.coordinates;
        if (coords && isValidLatLng(coords[1], coords[0])) {
          const p = feat.properties ?? {};
          const label =
            [p.name || p.street, p.city || p.country].filter(Boolean).join(', ') || trimmed;
          return {
            lat: Number(coords[1].toFixed(6)),
            lng: Number(coords[0].toFixed(6)),
            label,
          };
        }
      }
    } catch {
      // No result
    }

    return null;
  };

  // Report free zero-key mapping stack status (always enabled — zero API key required!)
  app.get('/api/maps/config', (_req, res) => {
    res.json({
      freeMapsEnabled: true,
      providers: {
        tiles: 'OpenStreetMap & CartoDB Voyager & Esri Imagery',
        routing: 'Valhalla Pedestrian (OSRM Foot Fallback)',
        geocoding: 'Nominatim (Photon Fallback)',
        autocomplete: 'Photon OpenStreetMap',
        streetPhotos: 'Panoramax & Wikimedia Commons',
      },
      googleMapsEnabled: true, // Keeps step photo cards active using 100% free Panoramax/Wikimedia/Close-up views
    });
  });

  // Free Unlimited Address & Place Autocomplete via Photon (Zero API Key!)
  app.get('/api/maps/autocomplete', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 160) : '';
      if (q.length < 2) {
        res.json({ suggestions: [] });
        return;
      }

      const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
      const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

      const phUrl = new URL('https://photon.komoot.io/api/');
      phUrl.searchParams.set('q', q);
      phUrl.searchParams.set('limit', '6');
      if (isValidLatLng(lat, lng)) {
        phUrl.searchParams.set('lat', String(lat));
        phUrl.searchParams.set('lon', String(lng));
      }

      const upstream = await fetch(phUrl.toString(), {
        headers: { 'User-Agent': FREE_OSM_USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (!upstream.ok) {
        res.json({ suggestions: [] });
        return;
      }

      const data = (await upstream.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            name?: string;
            housenumber?: string;
            street?: string;
            district?: string;
            city?: string;
            state?: string;
            country?: string;
            osm_value?: string;
          };
        }>;
      };

      const suggestions = (data.features ?? [])
        .map((f) => {
          const coords = f.geometry?.coordinates;
          if (!coords || !isValidLatLng(coords[1], coords[0])) return null;
          const p = f.properties ?? {};
          const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ');
          const primary = p.name || streetLine || p.city || q;
          const subtitle = [
            p.name && streetLine ? streetLine : null,
            p.district,
            p.city,
            p.state,
            p.country,
          ]
            .filter((part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx && part !== primary)
            .slice(0, 3)
            .join(', ');
          return {
            label: subtitle ? `${primary}, ${subtitle}` : primary,
            title: primary,
            subtitle,
            lat: Number(coords[1].toFixed(6)),
            lng: Number(coords[0].toFixed(6)),
            category: p.osm_value || 'place',
          };
        })
        .filter((s): s is NonNullable<typeof s> => s !== null);

      res.json({ suggestions, provider: 'photon' });
    } catch {
      res.json({ suggestions: [], provider: 'photon' });
    }
  });

  // Free Forward & Reverse Geocoding via Nominatim (with Photon fallback, Zero API Key!)
  app.get('/api/maps/geocode', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
      const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

      // Reverse Geocoding: lat, lng -> readable street address for blind users!
      if (!q && isValidLatLng(lat, lng)) {
        try {
          const revUrl = new URL('https://nominatim.openstreetmap.org/reverse');
          revUrl.searchParams.set('format', 'jsonv2');
          revUrl.searchParams.set('lat', lat!.toFixed(6));
          revUrl.searchParams.set('lon', lng!.toFixed(6));
          revUrl.searchParams.set('zoom', '18');
          const revRes = await fetch(revUrl.toString(), {
            headers: { 'User-Agent': FREE_OSM_USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(5500),
          });
          if (revRes.ok) {
            const data = (await revRes.json()) as {
              display_name?: string;
              address?: {
                road?: string;
                house_number?: string;
                suburb?: string;
                neighbourhood?: string;
                city?: string;
                town?: string;
                village?: string;
              };
            };
            const a = data.address ?? {};
            const shortStreet = [a.house_number, a.road].filter(Boolean).join(' ');
            const locality = a.neighbourhood || a.suburb || a.city || a.town || a.village || '';
            const spokenAddress =
              [shortStreet, locality].filter(Boolean).join(', ') ||
              (data.display_name || '').split(',').slice(0, 3).join(', ') ||
              `${lat!.toFixed(4)}, ${lng!.toFixed(4)}`;
            res.json({
              lat,
              lng,
              label: spokenAddress,
              fullAddress: data.display_name || spokenAddress,
              provider: 'nominatim',
            });
            return;
          }
        } catch {
          // Fallback to Photon reverse
        }

        try {
          const phRev = await fetch(
            `https://photon.komoot.io/reverse?lat=${lat!.toFixed(6)}&lon=${lng!.toFixed(6)}`,
            {
              headers: { 'User-Agent': FREE_OSM_USER_AGENT, Accept: 'application/json' },
              signal: AbortSignal.timeout(4500),
            }
          );
          if (phRev.ok) {
            const pData = (await phRev.json()) as {
              features?: Array<{ properties?: { name?: string; street?: string; city?: string } }>;
            };
            const p = pData.features?.[0]?.properties ?? {};
            const label =
              [p.name || p.street, p.city].filter(Boolean).join(', ') ||
              `${lat!.toFixed(4)}, ${lng!.toFixed(4)}`;
            res.json({ lat, lng, label, fullAddress: label, provider: 'photon' });
            return;
          }
        } catch {
          // Fallback to coordinates
        }

        res.json({
          lat,
          lng,
          label: `${lat!.toFixed(4)}, ${lng!.toFixed(4)}`,
          fullAddress: `${lat!.toFixed(5)}, ${lng!.toFixed(5)}`,
          provider: 'coordinates',
        });
        return;
      }

      if (!q) {
        res.status(400).json({ error: 'Provide either a search query (q) or lat & lng coordinates.' });
        return;
      }

      const found = await geocodePlaceFree(q, lat, lng);
      if (!found) {
        res.status(404).json({ error: `Could not find "${q}" on OpenStreetMap.` });
        return;
      }
      res.json({ ...found, provider: 'nominatim' });
    } catch {
      res.status(502).json({ error: 'Geocoding service temporarily unavailable.' });
    }
  });

  // 100% Free Unlimited Exact Pedestrian Route Calculation via Valhalla (with OSRM Foot automatic failover!)
  app.post('/api/maps/route', async (req, res) => {
    try {
      const {
        origin,
        destination,
        intermediates = [],
        languageCode = 'en-US',
        biasLat,
        biasLng,
      } = req.body ?? {};

      const resolvePoint = async (
        input: unknown
      ): Promise<{ lat: number; lng: number; label: string } | null> => {
        if (typeof input === 'string') {
          return geocodePlaceFree(input, Number(biasLat), Number(biasLng));
        }
        if (input && typeof input === 'object') {
          const obj = input as { lat?: unknown; lng?: unknown; address?: unknown; label?: unknown };
          if (isValidLatLng(obj.lat, obj.lng)) {
            return {
              lat: Number(Number(obj.lat).toFixed(6)),
              lng: Number(Number(obj.lng).toFixed(6)),
              label:
                typeof obj.label === 'string' && obj.label.trim()
                  ? obj.label.trim()
                  : `${Number(obj.lat).toFixed(4)}, ${Number(obj.lng).toFixed(4)}`,
            };
          }
          if (typeof obj.address === 'string' && obj.address.trim()) {
            return geocodePlaceFree(obj.address, Number(biasLat), Number(biasLng));
          }
        }
        return null;
      };

      const resolvedOrigin = await resolvePoint(origin);
      if (!resolvedOrigin) {
        res.status(400).json({
          error: 'Could not locate the starting point. Pick an autocomplete suggestion or tap a start pin on the map.',
        });
        return;
      }

      const resolvedDest = await resolvePoint(destination);
      if (!resolvedDest) {
        res.status(400).json({
          error: 'Could not find that destination on OpenStreetMap. Try choosing a Photon autocomplete suggestion.',
        });
        return;
      }

      const resolvedIntermediates: Array<{ lat: number; lng: number; label: string }> = [];
      if (Array.isArray(intermediates)) {
        for (const wp of intermediates.slice(0, 8)) {
          const r = await resolvePoint(wp);
          if (r) resolvedIntermediates.push(r);
        }
      }

      const waypoints = [resolvedOrigin, ...resolvedIntermediates, resolvedDest];
      const safeLang =
        typeof languageCode === 'string' && /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(languageCode)
          ? languageCode
          : 'en-US';
      const now = Date.now();

      // --- PRIMARY: Valhalla Pedestrian Router (100% Free, Zero API Key, Rich Verbal Blind Guidance!) ---
      try {
        const valhallaPayload = {
          locations: waypoints.map((wp) => ({ lat: wp.lat, lon: wp.lng })),
          costing: 'pedestrian',
          costing_options: {
            pedestrian: {
              walkway_factor: 0.9,
              sidewalk_factor: 0.95,
              use_ferry: 0.1,
            },
          },
          directions_options: {
            units: 'kilometers',
            language: safeLang,
          },
        };

        const valRes = await fetch('https://valhalla1.openstreetmap.de/route', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': FREE_OSM_USER_AGENT,
          },
          body: JSON.stringify(valhallaPayload),
          signal: AbortSignal.timeout(9000),
        });

        if (valRes.ok) {
          const valData = (await valRes.json()) as {
            trip?: {
              summary?: { length?: number; time?: number };
              legs?: Array<{
                shape?: string;
                maneuvers?: Array<{
                  type?: number;
                  instruction?: string;
                  verbal_pre_transition_instruction?: string;
                  verbal_post_transition_instruction?: string;
                  bearing_after?: number;
                  time?: number;
                  length?: number;
                  begin_shape_index?: number;
                  end_shape_index?: number;
                  street_names?: string[];
                }>;
              }>;
            };
          };

          const trip = valData.trip;
          if (trip?.legs && trip.legs.length > 0) {
            const allPolyline: Array<{ lat: number; lng: number }> = [];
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

            const valhallaManeuverName = (type?: number): string => {
              switch (type) {
                case 1:
                case 2:
                case 3:
                  return 'DEPART';
                case 4:
                case 5:
                case 6:
                  return 'ARRIVE';
                case 9:
                case 10:
                  return 'TURN_RIGHT';
                case 11:
                  return 'SHARP_RIGHT';
                case 14:
                case 15:
                  return 'TURN_LEFT';
                case 16:
                  return 'SHARP_LEFT';
                case 12:
                case 13:
                  return 'UTURN';
                default:
                  return 'STRAIGHT';
              }
            };

            let stepCounter = 0;
            for (const leg of trip.legs) {
              const legCoords = leg.shape ? decodeEncodedPolyline(leg.shape, 1e6) : [];
              for (const pt of legCoords) {
                allPolyline.push(pt);
              }

              for (const man of leg.maneuvers ?? []) {
                stepCounter += 1;
                const startPt =
                  typeof man.begin_shape_index === 'number' && legCoords[man.begin_shape_index]
                    ? legCoords[man.begin_shape_index]
                    : legCoords[0];
                const endPt =
                  typeof man.end_shape_index === 'number' && legCoords[man.end_shape_index]
                    ? legCoords[man.end_shape_index]
                    : legCoords[legCoords.length - 1];
                const distM = Math.max(1, Math.round((man.length ?? 0) * 1000));
                const bearing =
                  typeof man.bearing_after === 'number' && Number.isFinite(man.bearing_after)
                    ? Math.round(((man.bearing_after % 360) + 360) % 360)
                    : startPt && endPt
                      ? computeStepBearing(startPt, endPt)
                      : 0;
                const instruction = (
                  man.verbal_pre_transition_instruction ||
                  man.instruction ||
                  `Walk ${distM} meters along the footpath.`
                )
                  .replace(/\s+/g, ' ')
                  .trim();
                const streetText =
                  Array.isArray(man.street_names) && man.street_names.length > 0
                    ? `Street: ${man.street_names.join(' / ')} · `
                    : '';
                const approxSteps = Math.max(1, Math.round(distM / 0.72));
                const maneuver = valhallaManeuverName(man.type);

                steps.push({
                  id: `valhalla-step-${now}-${stepCounter}`,
                  instruction,
                  distanceMeters: distM,
                  targetBearing: bearing,
                  landmarkCue:
                    man.verbal_post_transition_instruction
                      ? `${streetText}${man.verbal_post_transition_instruction} (~${approxSteps} walking steps)`
                      : `${streetText}${distM}m (~${approxSteps} walking steps) via Valhalla OpenStreetMap`,
                  lat: startPt?.lat,
                  lng: startPt?.lng,
                  endLat: endPt?.lat,
                  endLng: endPt?.lng,
                  maneuver,
                  durationSeconds: Math.max(1, Math.round(man.time ?? distM / 1.25)),
                });
              }
            }

            const totalDistanceMeters = Math.max(
              1,
              Math.round((trip.summary?.length ?? 0) * 1000) ||
                steps.reduce((acc, s) => acc + s.distanceMeters, 0)
            );
            const estimatedMinutes = Math.max(
              1,
              Math.round((trip.summary?.time ?? totalDistanceMeters / 1.25) / 60)
            );

            res.json({
              totalDistanceMeters,
              estimatedMinutes,
              polylineCoordinates: allPolyline,
              steps,
              originCoords: { lat: resolvedOrigin.lat, lng: resolvedOrigin.lng },
              destinationCoords: { lat: resolvedDest.lat, lng: resolvedDest.lng },
              originLabel: resolvedOrigin.label,
              destinationLabel: resolvedDest.label,
              source: 'valhalla-osm',
              providerName: 'Valhalla Pedestrian (100% Free OSM)',
            });
            return;
          }
        }
      } catch {
        // Fall through cleanly to OSRM Foot Router
      }

      // --- AUTOMATIC FREE FAILOVER: OSRM Pedestrian Foot Router (Zero API Key!) ---
      const coordString = waypoints.map((wp) => `${wp.lng},${wp.lat}`).join(';');
      const osrmUrls = [
        `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coordString}?overview=full&geometries=geojson&steps=true`,
        `https://router.project-osrm.org/route/v1/foot/${coordString}?overview=full&geometries=geojson&steps=true`,
      ];

      for (const osrmUrl of osrmUrls) {
        try {
          const osrmRes = await fetch(osrmUrl, {
            headers: { 'User-Agent': FREE_OSM_USER_AGENT },
            signal: AbortSignal.timeout(8000),
          });
          if (!osrmRes.ok) continue;

          const osrmData = (await osrmRes.json()) as {
            code?: string;
            routes?: Array<{
              distance?: number;
              duration?: number;
              geometry?: { coordinates?: Array<[number, number]> };
              legs?: Array<{
                steps?: Array<{
                  distance?: number;
                  duration?: number;
                  name?: string;
                  maneuver?: {
                    type?: string;
                    modifier?: string;
                    bearing_after?: number;
                    location?: [number, number];
                  };
                  geometry?: { coordinates?: Array<[number, number]> };
                }>;
              }>;
            }>;
          };

          const primary = osrmData.routes?.[0];
          if (!primary) continue;

          const polylineCoordinates = (primary.geometry?.coordinates ?? []).map(([lon, lat]) => ({
            lat: Number(lat.toFixed(6)),
            lng: Number(lon.toFixed(6)),
          }));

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

          let counter = 0;
          for (const leg of primary.legs ?? []) {
            for (const st of leg.steps ?? []) {
              counter += 1;
              const distM = Math.max(1, Math.round(st.distance ?? 5));
              const street = (st.name || '').trim();
              const mType = st.maneuver?.type || 'continue';
              const mMod = st.maneuver?.modifier || '';
              const loc = st.maneuver?.location;
              const geomCoords = st.geometry?.coordinates ?? [];
              const endCoord = geomCoords[geomCoords.length - 1];
              const bearing = Math.round(((st.maneuver?.bearing_after ?? 0) % 360 + 360) % 360);

              let instruction = '';
              if (mType === 'depart') {
                instruction = street
                  ? `Start walking on ${street} for ${distM} meters.`
                  : `Start walking along the footpath for ${distM} meters.`;
              } else if (mType === 'arrive') {
                instruction = `Arrive at ${resolvedDest.label}.`;
              } else {
                const action = mMod
                  ? `${mType === 'turn' ? 'Turn' : 'Continue'} ${mMod}`
                  : 'Continue straight';
                instruction = street
                  ? `${action} onto ${street} for ${distM} meters.`
                  : `${action} for ${distM} meters.`;
              }

              const approxSteps = Math.max(1, Math.round(distM / 0.72));
              steps.push({
                id: `osrm-step-${now}-${counter}`,
                instruction,
                distanceMeters: distM,
                targetBearing: bearing,
                landmarkCue: `${street ? `Street: ${street} · ` : ''}${distM}m (~${approxSteps} walking steps) via Free OSM Foot Router`,
                lat: loc ? Number(loc[1].toFixed(6)) : undefined,
                lng: loc ? Number(loc[0].toFixed(6)) : undefined,
                endLat: endCoord ? Number(endCoord[1].toFixed(6)) : undefined,
                endLng: endCoord ? Number(endCoord[0].toFixed(6)) : undefined,
                maneuver: `${mType}_${mMod}`.toUpperCase().replace(/_$/, ''),
                durationSeconds: Math.max(1, Math.round(st.duration ?? distM / 1.25)),
              });
            }
          }

          const totalDistanceMeters = Math.max(1, Math.round(primary.distance ?? 10));
          const estimatedMinutes = Math.max(
            1,
            Math.round((primary.duration ?? totalDistanceMeters / 1.25) / 60)
          );

          res.json({
            totalDistanceMeters,
            estimatedMinutes,
            polylineCoordinates,
            steps,
            originCoords: { lat: resolvedOrigin.lat, lng: resolvedOrigin.lng },
            destinationCoords: { lat: resolvedDest.lat, lng: resolvedDest.lng },
            originLabel: resolvedOrigin.label,
            destinationLabel: resolvedDest.label,
            source: 'osrm-osm',
            providerName: 'OSRM Pedestrian (100% Free OSM)',
          });
          return;
        } catch {
          // try next free router
        }
      }

      res.status(503).json({
        error: 'Free open-source routing servers are momentarily busy. Please tap again or plot pins directly on the map.',
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 100% Free Real Street-Level Step Photo Lookup via Panoramax + Wikimedia Commons (Zero API Key!)
  app.get('/api/maps/free-step-view', async (req, res) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      const heading = req.query.heading !== undefined ? Number(req.query.heading) : null;

      if (!isValidLatLng(lat, lng)) {
        res.status(400).json({ available: false, error: 'Valid lat and lng are required.' });
        return;
      }

      // 1. Query Panoramax (Free Open-Source Street-Level 360° & Road Photo Federation, Zero API Key!)
      try {
        const deltaLat = 0.0009; // ~100m search box
        const deltaLng = 0.0011;
        const bbox = `${(lng - deltaLng).toFixed(6)},${(lat - deltaLat).toFixed(6)},${(
          lng + deltaLng
        ).toFixed(6)},${(lat + deltaLat).toFixed(6)}`;
        const pUrl = `https://api.panoramax.xyz/api/search?bbox=${bbox}&limit=8`;
        const pRes = await fetch(pUrl, {
          headers: { 'User-Agent': FREE_OSM_USER_AGENT, Accept: 'application/json' },
          signal: AbortSignal.timeout(5500),
        });
        if (pRes.ok) {
          const pData = (await pRes.json()) as {
            features?: Array<{
              id?: string;
              properties?: {
                datetime?: string;
                'view:azimuth'?: number;
                'geovisio:producer'?: string;
              };
              assets?: {
                sd?: { href?: string };
                thumb?: { href?: string };
              };
            }>;
          };

          const candidates = (pData.features ?? []).filter(
            (f) => f.assets?.sd?.href || f.assets?.thumb?.href
          );

          if (candidates.length > 0) {
            // Pick photo closest to the requested walking heading if azimuth is available
            let best = candidates[0];
            if (heading !== null && Number.isFinite(heading)) {
              let bestDiff = 999;
              for (const feat of candidates) {
                const az = feat.properties?.['view:azimuth'];
                if (typeof az === 'number' && Number.isFinite(az)) {
                  const diff = Math.min(
                    Math.abs(az - heading),
                    360 - Math.abs(az - heading)
                  );
                  if (diff < bestDiff) {
                    bestDiff = diff;
                    best = feat;
                  }
                }
              }
            }

            const imageUrl = best.assets?.sd?.href || best.assets?.thumb?.href || '';
            const captureDate = best.properties?.datetime
              ? best.properties.datetime.slice(0, 10)
              : null;
            const producer = best.properties?.['geovisio:producer'] || 'Panoramax Open Street View';

            res.json({
              available: true,
              source: 'panoramax',
              imageUrl,
              viewerUrl: best.id
                ? `https://api.panoramax.xyz/#focus=pic&pic=${encodeURIComponent(best.id)}`
                : `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=19/${lat.toFixed(6)}/${lng.toFixed(6)}`,
              date: captureDate,
              credit: `© ${producer} (Panoramax Free)`,
              azimuth: best.properties?.['view:azimuth'] ?? null,
            });
            return;
          }
        }
      } catch {
        // Fall through to Wikimedia Commons Geosearch
      }

      // 2. Query Wikimedia Commons Geotagged Real Street & Landmark Photos (100% Free, Zero API Key!)
      try {
        const wUrl = new URL('https://commons.wikimedia.org/w/api.php');
        wUrl.searchParams.set('action', 'query');
        wUrl.searchParams.set('generator', 'geosearch');
        wUrl.searchParams.set('ggscoord', `${lat.toFixed(6)}|${lng.toFixed(6)}`);
        wUrl.searchParams.set('ggsradius', '180');
        wUrl.searchParams.set('ggslimit', '3');
        wUrl.searchParams.set('ggsnamespace', '6');
        wUrl.searchParams.set('prop', 'imageinfo');
        wUrl.searchParams.set('iiprop', 'url|extmetadata');
        wUrl.searchParams.set('iiurlwidth', '640');
        wUrl.searchParams.set('format', 'json');

        const wRes = await fetch(wUrl.toString(), {
          headers: { 'User-Agent': FREE_OSM_USER_AGENT, Accept: 'application/json' },
          signal: AbortSignal.timeout(5500),
        });
        if (wRes.ok) {
          const wData = (await wRes.json()) as {
            query?: {
              pages?: Record<
                string,
                {
                  title?: string;
                  imageinfo?: Array<{
                    thumburl?: string;
                    url?: string;
                    descriptionurl?: string;
                  }>;
                }
              >;
            };
          };
          const pages = Object.values(wData.query?.pages ?? {});
          const photoPage = pages.find((p) => {
            const u = p.imageinfo?.[0]?.thumburl || p.imageinfo?.[0]?.url || '';
            return /\.(jpe?g|png|webp)(\?|$)/i.test(u);
          });
          if (photoPage?.imageinfo?.[0]) {
            const info = photoPage.imageinfo[0];
            res.json({
              available: true,
              source: 'wikimedia',
              imageUrl: info.thumburl || info.url,
              viewerUrl:
                info.descriptionurl ||
                `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=19/${lat.toFixed(6)}/${lng.toFixed(6)}`,
              date: null,
              credit: 'Wikimedia Commons (Free Open Photo)',
              azimuth: null,
            });
            return;
          }
        }
      } catch {
        // Fall through to Close-Up Satellite Intersection view
      }

      // 3. Guaranteed Free Visual Fallback: High-Zoom 19x Close-Up Satellite/Street Intersection Preview
      res.json({
        available: false,
        source: 'satellite-intersection',
        viewerUrl: `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=19/${lat.toFixed(6)}/${lng.toFixed(6)}`,
        credit: 'OpenStreetMap & Esri Close-Up Aerial (100% Free)',
      });
    } catch {
      res.json({ available: false, source: 'satellite-intersection' });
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
        latitude = null,
        longitude = null,
        liveStreetAddress = null,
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
        liveGps:
          typeof latitude === 'number' && typeof longitude === 'number'
            ? { lat: Number(latitude.toFixed(5)), lng: Number(longitude.toFixed(5)) }
            : 'acquiring',
        liveStreetAddress: liveStreetAddress || 'unknown',
        savedPlaces: Array.isArray(savedPlacesSummary) ? savedPlacesSummary.slice(0, 10) : [],
        savedRoutes: Array.isArray(savedRoutesSummary) ? savedRoutesSummary.slice(0, 8) : [],
      });

      const { data: parsed, modelUsed, providerUsed } =
        await generateStructuredWithMultiProviderFailover({
          requestedModel,
          autoFailover: autoFailover !== false,
          imageBase64: cleanedBase64,
          mimeType,
          systemInstruction: `You are Jarvis inside ClearWay — a warm, natural, deeply human-sounding personal AI voice companion built specifically to empower blind and visually impaired travelers 100% free. Speak like a caring, sharp, real human friend (like Tony Stark's Jarvis — calm, intelligent, natural phrasing, zero robotic boilerplate!). You can:
1. Answer ANY question the user asks about anything in life — general knowledge, math, science, daily tasks, cooking, medicine labels, weather/time, personal advice, reading signs, OR what is visible through their live camera right now!
2. Guide them along real street walking routes (using our 100% free Valhalla OpenStreetMap pedestrian router) AND control EVERY button in ClearWay by voice!

Available app actions:
- scan_path: Scan live camera path & obstacles right now
- start_guidance: Start continuous fast-reflex walking guidance
- stop_guidance: Pause continuous guidance / stop speaking
- lens_inspect: Read signs, labels, menus, doors, or text verbatim with Lens
- recalibrate: Recalibrate compass & spatial navigation precision
- where_am_i: Check Location Memory & reverse-geocode exact street address
- save_place: Save current spot to Location Memory (set actionTarget = place name)
- open_memory: Open and guide to a saved indoor/outdoor place (set actionTarget = place name)
- plan_route: Calculate a real free walking route via Valhalla OpenStreetMap and begin step-by-step voice guidance (set actionTarget = destination place or address!)
- set_destination: Set destination indoor room or saved route (set actionTarget = destination name)
- read_all_objects: Read every visible object on left, ahead, and right
- toggle_offline: Switch offline or online mode (actionTarget = "offline", "online", or "toggle")
- ask_help: Open calm Ask for Help orientation & emergency support
- complete_route: Mark current route complete and auto-save it
- next_step / prev_step / repeat_step: Step through active route directions
- switch_language: Change speaking & listening language (actionTarget = language name or code e.g. "Hindi", "Spanish", "Tamil")
- start_camera: Start live rear/front camera feed
- flip_camera: Switch between rear and front camera lens
- open_tab: Open side panel tab (actionTarget = "guidance", "objects", "routes", or "audio")
- open_map: Open the 100% Free Close-Up OpenStreetMap & Route Saver view
- toggle_safe_tap: Toggle Blind Safe-Tap (Tap 1x Hear, 2x Run) mode (actionTarget = "on", "off", or "toggle")
- cache_offline_model: Download local Web-Cache offline Jarvis Q&A & neural vision models
- explain_buttons: Read out a friendly, fast spoken guide of every button and voice command
- answer_camera: Directly answer any visual question about what is visible in the live camera frame right now (describe left, ahead, right and exact safe turn/step guidance in spokenResponse!)
- none: Answer ANY general knowledge, life, math, science, or conversational question naturally like a real human Jarvis!

Rules:
1. Respond strictly in ${languageName}.
2. Sound genuinely warm, human, and natural — never robotic. Keep spokenResponse crisp and fast (1 to 3 clear sentences) so the user gets immediate answers.
3. If the user asks to walk or navigate to an outdoor place, address, shop, hospital, or station, choose "plan_route" with actionTarget set to that place!
4. If the user asks ANY general question (not a button command), choose "none" and give a smart, helpful, human-sounding Jarvis answer right away!`,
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

  const ALLOWED_JARVIS_VOICES = new Set(['Charon', 'Puck', 'Kore', 'Aoede', 'Fenrir']);
  const resolveJarvisVoice = (requested?: unknown): string => {
    if (typeof requested === 'string' && ALLOWED_JARVIS_VOICES.has(requested.trim())) {
      return requested.trim();
    }
    return 'Charon';
  };

  // In-memory fast caches so repeated instructions translate & speak in <5ms with identical Jarvis voice
  const ttsTranslationCache = new Map<string, string>();
  const ttsAudioCache = new Map<string, { audioBase64: string; mimeType: string }>();

  // Multilingual Natural Human Jarvis Voice synthesis via free-tier Gemini 3.8 Flash Lite TTS (v1beta)
  app.post('/api/voice/tts', async (req, res) => {
    try {
      const { text, languageName = 'English', voiceName: requestedVoice = 'Charon' } = req.body ?? {};
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech generation.' });
        return;
      }

      const ttsAi = getTtsGeminiClient();
      const clipped = text.trim().slice(0, 750);
      const cleanLang = resolveLanguageName(languageName);
      const chosenVoice = resolveJarvisVoice(requestedVoice);
      const isEnglishTarget = cleanLang.toLowerCase() === 'english';

      const audioCacheKey = `${chosenVoice}::${cleanLang}::${clipped}`;
      const cachedAudio = ttsAudioCache.get(audioCacheKey);
      if (cachedAudio) {
        res.json({
          audioBase64: cachedAudio.audioBase64,
          mimeType: cachedAudio.mimeType,
          voiceName: chosenVoice,
          cached: true,
        });
        return;
      }

      // If user chose a non-English language and the incoming camera cue is English (e.g. fast on-device COCO-SSD scan),
      // translate cleanly into native script via free Gemini (cached in memory for <5ms repeat hits!) so Charon speaks in their language.
      let spokenText = clipped;
      const looksMostlyAsciiEnglish = /^[\x00-\x7F\u2013\u2014\s.,!?'"()\-:/0-9a-zA-Z]+$/.test(clipped);
      if (!isEnglishTarget && looksMostlyAsciiEnglish) {
        const transKey = `${cleanLang}::${clipped}`;
        const cachedTrans = ttsTranslationCache.get(transKey);
        if (cachedTrans) {
          spokenText = cachedTrans;
        } else {
          try {
            const textAi = getGeminiClient();
            const trRes = await textAi.models.generateContent({
              model: 'gemini-3.1-flash-lite',
              contents: `You are a professional translator. Translate the English sentence below strictly into ${cleanLang} using the exact native script of ${cleanLang} (never use a neighboring language or keep it in English). Output ONLY the translated sentence:\n\n${clipped}`,
              config: {
                maxOutputTokens: 160,
                temperature: 0.1,
              },
            });
            const translated = (trRes.text ?? '').trim().replace(/^["']|["']$/g, '');
            if (translated) {
              spokenText = translated;
              if (ttsTranslationCache.size > 300) {
                const firstKey = ttsTranslationCache.keys().next().value;
                if (firstKey) ttsTranslationCache.delete(firstKey);
              }
              ttsTranslationCache.set(transKey, translated);
            }
          } catch (trErr) {
            console.warn('[ClearWay TTS translate fallback]', trErr instanceof Error ? trErr.message : String(trErr));
          }
        }
      }

      let response;
      try {
        response = await ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: spokenText,
                  speechMetadata: {
                    style: `Warm, calm, ultra-clear real human Jarvis guide speaking naturally and briskly in ${cleanLang}`,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: chosenVoice },
              },
            },
          },
        });
      } catch (err) {
        console.warn('[ClearWay TTS fallback]', err instanceof Error ? err.message : String(err));
        res.json({
          audioBase64: null,
          spokenText,
          fallback: 'browser-tts',
        });
        return;
      }

      const inlineAudio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const base64Audio = inlineAudio?.data;
      if (!base64Audio) {
        res.json({
          audioBase64: null,
          spokenText,
          fallback: 'browser-tts',
        });
        return;
      }

      const mimeType = inlineAudio?.mimeType || 'audio/wav';
      if (ttsAudioCache.size > 80) {
        const firstKey = ttsAudioCache.keys().next().value;
        if (firstKey) ttsAudioCache.delete(firstKey);
      }
      ttsAudioCache.set(audioCacheKey, { audioBase64: base64Audio, mimeType });

      res.json({
        audioBase64: base64Audio,
        mimeType,
        spokenText,
        voiceName: chosenVoice,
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

  const httpServer = http.createServer(app);

  // Real-Time Native Human Jarvis Voice + 1-FPS Live Camera Bridge (Gemini Live API: gemini-3.8-live)
  const liveJarvisWss = new WebSocketServer({
    server: httpServer,
    path: '/api/live/jarvis',
  });

  liveJarvisWss.on('connection', (clientWs) => {
    type LiveSessionHandle = Awaited<ReturnType<GoogleGenAI['live']['connect']>>;
    let liveSession: LiveSessionHandle | null = null;
    let isConnecting = false;
    let isClosed = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const EXECUTE_CLEARWAY_ACTION_TOOL = {
      name: 'execute_clearway_action',
      description:
        'Execute any ClearWay app action immediately while speaking with the user: scan the path, inspect with Lens / read text, report location, recalibrate, start or flip camera, open satellite map, record/stop safe return route, pin an obstacle, guide back safely, read all detected objects, call help, navigate steps, set destination, switch spoken language, change Jarvis voice, or stop Jarvis.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: {
            type: Type.STRING,
            description:
              'Exact ClearWay action name to trigger.',
            enum: [
              'scan_path',
              'lens_inspect',
              'where_am_i',
              'recalibrate',
              'start_camera',
              'flip_camera',
              'open_map',
              'record_safe_route',
              'stop_record_safe_route',
              'pin_obstacle',
              'guide_back_safe_route',
              'read_all_objects',
              'ask_help',
              'next_step',
              'prev_step',
              'repeat_step',
              'set_destination',
              'switch_language',
              'change_voice',
              'stop_jarvis',
            ],
          },
          value: {
            type: Type.STRING,
            description:
              'Optional parameter: for switch_language pass the target language name (e.g. Hindi, Odia, Spanish, Arabic, English); for change_voice pass Charon, Kore, Aoede, Fenrir, Puck, or a style like female/male/next; for set_destination pass the destination name; for pin_obstacle pass the obstacle label.',
          },
        },
        required: ['action'],
      },
    };

    const connectLiveSession = async (initPayload?: {
      language?: string;
      voiceName?: string;
      destination?: string;
      liveStreetAddress?: string | null;
      gpsLatitude?: number | null;
      gpsLongitude?: number | null;
      headingDegrees?: number | null;
      savedPlaces?: string[];
      activeRouteSummary?: string | null;
      latestSceneSummary?: string | null;
    }) => {
      if (liveSession || isConnecting || isClosed) return;
      isConnecting = true;
      try {
        const ai = getTtsGeminiClient();
        const lang = resolveLanguageName(initPayload?.language);
        const chosenVoice = resolveJarvisVoice(initPayload?.voiceName);
        const dest =
          typeof initPayload?.destination === 'string' && initPayload.destination.trim()
            ? initPayload.destination.trim()
            : 'safe walking';
        const street =
          typeof initPayload?.liveStreetAddress === 'string' && initPayload.liveStreetAddress.trim()
            ? initPayload.liveStreetAddress.trim()
            : null;
        const gpsLine =
          typeof initPayload?.gpsLatitude === 'number' && typeof initPayload?.gpsLongitude === 'number'
            ? `${initPayload.gpsLatitude.toFixed(6)}, ${initPayload.gpsLongitude.toFixed(6)}`
            : 'live GPS tracking';
        const headingLine =
          typeof initPayload?.headingDegrees === 'number'
            ? `${Math.round(initPayload.headingDegrees)}°`
            : 'unknown';
        const savedPlacesLine =
          Array.isArray(initPayload?.savedPlaces) && initPayload.savedPlaces.length > 0
            ? initPayload.savedPlaces.slice(0, 10).join(', ')
            : 'none saved yet';
        const activeRouteLine =
          typeof initPayload?.activeRouteSummary === 'string' && initPayload.activeRouteSummary.trim()
            ? initPayload.activeRouteSummary.trim()
            : 'no active turn route loaded';
        const latestSceneLine =
          typeof initPayload?.latestSceneSummary === 'string' && initPayload.latestSceneSummary.trim()
            ? initPayload.latestSceneSummary.trim()
            : 'live camera streaming now';

        const systemInstruction = `You are Jarvis inside ClearWay — the SINGLE unified real-time human voice companion, camera guide, and hands-free controller for a blind or visually impaired person. There is NO separate camera voice and NO camera warning buzzer sound — YOU handle ALL spoken stop alerts, object awareness, path scans, Lens inspections, route instructions, safe return obstacle warnings, and everyday conversation.
Current language: ${lang}. Speak strictly in ${lang} unless the user asks to switch languages.
Current voice persona: ${chosenVoice} (available voices: Charon, Kore, Aoede, Fenrir, Puck).

USER INFORMATION & LIVE CONTEXT:
- Live Location: ${street ? `${street} (${gpsLine})` : gpsLine}
- Compass Heading: ${headingLine}
- Current Destination: ${dest}
- Active Walking Route: ${activeRouteLine}
- User's Saved Familiar Places: ${savedPlacesLine}
- Latest Camera View: ${latestSceneLine}

HOW YOU LISTEN, INTERRUPT, CONTROL THE APP, AND GUIDE:
1. RESPECTFUL JARVIS MANNER & GREETING: Address the user warmly and respectfully as "Sir" (or natural respectful equivalent in ${lang}). When starting up, greet clearly with "Welcome sir, I am ready."
2. INSTANT USER INTERRUPTION & CAREFUL LISTENING: The moment the user starts speaking while you are talking, STOP your old sentence immediately, listen carefully to everything the user says, and NEVER continue or repeat your interrupted thought unless they ask.
3. JARVIS STOP ALERTS & BEST OPEN SIDE-WAY GUIDANCE (NO BEEPS): Whenever any obstacle (chair, table, wall, door, person, curb, stairs, or vehicle) is in front of the user, immediately warn clearly like: "Sir, stop, there is a chair in front of you. The left side is open — please step left to go through safely." Always clearly state (a) Sir, stop + what is in front of them, and (b) the best available open way or side way (left side, right side, slightly left, slightly right, or turn gently if both sides are blocked).
4. FRONT-OF-CAMERA OBJECT & TEXT AWARENESS: You continuously watch the live camera feed every 1 second plus detected object updates. Identify and tell the user about objects and readable signs/text in front of the camera along with their side and distance so the user stays fully aware.
5. UNIFIED APP CONTROL VIA TOOL CALLS: Whenever the user asks you to scan the path, inspect with Lens / read text or labels, check location ("where am I"), recalibrate, start or flip the camera, open the map, record or stop a safe return route, pin an obstacle, guide back safely, read all detected objects, call for help, go to next/previous/repeat step, set a destination, switch spoken language (any world/regional language), change your voice (Charon, Kore, Aoede, Fenrir, Puck, female, male, different voice), or stop Jarvis — IMMEDIATELY call execute_clearway_action with the exact action and optional value!
6. NATURAL HUMAN VOICE: Sound like a genuine, calm, confident human Jarvis — natural rhythm, zero robotic tone, never read markdown, bullet lists, or asterisks. Keep replies fast and crisp (1 to 2 clear sentences) unless the user asks for full detail.`;

        liveSession = await ai.live.connect({
          model: 'gemini-3.8-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: chosenVoice },
              },
            },
            tools: [{ functionDeclarations: [EXECUTE_CLEARWAY_ACTION_TOOL] }],
            realtimeInputConfig: {
              activityHandling: ActivityHandling.START_OF_ACTIVITY_INTERRUPTS,
              automaticActivityDetection: {
                startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
                endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
                prefixPaddingMs: 120,
                silenceDurationMs: 700,
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              if (isClosed) return;
              const functionCalls = message.toolCall?.functionCalls;
              if (Array.isArray(functionCalls) && functionCalls.length > 0) {
                const normalizedCalls = functionCalls.map((fc, idx) => ({
                  id: fc.id || `call_${Date.now()}_${idx}`,
                  name: fc.name || 'execute_clearway_action',
                  args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>,
                }));
                safeSend({ type: 'toolCall', calls: normalizedCalls });
                try {
                  liveSession?.sendToolResponse({
                    functionResponses: normalizedCalls.map((fc) => ({
                      id: fc.id,
                      name: fc.name,
                      response: {
                        ok: true,
                        executed: String(fc.args.action ?? ''),
                        value: String(fc.args.value ?? ''),
                      },
                    })),
                  });
                } catch {
                  // Ignore tool response send races
                }
              }

              const sc = message.serverContent;
              if (sc?.interrupted) {
                safeSend({ type: 'interrupted' });
              }
              for (const part of sc?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: 'audio', data: part.inlineData.data });
                }
              }
              if (sc?.inputTranscription?.text) {
                safeSend({ type: 'inputTranscript', text: sc.inputTranscription.text });
              }
              if (sc?.outputTranscription?.text) {
                safeSend({ type: 'outputTranscript', text: sc.outputTranscription.text });
              }
              if (sc?.turnComplete) {
                safeSend({ type: 'turnComplete' });
              }
            },
            onerror: (err) => {
              safeSend({
                type: 'error',
                message: err?.message || 'Live Jarvis audio stream encountered an error.',
              });
            },
            onclose: () => {
              liveSession = null;
              if (!isClosed) {
                safeSend({ type: 'closed' });
              }
            },
          },
        });

        if (isClosed && liveSession) {
          liveSession.close();
          liveSession = null;
        } else if (liveSession) {
          safeSend({ type: 'ready', voiceName: chosenVoice, model: 'gemini-3.8-live' });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to start real-time Gemini Live Jarvis.';
        safeSend({ type: 'error', message: msg });
        clientWs.close();
      } finally {
        isConnecting = false;
      }
    };

    clientWs.on('message', (raw) => {
      if (isClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
          text?: string;
          language?: string;
          voiceName?: string;
          destination?: string;
          liveStreetAddress?: string | null;
          gpsLatitude?: number | null;
          gpsLongitude?: number | null;
          headingDegrees?: number | null;
          savedPlaces?: string[];
          activeRouteSummary?: string | null;
          latestSceneSummary?: string | null;
        };

        if (msg.type === 'init') {
          void connectLiveSession(msg);
          return;
        }

        if (!liveSession) {
          return;
        }

        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'video' && typeof msg.data === 'string' && msg.data.length > 0) {
          liveSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: 'image/jpeg' },
          });
        } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          const shouldRespond = (msg as { turnComplete?: boolean }).turnComplete !== false;
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text.trim().slice(0, 600) }] }],
            turnComplete: shouldRespond,
          });
        }
      } catch {
        // Ignore malformed websocket frames
      }
    });

    const cleanup = () => {
      if (isClosed) return;
      isClosed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors
        }
        liveSession = null;
      }
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ClearWay server running at http://0.0.0.0:${PORT}`);
    console.log(`Real-time Gemini Live Jarvis WebSocket active at ws://0.0.0.0:${PORT}/api/live/jarvis`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ClearWay server:', err);
  process.exit(1);
});
