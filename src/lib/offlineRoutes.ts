import type { SampleCameraScene, SavedRoute } from '../types/navigation';

export const SAMPLE_CAMERA_SCENES: SampleCameraScene[] = [
  {
    id: 'city-crosswalk',
    label: 'City Crosswalk',
    environment: 'Outdoor sidewalk with tactile curb, bollards, and pharmacy across street',
    imageUrl: '/src/assets/images/scene_city_crosswalk_1796103265179.jpg',
    suggestedDestination: 'Boots Pharmacy across the street',
    defaultBearing: 38,
  },
  {
    id: 'indoor-lobby',
    label: 'Transit Lobby',
    environment: 'Public indoor corridor with wet-floor sign, left bench, and glass exit doors',
    imageUrl: '/src/assets/images/scene_indoor_lobby_1796103267867.jpg',
    suggestedDestination: 'Main glass street exit doors',
    defaultBearing: 112,
  },
  {
    id: 'park-pathway',
    label: 'Park Walkway',
    environment: 'Paved park path with left bench, stone bin, and low right-side tree branch',
    imageUrl: '/src/assets/images/scene_park_pathway_1796103266752.jpg',
    suggestedDestination: 'North Park Gate',
    defaultBearing: 294,
  },
];

export const DEFAULT_OFFLINE_ROUTES: SavedRoute[] = [
  {
    id: 'route-pharmacy',
    name: 'Café Corner to Boots Pharmacy',
    destination: 'Boots Pharmacy across the street',
    totalDistanceText: '65 m',
    estimatedMinutes: 2,
    cachedOffline: true,
    steps: [
      {
        id: 'step-1',
        instruction: 'Keep left of the two steel bollards at 1 o\'clock and follow the yellow tactile paving straight ahead.',
        distanceMeters: 12,
        targetBearing: 38,
        landmarkCue: 'Tactile curb edge underfoot and pedestrian signal pole ahead.',
      },
      {
        id: 'step-2',
        instruction: 'Pause at the tactile curb edge. Listen for pedestrian crossing audio cue and verify traffic has stopped.',
        distanceMeters: 8,
        targetBearing: 38,
        landmarkCue: 'Zebra crossing stripes directly ahead.',
      },
      {
        id: 'step-3',
        instruction: 'Cross straight at 12 o\'clock across the pedestrian crossing to the opposite curb.',
        distanceMeters: 25,
        targetBearing: 40,
        landmarkCue: 'Opposite tactile curb ramp ahead.',
      },
      {
        id: 'step-4',
        instruction: 'Step onto the sidewalk and walk 20 meters straight to the automatic glass pharmacy entrance.',
        distanceMeters: 20,
        targetBearing: 42,
        landmarkCue: 'Blue pharmacy signage overhead and level glass threshold.',
      },
    ],
  },
  {
    id: 'route-lobby-exit',
    name: 'Station Lobby to Street Exit',
    destination: 'Main glass street exit doors',
    totalDistanceText: '32 m',
    estimatedMinutes: 1,
    cachedOffline: true,
    steps: [
      {
        id: 'lobby-1',
        instruction: 'Stay in the center-left terrazzo lane to clear the yellow wet-floor sign at 1 o\'clock.',
        distanceMeters: 10,
        targetBearing: 112,
        landmarkCue: 'Wooden waiting bench along your left at 9 to 10 o\'clock.',
      },
      {
        id: 'lobby-2',
        instruction: 'Continue straight through the wide corridor toward bright daylight from the glass doors.',
        distanceMeters: 14,
        targetBearing: 112,
        landmarkCue: 'Information desk passes along your right at 3 o\'clock.',
      },
      {
        id: 'lobby-3',
        instruction: 'Slow down for the dark entrance floor mat and step straight through the center glass exit doors.',
        distanceMeters: 8,
        targetBearing: 112,
        landmarkCue: 'Textured entrance mat signals 2 steps to threshold.',
      },
    ],
  },
  {
    id: 'route-park-gate',
    name: 'Park Bench to North Gate',
    destination: 'North Park Gate',
    totalDistanceText: '140 m',
    estimatedMinutes: 3,
    cachedOffline: true,
    steps: [
      {
        id: 'park-1',
        instruction: 'Walk slightly left of center along the paved walkway to avoid the low overhanging tree branch on the right.',
        distanceMeters: 15,
        targetBearing: 294,
        landmarkCue: 'Park bench and stone waste bin pass on your left at 10 o\'clock.',
      },
      {
        id: 'park-2',
        instruction: 'Follow the gentle curve to the left while keeping the smooth curb edge within cane reach on your left.',
        distanceMeters: 65,
        targetBearing: 278,
        landmarkCue: 'Open sunlit clearing ahead with footsteps of other walkers.',
      },
      {
        id: 'park-3',
        instruction: 'Continue straight for 60 meters to the paved apron of the North Park Gate exit.',
        distanceMeters: 60,
        targetBearing: 275,
        landmarkCue: 'Traffic sound grows closer near the street gate.',
      },
    ],
  },
];

const STORAGE_KEY = 'clearway_offline_routes_v1';

export function loadSavedRoutes(): SavedRoute[] {
  if (typeof window === 'undefined') return DEFAULT_OFFLINE_ROUTES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_OFFLINE_ROUTES;
    const parsed = JSON.parse(raw) as SavedRoute[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_OFFLINE_ROUTES;
    return parsed;
  } catch {
    return DEFAULT_OFFLINE_ROUTES;
  }
}

export function persistSavedRoutes(routes: SavedRoute[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(routes));
  } catch {
    // Ignore quota errors
  }
}
