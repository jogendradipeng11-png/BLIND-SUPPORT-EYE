import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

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

function getFriendlyApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return {
      status: 503,
      message: 'Gemini API key is missing. Check Settings > Secrets or switch to Offline Mode.',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API key permission error. Please check your Gemini API key in Settings > Secrets.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Rate limit reached. Switch to Offline Mode for uninterrupted local guidance or retry shortly.',
    };
  }
  return {
    status: 500,
    message: `Vision analysis failed: ${raw}`,
  };
}

const VISION_ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    urgentAlert: {
      type: Type.STRING,
      description:
        'Ultra-fast, actionable 5 to 14 word spoken alert for immediate on-the-go adjustment. Lead with action + clock position + steps/meters.',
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
    safestPathInstruction: {
      type: Type.STRING,
      description:
        'Clear, calm 1-2 sentence guidance explaining the safest walkable corridor and alignment toward the destination.',
    },
    sceneSummary: {
      type: Type.STRING,
      description:
        'Concise 1-2 sentence overview of the environment, ground texture/surface, and ambient layout.',
    },
    destinationProgress: {
      type: Type.STRING,
      description:
        'Specific guidance connecting visible landmarks, signs, doors, or crosswalks to the stated destination (or general forward bearing if none set).',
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
            description: 'Concrete physical movement to clear this obstacle safely.',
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
        'Comprehensive spatial inventory of every visible object, person, sign, doorway, curb, bench, tree, vehicle, or landmark in immediate surroundings.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          clockPosition: { type: Type.STRING },
          distanceText: { type: Type.STRING, description: 'Natural distance like 1.5 meters (2 steps).' },
          zone: { type: Type.STRING, enum: ['left', 'center', 'right'] },
          heightLevel: { type: Type.STRING, enum: ['ground', 'waist', 'head'] },
          spatialNote: {
            type: Type.STRING,
            description: 'Short clear spatial description useful to a blind pedestrian.',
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
    'safestPathInstruction',
    'sceneSummary',
    'destinationProgress',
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
        'Direct, reassuring, screen-reader friendly spoken answer to the blind user question based strictly on the camera image. Use clock-face positions and step counts.',
    },
    actionHint: {
      type: Type.STRING,
      description: 'Short 4-10 word actionable adjustment or reassurance.',
    },
    safestPathDirection: {
      type: Type.STRING,
      enum: ['straight', 'slight_left', 'slight_right', 'turn_left', 'turn_right', 'stop'],
    },
  },
  required: ['spokenAnswer', 'actionHint', 'safestPathDirection'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // Real-time camera frame obstacle & full spatial awareness endpoint
  app.post('/api/vision/analyze', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        destination = '',
        headingDegrees = null,
        recalibrated = false,
      } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing camera image data.' });
        return;
      }

      const ai = getGeminiClient();
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

      const contextLines = [
        destination
          ? `Active spoken destination: "${destination}". Identify any visible signs, crossings, doors, or paths leading toward it.`
          : 'No specific destination set yet; focus on safest continuous forward walking path.',
        headingDegrees !== null && headingDegrees !== undefined
          ? `User compass heading: ${Math.round(Number(headingDegrees))} degrees.`
          : 'Compass heading unavailable.',
        recalibrated
          ? 'The user just double-tapped to recalibrate navigation precision. Give extra-precise alignment and ground-plane feedback.'
          : '',
      ]
        .filter(Boolean)
        .join(' ');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanedBase64,
              },
            },
            {
              text: `Analyze this first-person pedestrian camera view for a blind traveler. ${contextLines} Identify every obstacle along the route with clock-face positions (9 o'clock far left to 3 o'clock far right, 12 o'clock dead ahead), step counts, height level (ground/waist/head — especially low hazards, curbs, bollards, wet floor signs, and overhanging head-height branches!), and list every visible object in the immediate surroundings for complete spatial awareness.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You are ClearWay, a calm, ultra-precise orientation and mobility assistant for blind and visually impaired pedestrians. Prioritize immediate physical safety first: warn of curbs, bollards, stairs, wet floor signs, moving traffic, cyclists, and head-level overhangs. Use crisp clock-face directions (e.g., "11 o\'clock", "12 o\'clock", "2 o\'clock") and practical walking distances in meters and paces/steps. Keep urgentAlert under 14 words so it speaks fast while moving. Never fabricate objects not visible in the frame.',
          responseMimeType: 'application/json',
          responseSchema: VISION_ANALYSIS_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);
      res.json({
        ...parsed,
        analyzedAt: Date.now(),
        source: 'online-gemini',
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Conversational "Say & Navigate with Camera Eyes" question endpoint
  app.post('/api/vision/ask', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        question = '',
        destination = '',
        headingDegrees = null,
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
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanedBase64,
              },
            },
            {
              text: `The blind user is pointing their camera and asks: "${question}". ${
                destination ? `Current destination: "${destination}".` : ''
              } ${
                headingDegrees !== null && headingDegrees !== undefined
                  ? `Compass heading: ${Math.round(Number(headingDegrees))} degrees.`
                  : ''
              } Answer clearly, directly, and concisely using clock-face directions, step counts, and reading any relevant visible text or signs verbatim.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You are ClearWay, a live camera eyes assistant for blind users. Answer their spoken question directly in 2 to 4 clear sentences suitable for speech synthesis. Always mention immediate obstacles if relevant to moving safely.',
          responseMimeType: 'application/json',
          responseSchema: ASK_CAMERA_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = JSON.parse((response.text ?? '').trim());
      res.json({
        ...parsed,
        answeredAt: Date.now(),
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Optional natural voice synthesis via Gemini TTS
  app.post('/api/voice/tts', async (req, res) => {
    try {
      const { text } = req.body ?? {};
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech generation.' });
        return;
      }

      const ai = getGeminiClient();
      const clipped = text.trim().slice(0, 600);

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: clipped,
                speechMetadata: {
                  style: 'Calm, clear, reassuring orientation and mobility guide',
                },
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

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio returned from Gemini TTS.' });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
      });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
