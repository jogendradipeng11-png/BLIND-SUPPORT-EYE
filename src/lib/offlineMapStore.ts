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
