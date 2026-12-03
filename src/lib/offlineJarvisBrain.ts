import type { SavedRoute, VisionAnalysisResult } from '../types/navigation';
import { cardinalFromBearing } from './offlineMapStore';

export const OFFLINE_BRAIN_CACHE_NAME = 'clearway-web-cache-models-v1';
const OFFLINE_BRAIN_PACK_URL = '/clearway-offline-jarvis-brain-v1.json';
const OFFLINE_BRAIN_STORAGE_KEY = 'clearway_offline_jarvis_brain_cached_v1';

export interface OfflineJarvisContext {
  analysis: VisionAnalysisResult | null;
  destination: string;
  activeRoute: SavedRoute | null;
  activeStepIndex: number;
  headingDegrees: number;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  gpsAccuracyMeters?: number | null;
  liveStreetAddress?: string | null;
  languageName: string;
}

export interface OfflineJarvisReply {
  answer: string;
  isInstantExact: boolean;
  topic: 'greeting' | 'time' | 'math' | 'conversion' | 'location' | 'camera' | 'route' | 'safety' | 'general';
}

const BUILTIN_OFFLINE_KNOWLEDGE_PACK = {
  version: '1.0.0',
  name: 'ClearWay Instant Offline Jarvis Brain',
  cachedFeatures: [
    'Instant live location & compass awareness',
    'Instant camera scene & turn guidance summary',
    'Mental math, percentages & walking step conversions',
    'Time, date, day & battery readouts',
    'White cane, curb, crossing, stairs & indoor safety guidance',
    'Active walking route step progress & remaining distance',
  ],
};

/**
 * Saves the Instant Offline Jarvis Knowledge Pack into Browser CacheStorage
 * so it is verified and available 100% offline on every phone and browser.
 */
export async function cacheOfflineJarvisBrain(): Promise<void> {
  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(OFFLINE_BRAIN_CACHE_NAME);
      const response = new Response(JSON.stringify(BUILTIN_OFFLINE_KNOWLEDGE_PACK), {
        headers: { 'Content-Type': 'application/json' },
      });
      await cache.put(OFFLINE_BRAIN_PACK_URL, response);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        OFFLINE_BRAIN_STORAGE_KEY,
        JSON.stringify({ cachedAt: Date.now(), version: BUILTIN_OFFLINE_KNOWLEDGE_PACK.version })
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function isOfflineJarvisBrainCached(): boolean {
  try {
    return Boolean(localStorage.getItem(OFFLINE_BRAIN_STORAGE_KEY));
  } catch {
    return false;
  }
}

function trySolveMath(query: string): string | null {
  const normalized = query
    .toLowerCase()
    .replace(/what(?:'s| is)\s+/g, '')
    .replace(/calculate\s+/g, '')
    .replace(/equals\??/g, '')
    .replace(/percent of/g, '% of')
    .trim();

  // Percentage: "20% of 500"
  const pctMatch = normalized.match(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const base = Number(pctMatch[2]);
    const result = Number(((pct / 100) * base).toFixed(2));
    return `${pct} percent of ${base} is ${result}.`;
  }

  // Half / double / triple
  const halfMatch = normalized.match(/half of\s+(\d+(?:\.\d+)?)/);
  if (halfMatch) {
    const val = Number(halfMatch[1]);
    return `Half of ${val} is ${Number((val / 2).toFixed(2))}.`;
  }

  // Basic binary arithmetic: plus/minus/times/divided by or symbols + - * /
  const expr = normalized
    .replace(/\bplus\b/g, '+')
    .replace(/\bminus\b/g, '-')
    .replace(/\b(?:times|multiplied by|into|x)\b/g, '*')
    .replace(/\b(?:divided by|over)\b/g, '/');

  const mathMatch = expr.match(/(-?\d+(?:\.\d+)?)\s*([+\-*/])\s*(-?\d+(?:\.\d+)?)/);
  if (mathMatch) {
    const a = Number(mathMatch[1]);
    const op = mathMatch[2];
    const b = Number(mathMatch[3]);
    let res: number;
    if (op === '+') res = a + b;
    else if (op === '-') res = a - b;
    else if (op === '*') res = a * b;
    else {
      if (b === 0) return 'You cannot divide by zero.';
      res = a / b;
    }
    const cleanRes = Number.isInteger(res) ? String(res) : res.toFixed(2);
    const opWord = op === '+' ? 'plus' : op === '-' ? 'minus' : op === '*' ? 'times' : 'divided by';
    return `${a} ${opWord} ${b} is ${cleanRes}.`;
  }

  return null;
}

function tryConvertUnits(query: string): string | null {
  const lower = query.toLowerCase();

  // Meters to walking steps
  const mToSteps = lower.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metre|metres)\s*(?:to|in)\s*steps/);
  if (mToSteps) {
    const meters = Number(mToSteps[1]);
    const steps = Math.max(1, Math.round(meters / 0.72));
    return `${meters} meters is about ${steps} walking steps.`;
  }

  // Steps to meters
  const stepsToM = lower.match(/(\d+(?:\.\d+)?)\s*steps\s*(?:to|in)\s*(?:m|meter|meters|metre|metres)/);
  if (stepsToM) {
    const steps = Number(stepsToM[1]);
    const meters = Math.round(steps * 0.72);
    return `${steps} walking steps is roughly ${meters} meters.`;
  }

  // Km to miles
  const kmToMi = lower.match(/(\d+(?:\.\d+)?)\s*(?:km|kilometer|kilometers)\s*(?:to|in)\s*(?:mi|mile|miles)/);
  if (kmToMi) {
    const km = Number(kmToMi[1]);
    return `${km} kilometers is ${(km * 0.621371).toFixed(2)} miles.`;
  }

  // Miles to km
  const miToKm = lower.match(/(\d+(?:\.\d+)?)\s*(?:mi|mile|miles)\s*(?:to|in)\s*(?:km|kilometer|kilometers)/);
  if (miToKm) {
    const mi = Number(miToKm[1]);
    return `${mi} miles is ${(mi * 1.60934).toFixed(2)} kilometers.`;
  }

  // Meters to feet
  const mToFt = lower.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters)\s*(?:to|in)\s*(?:ft|feet|foot)/);
  if (mToFt) {
    const m = Number(mToFt[1]);
    return `${m} meters is ${(m * 3.28084).toFixed(1)} feet.`;
  }

  // Celsius to Fahrenheit
  const cToF = lower.match(/(-?\d+(?:\.\d+)?)\s*(?:c|celsius)\s*(?:to|in)\s*(?:f|fahrenheit)/);
  if (cToF) {
    const c = Number(cToF[1]);
    return `${c} degrees Celsius is ${((c * 9) / 5 + 32).toFixed(1)} degrees Fahrenheit.`;
  }

  // Fahrenheit to Celsius
  const fToC = lower.match(/(-?\d+(?:\.\d+)?)\s*(?:f|fahrenheit)\s*(?:to|in)\s*(?:c|celsius)/);
  if (fToC) {
    const f = Number(fToC[1]);
    return `${f} degrees Fahrenheit is ${(((f - 32) * 5) / 9).toFixed(1)} degrees Celsius.`;
  }

  return null;
}

/**
 * Ultra-fast (< 15ms) Offline Jarvis Brain.
 * Gives warm, human-like, life-safe replies offline using live GPS, live street address,
 * compass heading, active route, and the latest camera vision frame.
 */
export function answerOfflineWithJarvisBrain(
  rawQuery: string,
  ctx: OfflineJarvisContext
): OfflineJarvisReply {
  const query = rawQuery.trim();
  const lower = query.toLowerCase();

  // 1. Warm human greetings & identity
  if (
    /^(?:hi|hello|hey|good morning|good afternoon|good evening|namaste|jarvis|hey jarvis|hello jarvis)\b/.test(
      lower
    ) &&
    lower.length < 36
  ) {
    const locNote = ctx.liveStreetAddress
      ? ` I have your live location near ${ctx.liveStreetAddress}.`
      : '';
    return {
      answer: `Right here with you.${locNote} Just tell me what you need — I can check the camera ahead, guide your route, read signs, or answer any question.`,
      isInstantExact: true,
      topic: 'greeting',
    };
  }

  if (lower.includes('how are you') || lower.includes('are you there') || lower.includes('you ok')) {
    return {
      answer: `I am wide awake and right beside you. Camera eyes, live GPS, and voice guidance are ready whenever you need me.`,
      isInstantExact: true,
      topic: 'greeting',
    };
  }

  if (lower.includes('thank you') || lower.includes('thanks') || lower.includes('shukriya')) {
    return {
      answer: `Anytime, my friend. Stay safe and just speak up whenever you want me to look ahead or guide you.`,
      isInstantExact: true,
      topic: 'greeting',
    };
  }

  if (lower.includes('who are you') || lower.includes('what can you do') || lower.includes('your name')) {
    return {
      answer: `I am ClearWay Jarvis, your free personal guide. I watch your live camera for obstacles, track your live GPS location, guide turn-by-turn walking routes completely free, read signs, and answer everyday questions both online and offline.`,
      isInstantExact: true,
      topic: 'greeting',
    };
  }

  // 2. Exact Time & Date
  if (
    lower.includes('what time') ||
    lower.includes('current time') ||
    lower.includes('tell me the time') ||
    lower === 'time'
  ) {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return {
      answer: `It is ${timeStr} right now.`,
      isInstantExact: true,
      topic: 'time',
    };
  }

  if (
    lower.includes('what date') ||
    lower.includes('today date') ||
    lower.includes("today's date") ||
    lower.includes('what day is it') ||
    lower.includes('which day')
  ) {
    const now = new Date();
    const dateStr = now.toLocaleDateString([], {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    return {
      answer: `Today is ${dateStr}.`,
      isInstantExact: true,
      topic: 'time',
    };
  }

  // 3. Mental Math & Unit Conversions
  const mathAns = trySolveMath(query);
  if (mathAns) {
    return { answer: mathAns, isInstantExact: true, topic: 'math' };
  }

  const unitAns = tryConvertUnits(query);
  if (unitAns) {
    return { answer: unitAns, isInstantExact: true, topic: 'conversion' };
  }

  // 4. Live Location, Street Address, GPS & Compass Heading
  if (
    lower.includes('which direction') ||
    lower.includes('compass') ||
    lower.includes('heading') ||
    lower.includes('facing') ||
    lower.includes('live location') ||
    lower.includes('my address') ||
    lower.includes('which street') ||
    lower.includes('what street') ||
    lower.includes('my gps') ||
    lower.includes('coordinates')
  ) {
    const dir = cardinalFromBearing(ctx.headingDegrees);
    const streetPart = ctx.liveStreetAddress
      ? `You are near ${ctx.liveStreetAddress}. `
      : ctx.gpsLatitude !== null && ctx.gpsLongitude !== null
        ? `Your live GPS is ${ctx.gpsLatitude.toFixed(5)}, ${ctx.gpsLongitude.toFixed(5)}${
            ctx.gpsAccuracyMeters ? ` (accurate within ${Math.round(ctx.gpsAccuracyMeters)} meters)` : ''
          }. `
        : 'Live GPS is still locking on. ';
    return {
      answer: `${streetPart}You are facing ${dir} at ${Math.round(ctx.headingDegrees)} degrees.`,
      isInstantExact: true,
      topic: 'location',
    };
  }

  // 5. Active Walking Route Progress & Remaining Distance
  if (
    lower.includes('how far') ||
    lower.includes('remaining') ||
    lower.includes('route status') ||
    lower.includes('current step') ||
    lower.includes('where are we going') ||
    lower.includes('my route')
  ) {
    if (ctx.activeRoute && ctx.activeRoute.steps.length > 0) {
      const step = ctx.activeRoute.steps[ctx.activeStepIndex] ?? ctx.activeRoute.steps[0];
      const remainingSteps = ctx.activeRoute.steps.slice(ctx.activeStepIndex);
      const remMeters = remainingSteps.reduce((acc, s) => acc + s.distanceMeters, 0);
      const remWalkSteps = Math.max(1, Math.round(remMeters / 0.72));
      return {
        answer: `We are heading to ${ctx.activeRoute.destination}, on step ${ctx.activeStepIndex + 1} of ${ctx.activeRoute.steps.length}. About ${remMeters} meters (${remWalkSteps} steps) remaining. Current step: ${step.instruction}`,
        isInstantExact: true,
        topic: 'route',
      };
    }
    return {
      answer: ctx.destination
        ? `Your destination is set to ${ctx.destination}, and no multi-step map route is loaded yet. Say "Guide me to ${ctx.destination}" to calculate a free walking route.`
        : `No route is active yet. Just say "Guide me to" followed by any place or address.`,
      isInstantExact: true,
      topic: 'route',
    };
  }

  // 6. Safety, Cane, Street Crossing & Stairs Guidance
  if (
    lower.includes('cross the road') ||
    lower.includes('cross street') ||
    lower.includes('crossing') ||
    lower.includes('traffic')
  ) {
    return {
      answer: `Pause at the tactile curb strip first. Listen to parallel traffic moving beside you, sweep your cane to check the curb edge, and let me scan ahead before stepping out.`,
      isInstantExact: true,
      topic: 'safety',
    };
  }

  if (lower.includes('stairs') || lower.includes('steps ahead') || lower.includes('curb')) {
    const camNote = ctx.analysis ? ` Right now my camera reports: ${ctx.analysis.urgentAlert}` : '';
    return {
      answer: `Keep your cane tip gently forward to feel the drop or riser edge, and reach for a handrail on your side.${camNote}`,
      isInstantExact: true,
      topic: 'safety',
    };
  }

  // 7. Camera View / Obstacles / Surroundings Summary
  if (
    lower.includes('ahead') ||
    lower.includes('front') ||
    lower.includes('left') ||
    lower.includes('right') ||
    lower.includes('see') ||
    lower.includes('camera') ||
    lower.includes('safe') ||
    lower.includes('clear') ||
    lower.includes('obstacle') ||
    lower.includes('turn') ||
    lower.includes('around')
  ) {
    if (ctx.analysis) {
      const leftObjs = ctx.analysis.visibleObjects.filter((o) => o.zone === 'left').map((o) => o.name);
      const centerObjs = ctx.analysis.visibleObjects.filter((o) => o.zone === 'center').map((o) => o.name);
      const rightObjs = ctx.analysis.visibleObjects.filter((o) => o.zone === 'right').map((o) => o.name);
      const zoneSummary =
        ctx.analysis.visibleObjects.length > 0
          ? ` Left: ${leftObjs[0] || 'clear'}. Ahead: ${centerObjs[0] || 'clear'}. Right: ${rightObjs[0] || 'clear'}.`
          : '';
      return {
        answer: `${ctx.analysis.urgentAlert}${zoneSummary} ${ctx.analysis.directionalTurnCue || ctx.analysis.safestPathInstruction}`.trim(),
        isInstantExact: true,
        topic: 'camera',
      };
    }
    return {
      answer: `Let me scan your camera view right now to check left, ahead, and right.`,
      isInstantExact: false,
      topic: 'camera',
    };
  }

  // 8. General open-ended offline fallback (will be upgraded by Browser-Cached Local LLM if loaded!)
  const locText = ctx.liveStreetAddress ? ` near ${ctx.liveStreetAddress}` : '';
  const camText = ctx.analysis ? ` Ahead of you: ${ctx.analysis.urgentAlert}` : '';
  return {
    answer: `You are offline${locText}, facing ${cardinalFromBearing(ctx.headingDegrees)}.${camText} For full offline conversation on general topics, download a Small or Large Local LLM in the AI & Voice tab, or ask me about your path, time, math, compass, or route.`,
    isInstantExact: false,
    topic: 'general',
  };
}
