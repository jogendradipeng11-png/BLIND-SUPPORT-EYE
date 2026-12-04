export type UrgencyLevel = 'clear' | 'caution' | 'danger';

export type PathDirection =
  | 'straight'
  | 'slight_left'
  | 'slight_right'
  | 'turn_left'
  | 'turn_right'
  | 'stop';

export type SafestPathDirection = PathDirection;

export type SpatialZone = 'left' | 'center' | 'right';
export type HeightLevel = 'ground' | 'waist' | 'head';
export type SeverityLevel = 'high' | 'medium' | 'low';

export type FreeCloudModelId = string;
export type LocalVisionModelId =
  | 'local-hybrid-neural-cv'
  | 'local-coco-ssd-lite'
  | 'local-coco-ssd-mobilenet'
  | 'local-corridor-sobel'
  | 'local-motion-hazard'
  | 'local-memory-fingerprint';
export type EnvironmentType = 'indoor' | 'outdoor';

export interface DetectedObstacle {
  id: string;
  name: string;
  clockPosition: string;
  distanceMeters: number;
  distanceSteps: number;
  zone: SpatialZone;
  heightLevel: HeightLevel;
  severity: SeverityLevel;
  avoidanceTip: string;
}

export interface VisibleObject {
  name: string;
  clockPosition: string;
  distanceText: string;
  zone: SpatialZone;
  heightLevel: HeightLevel;
  spatialNote: string;
}

export interface VisionAnalysisResult {
  urgentAlert: string;
  urgencyLevel: UrgencyLevel;
  safestPathDirection: PathDirection;
  directionalTurnCue?: string;
  safestPathInstruction: string;
  sceneSummary: string;
  destinationProgress: string;
  environmentType?: EnvironmentType;
  matchedMemoryName?: string | null;
  lightingCondition: 'bright' | 'moderate' | 'dim';
  obstacles: DetectedObstacle[];
  visibleObjects: VisibleObject[];
  analyzedAt: number;
  source: 'online-gemini' | 'offline-local';
  modelUsed?: string;
}

export interface LocationMemoryRecord {
  id: string;
  name: string;
  environment: EnvironmentType;
  sceneSummary: string;
  recognizedObjects: string[];
  navigationNotes: string;
  headingDegrees: number | null;
  latitude: number | null;
  longitude: number | null;
  visualSignature: number[];
  thumbnailDataUrl: string;
  visitCount: number;
  createdAt: number;
  lastVisitedAt: number;
  autoRecorded: boolean;
}

export interface LensInspectionResult {
  headline: string;
  spokenGuide: string;
  detectedText: string[];
  identifiedEntities: Array<{
    label: string;
    category: string;
    clockPosition: string;
    detail: string;
  }>;
  safetyInstruction: string;
  inspectedAt: number;
  modelUsed?: string;
}

export interface GroundedPlaceLink {
  title: string;
  uri: string;
  reviewSnippets: Array<{ text: string; uri?: string }>;
}

export interface MapsGroundingResult {
  query: string;
  answerText: string;
  places: GroundedPlaceLink[];
  groundedAt: number;
}

export interface HelpAssistResult {
  reassuranceSpoken: string;
  locationDescriptionForCaregiver: string;
  immediateSafetyAction: string;
  assistedAt: number;
}

export interface RouteCoordinate {
  lat: number;
  lng: number;
  label?: string;
}

export interface RouteWaypoint {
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
}

export interface SavedRoute {
  id: string;
  name: string;
  originLabel?: string;
  destination: string;
  totalDistanceText: string;
  estimatedMinutes: number;
  cachedOffline: boolean;
  completedCount?: number;
  lastCompletedAt?: number;
  autoSaved?: boolean;
  routeSource?: 'valhalla-osm' | 'osrm-osm' | 'google-routes' | 'map-plot' | 'offline-preset';
  savedAt?: number;
  coordinates?: RouteCoordinate[];
  steps: RouteWaypoint[];
}

export interface RecordedObstaclePin {
  id: string;
  name: string;
  lat: number;
  lng: number;
  zone: SpatialZone; // Side encountered while walking outbound (left | center | right)
  severity: SeverityLevel;
  distanceMeters: number;
  avoidanceTip: string;
  recordedAt: number;
}

export interface RecordedSafeRoute {
  id: string;
  name: string;
  startedAt: number;
  endedAt: number;
  totalMeters: number;
  path: RouteCoordinate[];
  obstacles: RecordedObstaclePin[];
}

export interface OfflineMapRegion {
  id: string;
  name: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  zoomLevels: number[];
  tileCount: number;
  cachedTileCount: number;
  estimatedSizeMb: number;
  downloadedAt: number;
  landmarkSummary: string;
  groundedPlaces: GroundedPlaceLink[];
}

export interface CalibrationState {
  compassHeading: number | null;
  referenceBearing: number;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  gpsAccuracyMeters: number | null;
  liveStreetAddress?: string | null;
  lastCalibratedAt: number | null;
  calibrationCount: number;
  isCalibrating: boolean;
  precisionLabel: 'Standard' | 'High Precision' | 'Recalibrating';
}

export interface AudioSettings {
  languageCode: string;
  speechRate: number;
  autoScanIntervalSec: number; // 0 = manual, 3 = rapid, 5 = balanced
  spatialEarcons: boolean;
  hapticFeedback: boolean;
  voiceEngine: 'device' | 'gemini';
  cloudVisionModel: FreeCloudModelId; // 'auto' or any catalog model id
  localVisionModel: LocalVisionModelId;
  autoQuotaFailover: boolean;
  announceAllObjectsOnScan: boolean;
  autoRecordMemory: boolean;
  trustedHelperPhone: string;
}

export interface ProviderStatusSummary {
  gemini: boolean;
  xai: boolean;
  groq: boolean;
  nvidia: boolean;
  local: boolean;
}

export interface ModelRuntimeStatus {
  totalModels: number;
  providers: ProviderStatusSummary;
  cooldownModelIds: string[];
  lastAutoSelectedModel: string | null;
  lastFailoverReason: string | null;
}

export type CameraSourceMode = 'live' | 'sample' | 'upload';

export interface SampleCameraScene {
  id: string;
  label: string;
  environment: string;
  imageUrl: string;
  suggestedDestination: string;
  defaultBearing: number;
}

export interface GuidanceLogEntry {
  id: string;
  timestamp: number;
  type: 'alert' | 'answer' | 'lens' | 'maps' | 'calibration' | 'route' | 'help' | 'system';
  text: string;
  urgency?: UrgencyLevel;
}
