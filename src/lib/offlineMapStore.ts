import type { GroundedPlaceLink, OfflineMapRegion } from '../types/navigation';

const REGIONS_STORAGE_KEY = 'clearway_offline_map_regions_v1';
export const OFFLINE_TILE_CACHE_NAME = 'clearway-offline-maps-v1';

export interface PresetRegionOption {
  id: string;
  name: string;
  lat: number;
  lng: number;
  description: string;
}

export const PRESET_MAP_REGIONS: PresetRegionOption[] = [
  {
    id: 'preset-london-central',
    name: 'Central London Pedestrian Core',
    lat: 51.5074,
    lng: -0.1278,
    description: 'Westminster, Covent Garden, transit stations & high-street crossings',
  },
  {
    id: 'preset-nyc-midtown',
    name: 'Midtown Manhattan Grid',
    lat: 40.7549,
    lng: -73.984,
    description: 'Accessible sidewalk grid, Penn Station, Bryant Park & pharmacies',
  },
  {
    id: 'preset-sf-market',
    name: 'San Francisco Market Street',
    lat: 37.7819,
    lng: -122.4048,
    description: 'BART transit corridor, Yerba Buena & downtown crosswalks',
  },
  {
    id: 'preset-delhi-cp',
    name: 'New Delhi Connaught Place',
    lat: 28.6315,
    lng: 77.2167,
    description: 'Inner circle pedestrian colonnades, Rajiv Chowk Metro & clinics',
  },
];

export function loadOfflineMapRegions(): OfflineMapRegion[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(REGIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfflineMapRegion[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistOfflineMapRegions(regions: OfflineMapRegion[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REGIONS_STORAGE_KEY, JSON.stringify(regions));
  } catch {
    // Ignore storage quota errors
  }
}

export function latLngToTile(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const latRad = (lat * Math.PI) / 180;
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

export function getTileUrlsForRegion(
  centerLat: number,
  centerLng: number,
  radiusKm: number,
  zoomLevels: number[] = [14, 15]
): string[] {
  const urls: string[] = [];
  for (const z of zoomLevels) {
    const center = latLngToTile(centerLat, centerLng, z);
    // Tile span around center scales cleanly with radius while staying fast & respectful of tile servers
    const span = z === 14 ? Math.max(1, Math.min(2, Math.ceil(radiusKm / 2))) : Math.max(1, Math.min(3, Math.ceil(radiusKm / 1.5)));
    for (let dx = -span; dx <= span; dx++) {
      for (let dy = -span; dy <= span; dy++) {
        const tx = center.x + dx;
        const ty = center.y + dy;
        urls.push(`https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`);
      }
    }
  }
  return urls;
}

/**
 * Downloads real map tiles for the selected geographic region into the browser
 * Cache Storage API (works offline with Service Worker) and saves region metadata
 * + Google Maps Grounding landmarks into localStorage for 100% offline navigation.
 */
export async function downloadOfflineMapRegion(
  params: {
    name: string;
    centerLat: number;
    centerLng: number;
    radiusKm: number;
    landmarkSummary: string;
    groundedPlaces: GroundedPlaceLink[];
  },
  onProgress?: (completed: number, total: number) => void
): Promise<OfflineMapRegion> {
  const zoomLevels = [14, 15];
  const tileUrls = getTileUrlsForRegion(params.centerLat, params.centerLng, params.radiusKm, zoomLevels);
  const total = tileUrls.length;
  let cachedCount = 0;

  let cache: Cache | null = null;
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      cache = await window.caches.open(OFFLINE_TILE_CACHE_NAME);
    } catch {
      cache = null;
    }
  }

  for (let i = 0; i < tileUrls.length; i++) {
    const url = tileUrls[i];
    if (cache) {
      try {
        const existing = await cache.match(url);
        if (existing) {
          cachedCount++;
        } else {
          // Use no-cors opaque caching so OSM raster tiles persist cleanly in Cache API for offline rendering
          const req = new Request(url, { mode: 'no-cors' });
          const resp = await fetch(req);
          await cache.put(url, resp);
          cachedCount++;
        }
      } catch {
        // Continue caching remaining tiles even if an individual tile fails
      }
    }
    onProgress?.(i + 1, total);
  }

  const estimatedSizeMb = Number(
    Math.max(0.4, cachedCount * 0.032 + params.groundedPlaces.length * 0.02).toFixed(2)
  );

  const region: OfflineMapRegion = {
    id: `region-${Date.now()}`,
    name: params.name,
    centerLat: params.centerLat,
    centerLng: params.centerLng,
    radiusKm: params.radiusKm,
    zoomLevels,
    tileCount: total,
    cachedTileCount: cachedCount,
    estimatedSizeMb,
    downloadedAt: Date.now(),
    landmarkSummary: params.landmarkSummary,
    groundedPlaces: params.groundedPlaces,
  };

  return region;
}

export async function removeOfflineMapRegionCache(region: OfflineMapRegion): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(OFFLINE_TILE_CACHE_NAME);
    const urls = getTileUrlsForRegion(
      region.centerLat,
      region.centerLng,
      region.radiusKm,
      region.zoomLevels
    );
    await Promise.all(urls.map((u) => cache.delete(u)));
  } catch {
    // Ignore cache cleanup errors
  }
}

/** Exact Web Mercator world pixel coordinates (256px tile size) for sub-pixel map markers & polylines */
export function latLngToWorldPx(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const scale = 256 * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export function worldPxToLatLng(x: number, y: number, zoom: number): { lat: number; lng: number } {
  const scale = 256 * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

export function haversineDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function calculateBearingDegrees(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): number {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLng = ((to.lng - from.lng) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return Math.round((deg + 360) % 360);
}

export function cardinalFromBearing(deg: number): string {
  const dirs = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

/** Cache close-up street tiles (zoom 16 & 17) along a saved route so it stays visible offline */
export async function cacheRouteTilesOffline(
  coords: Array<{ lat: number; lng: number }>
): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window) || coords.length === 0) return 0;
  try {
    const cache = await window.caches.open(OFFLINE_TILE_CACHE_NAME);
    const urlSet = new Set<string>();
    for (const pt of coords) {
      for (const z of [16, 17]) {
        const t = latLngToTile(pt.lat, pt.lng, z);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            urlSet.add(`https://tile.openstreetmap.org/${z}/${t.x + dx}/${t.y + dy}.png`);
          }
        }
      }
    }
    const urls = Array.from(urlSet).slice(0, 48);
    let cached = 0;
    await Promise.all(
      urls.map(async (url) => {
        try {
          const hit = await cache.match(url);
          if (hit) {
            cached++;
            return;
          }
          const resp = await fetch(new Request(url, { mode: 'no-cors' }));
          await cache.put(url, resp);
          cached++;
        } catch {
          // Ignore individual tile fetch failure
        }
      })
    );
    return cached;
  } catch {
    return 0;
  }
}

