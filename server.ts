import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const FREE_VISION_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);

function resolveFreeVisionModel(requested?: unknown): string {
  if (typeof requested === 'string' && FREE_VISION_MODELS.has(requested)) {
    return requested;
  }
  return 'gemini-4-hydrogen';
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
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED')
  );
}

function getBackupFreeModel(primary: string): string {
  return primary === 'gemini-4-hydrogen' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
}

function getThinkingLevelForModel(modelName: string): ThinkingLevel {
  return modelName === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithFreeModelFallback(
  ai: GoogleGenAI,
  requestedModel: unknown,
  buildParams: (modelName: string, thinkingLevel: ThinkingLevel) => Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  const primary = resolveFreeVisionModel(requestedModel);
  const backup = getBackupFreeModel(primary);
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: primary, delayMs: 0 },
    { model: backup, delayMs: 350 },
    { model: backup, delayMs: 850 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      const response = await ai.models.generateContent(
        buildParams(attempt.model, getThinkingLevelForModel(attempt.model))
      );
      return { response, modelUsed: attempt.model };
    } catch (err) {
      lastError = err;
      if (!isRetryableOverloadError(err)) {
        throw err;
      }
    }
  }
  throw lastError;
}

function getFriendlyApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return {
      status: 503,
      message: 'Gemini API key is missing. Add GEMINI_API_KEY in your environment or use Offline Mode.',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API key permission error. Please check your Gemini API key in Settings > Secrets.',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand') || raw.includes('overloaded')) {
    return {
      status: 503,
      message: 'Cloud AI models are experiencing temporary high demand. Retry in a moment or use Offline Mode for uninterrupted local guidance.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Free tier rate limit reached. Wait a few seconds or switch to Offline Mode for uninterrupted local guidance.',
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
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

      const ai = getGeminiClient();
      const languageName = resolveLanguageName(requestedLanguage);
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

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

      const { response, modelUsed } = await generateWithFreeModelFallback(
        ai,
        requestedModel,
        (modelName, thinkingLevel) => ({
          model: modelName,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanedBase64,
                },
              },
              {
                text: `Analyze this first-person camera view for a blind traveler (works both indoors inside home/buildings and outdoors on streets). ${contextLines} Perform complete object recognition: name what is on the left, straight ahead, and on the right; give unmistakable turn-by-turn directions (turn left, turn right, walk straight, pause) with step counts and clock-face positions; and report every visible object and obstacle.`,
              },
            ],
          },
          config: {
            systemInstruction: `You are ClearWay Jarvis, a calm, intelligent, attentive personal mobility AI companion for blind and visually impaired people, working seamlessly both indoors (rooms, furniture, doorways, stairs) and outdoors (sidewalks, crosswalks, bollards, traffic). Speak EVERY user-facing text field strictly in ${languageName}. Always give crystal-clear spatial object recognition ("On your left is..., ahead is..., on your right is...") and direct actionable turn instructions ("Turn left here", "Step slightly right", "Walk 3 steps straight"). Keep urgentAlert crisp and fast for immediate on-the-go adjustments. Never invent objects not visible in the frame.`,
            responseMimeType: 'application/json',
            responseSchema: VISION_ANALYSIS_SCHEMA,
            thinkingConfig: { thinkingLevel },
          },
        })
      );

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);
      res.json({
        ...parsed,
        analyzedAt: Date.now(),
        source: 'online-gemini',
        modelUsed,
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

      const ai = getGeminiClient();
      const languageName = resolveLanguageName(requestedLanguage);
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

      const { response, modelUsed } = await generateWithFreeModelFallback(
        ai,
        requestedModel,
        (modelName, thinkingLevel) => ({
          model: modelName,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanedBase64,
                },
              },
              {
                text: `The blind user wants to know where they are standing right now using their recorded location memory. Respond strictly in ${languageName}. Saved indoor/outdoor places memory: ${JSON.stringify(
                  Array.isArray(savedPlaces) ? savedPlaces.slice(0, 15) : []
                )}. Current heading: ${headingDegrees ?? 'unknown'}°. GPS: ${
                  latitude !== null && longitude !== null ? `${latitude}, ${longitude}` : 'indoor/unavailable'
                }. Active destination: ${destination || 'none'}. Compare the live camera view with the saved places list. If it matches a saved place, state clearly that they have returned to that place, explain where they are standing relative to its recorded objects/landmarks, and tell them which way to turn or walk next. If it is a new place, describe their exact indoor/outdoor standing location clearly and suggest saving it.`,
              },
            ],
          },
          config: {
            systemInstruction: `You are ClearWay Jarvis Location Memory Assistant. Respond strictly in ${languageName}. Speak warmly, clearly, and precisely like a personal AI guide helping a blind person orient inside their home or anywhere outdoors.`,
            responseMimeType: 'application/json',
            responseSchema: MEMORY_MATCH_SCHEMA,
            thinkingConfig: { thinkingLevel },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '').trim());
      res.json({
        ...parsed,
        matchedAt: Date.now(),
        modelUsed,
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

      const ai = getGeminiClient();
      const languageName = resolveLanguageName(requestedLanguage);
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

      const { response, modelUsed } = await generateWithFreeModelFallback(
        ai,
        requestedModel,
        (modelName, thinkingLevel) => ({
          model: modelName,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanedBase64,
                },
              },
              {
                text: `Perform a thorough Lens visual inspection of this live camera frame for a blind user. Respond in ${languageName}. Focus: ${focusPrompt}. Extract every readable text string verbatim, identify key landmarks and objects with left/center/right clock-face directions, and give clear spoken guidance in ${languageName}.`,
              },
            ],
          },
          config: {
            systemInstruction: `You are ClearWay Jarvis Lens, a high-clarity visual recognition and OCR reader for blind travelers. Respond strictly in ${languageName} (while keeping detectedText verbatim as printed on signs). Present clear left/right/ahead directions and practical guidance.`,
            responseMimeType: 'application/json',
            responseSchema: LENS_INSPECT_SCHEMA,
            thinkingConfig: { thinkingLevel },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '').trim());
      res.json({
        ...parsed,
        inspectedAt: Date.now(),
        modelUsed,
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

      const ai = getGeminiClient();
      const languageName = resolveLanguageName(requestedLanguage);
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

      const memoryHint =
        Array.isArray(savedPlacesSummary) && savedPlacesSummary.length > 0
          ? `Recorded places memory: ${JSON.stringify(savedPlacesSummary.slice(0, 10))}.`
          : '';

      const { response, modelUsed } = await generateWithFreeModelFallback(
        ai,
        requestedModel,
        (modelName, thinkingLevel) => ({
          model: modelName,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanedBase64,
                },
              },
              {
                text: `The blind user is pointing their camera and asks: "${question}". Respond strictly in ${languageName}. ${
                  destination ? `Current destination: "${destination}".` : ''
                } ${
                  headingDegrees !== null && headingDegrees !== undefined
                    ? `Compass heading: ${Math.round(Number(headingDegrees))} degrees.`
                    : ''
                } ${memoryHint} Answer clearly like a helpful Jarvis companion using exact object recognition (left, ahead, right), clock-face directions, step counts, and clear turn instructions.`,
              },
            ],
          },
          config: {
            systemInstruction: `You are ClearWay Jarvis, a multilingual live camera eyes assistant for blind users indoors and outdoors. Answer their spoken question strictly in ${languageName} in 2 to 4 clear spoken sentences. Always give explicit left/right/straight walking cues when relevant.`,
            responseMimeType: 'application/json',
            responseSchema: ASK_CAMERA_SCHEMA,
            thinkingConfig: { thinkingLevel },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '').trim());
      res.json({
        ...parsed,
        answeredAt: Date.now(),
        modelUsed,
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

      const ai = getGeminiClient();
      const languageName = resolveLanguageName(requestedLanguage);
      const parts: Array<
        { inlineData: { mimeType: string; data: string } } | { text: string }
      > = [];

      if (imageBase64 && typeof imageBase64 === 'string') {
        const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
        parts.push({
          inlineData: {
            mimeType,
            data: cleanedBase64,
          },
        });
      }

      const coordText =
        typeof latitude === 'number' && typeof longitude === 'number'
          ? `GPS coordinates: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}.`
          : 'GPS coordinates unavailable.';

      parts.push({
        text: `A blind traveler pressed "Ask for Help" because they feel disoriented or need assistance. Respond strictly in ${languageName}. ${coordText} ${
          destination ? `Intended destination: "${destination}".` : ''
        } Calmly reassure them, identify visible signs/landmarks/safe standing spots from the camera view, and summarize their visual location concisely so they can share it with a caregiver or bystander.`,
      });

      const { response } = await generateWithFreeModelFallback(
        ai,
        'gemini-4-hydrogen',
        (modelName, thinkingLevel) => ({
          model: modelName,
          contents: { parts },
          config: {
            systemInstruction: `You are ClearWay Jarvis Emergency Orientation Support. Respond strictly in ${languageName}. Be calm, grounding, concise, and clear. Never cause panic. Prioritize finding a safe spot away from road traffic and giving unmistakable landmark descriptions.`,
            responseMimeType: 'application/json',
            responseSchema: HELP_ASSIST_SCHEMA,
            thinkingConfig: { thinkingLevel },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '').trim());
      res.json({
        ...parsed,
        assistedAt: Date.now(),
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
