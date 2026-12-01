import type { EnvironmentType, LocationMemoryRecord } from '../types/navigation';

const MEMORY_STORAGE_KEY = 'clearway_location_memory_v1';

/**
 * Extracts a compact 48-element local visual signature (4x4 spatial grid x RGB averages)
 * plus a compressed thumbnail from any HTML5 Canvas frame so rooms, corridors, and
 * outdoor streets can be recognized even 100% offline without GPS.
 */
export function extractVisualSignature(canvas: HTMLCanvasElement): {
  signature: number[];
  thumbnailDataUrl: string;
} {
  const grid = 4;
  const mini = document.createElement('canvas');
  mini.width = grid;
  mini.height = grid;
  const mCtx = mini.getContext('2d', { willReadFrequently: true });

  const signature: number[] = [];
  if (mCtx) {
    mCtx.drawImage(canvas, 0, 0, grid, grid);
    const { data } = mCtx.getImageData(0, 0, grid, grid);
    for (let i = 0; i < data.length; i += 4) {
      signature.push(
        Math.round(data[i] / 4),
        Math.round(data[i + 1] / 4),
        Math.round(data[i + 2] / 4)
      );
    }
  }

  // Compact thumbnail for UI review (160px wide JPEG)
  const thumb = document.createElement('canvas');
  const tw = 160;
  const th = Math.max(90, Math.round((canvas.height / Math.max(1, canvas.width)) * tw));
  thumb.width = tw;
  thumb.height = th;
  const tCtx = thumb.getContext('2d');
  let thumbnailDataUrl = '';
  if (tCtx) {
    tCtx.drawImage(canvas, 0, 0, tw, th);
    thumbnailDataUrl = thumb.toDataURL('image/jpeg', 0.55);
  }

  return { signature, thumbnailDataUrl };
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function visualSimilarityPercent(sigA: number[], sigB: number[]): number {
  if (!sigA.length || sigA.length !== sigB.length) return 0;
  let diffSum = 0;
  for (let i = 0; i < sigA.length; i++) {
    diffSum += Math.abs(sigA[i] - sigB[i]);
  }
  const maxDiff = sigA.length * 64;
  const sim = Math.max(0, 1 - diffSum / maxDiff);
  return Math.round(sim * 100);
}

export interface LocalMemoryMatch {
  record: LocationMemoryRecord;
  confidence: number; // 0-100
  matchReason: 'visual' | 'gps' | 'visual+gps';
}

/**
 * Matches the current camera frame (and optional GPS coordinates) against all
 * previously recorded indoor & outdoor location memories — runs 100% locally & offline.
 */
export function findBestLocalPlaceMatch(
  canvas: HTMLCanvasElement | null,
  records: LocationMemoryRecord[],
  gps: { lat: number | null; lng: number | null }
): LocalMemoryMatch | null {
  if (records.length === 0) return null;
  const currentSig = canvas ? extractVisualSignature(canvas).signature : [];

  let best: LocalMemoryMatch | null = null;

  for (const rec of records) {
    const visScore =
      currentSig.length > 0 && rec.visualSignature.length === currentSig.length
        ? visualSimilarityPercent(currentSig, rec.visualSignature)
        : 0;

    let gpsBoost = 0;
    let gpsMatched = false;
    if (
      gps.lat !== null &&
      gps.lng !== null &&
      rec.latitude !== null &&
      rec.longitude !== null
    ) {
      const dist = haversineMeters(gps.lat, gps.lng, rec.latitude, rec.longitude);
      if (dist <= 35) {
        gpsBoost = 25;
        gpsMatched = true;
      } else if (dist <= 90) {
        gpsBoost = 12;
        gpsMatched = true;
      }
    }

    const combined = Math.min(99, visScore + gpsBoost);
    const matchReason: LocalMemoryMatch['matchReason'] =
      visScore >= 72 && gpsMatched
        ? 'visual+gps'
        : gpsMatched && gpsBoost >= 20
          ? 'gps'
          : 'visual';

    if (combined >= 78 && (!best || combined > best.confidence)) {
      best = {
        record: rec,
        confidence: combined,
        matchReason,
      };
    }
  }

  return best;
}

export const DEFAULT_LOCATION_MEMORIES: LocationMemoryRecord[] = [
  {
    id: 'mem-sample-lobby',
    name: 'Transit Station Lobby',
    environment: 'indoor',
    sceneSummary:
      'Wide indoor terrazzo lobby with wooden waiting bench on your left (9 to 10 o\'clock), glass street exit doors straight ahead (12 o\'clock), and reception desk on the right (3 o\'clock).',
    recognizedObjects: [
      'Wooden waiting bench (10 o\'clock)',
      'Yellow wet floor sign (1 o\'clock)',
      'Glass exit doors (12 o\'clock)',
      'Information counter (3 o\'clock)',
    ],
    navigationNotes: 'Keep center-left to clear floor signs and walk straight toward daylight at the glass doors.',
    headingDegrees: 112,
    latitude: null,
    longitude: null,
    visualSignature: [],
    thumbnailDataUrl: '/src/assets/images/scene_indoor_lobby_1796103267867.jpg',
    visitCount: 2,
    createdAt: Date.now() - 86400000 * 2,
    lastVisitedAt: Date.now() - 3600000 * 5,
    autoRecorded: false,
  },
  {
    id: 'mem-sample-crosswalk',
    name: 'Café Corner & Pharmacy Crosswalk',
    environment: 'outdoor',
    sceneSummary:
      'City sidewalk corner with yellow tactile paving curb on the left (11 o\'clock), two dark steel bollards ahead-right (1 o\'clock), parked silver bicycle at 2 o\'clock, and Boots Pharmacy straight across the crosswalk.',
    recognizedObjects: [
      'Yellow tactile paving curb (11 o\'clock)',
      'Two steel bollards (1 o\'clock)',
      'Parked bicycle (2 o\'clock)',
      'Boots Pharmacy across street (12 o\'clock)',
    ],
    navigationNotes: 'Stay left of the bollards, align with yellow tactile bumps, and wait for clear traffic before crossing straight.',
    headingDegrees: 38,
    latitude: null,
    longitude: null,
    visualSignature: [],
    thumbnailDataUrl: '/src/assets/images/scene_city_crosswalk_1796103265179.jpg',
    visitCount: 3,
    createdAt: Date.now() - 86400000 * 4,
    lastVisitedAt: Date.now() - 3600000 * 12,
    autoRecorded: false,
  },
];

export function loadLocationMemories(): LocationMemoryRecord[] {
  if (typeof window === 'undefined') return DEFAULT_LOCATION_MEMORIES;
  try {
    const raw = window.localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return DEFAULT_LOCATION_MEMORIES;
    const parsed = JSON.parse(raw) as LocationMemoryRecord[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_LOCATION_MEMORIES;
    return parsed;
  } catch {
    return DEFAULT_LOCATION_MEMORIES;
  }
}

export function persistLocationMemories(records: LocationMemoryRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    // Keep up to 40 rich records safely inside localStorage quota
    window.localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(records.slice(0, 40)));
  } catch {
    // If thumbnail quota is tight, strip older thumbnails while keeping text & signatures
    try {
      const compact = records.slice(0, 30).map((r, i) =>
        i > 12 ? { ...r, thumbnailDataUrl: '' } : r
      );
      window.localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota failure
    }
  }
}

export function matchMemoryBySpokenQuery(
  query: string,
  records: LocationMemoryRecord[]
): LocationMemoryRecord | null {
  const lower = query.toLowerCase();
  for (const rec of records) {
    const nameLower = rec.name.toLowerCase();
    const words = nameLower.split(/\s+/).filter((w) => w.length >= 3);
    if (lower.includes(nameLower) || words.some((w) => lower.includes(w))) {
      return rec;
    }
  }
  return null;
}

export function inferEnvironmentType(text: string): EnvironmentType {
  const lower = text.toLowerCase();
  const indoorHints = [
    'room',
    'kitchen',
    'bedroom',
    'bathroom',
    'hall',
    'living',
    'lobby',
    'office',
    'corridor',
    'home',
    'house',
    'indoor',
    'stairs',
    'sofa',
    'bed',
    'table',
    'घर',
    'कमरा',
    'किचन',
    'रसोई',
  ];
  return indoorHints.some((h) => lower.includes(h)) ? 'indoor' : 'outdoor';
}
