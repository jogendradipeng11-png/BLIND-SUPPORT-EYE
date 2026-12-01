export type UrgencyLevel = 'clear' | 'caution' | 'danger';

export type PathDirection =
  | 'straight'
  | 'slight_left'
  | 'slight_right'
  | 'turn_left'
  | 'turn_right'
  | 'stop';

export type SpatialZone = 'left' | 'center' | 'right';
export type HeightLevel = 'ground' | 'waist' | 'head';
export type SeverityLevel = 'high' | 'medium' | 'low';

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
  safestPathInstruction: string;
  sceneSummary: string;
  destinationProgress: string;
  lightingCondition: 'bright' | 'moderate' | 'dim';
  obstacles: DetectedObstacle[];
  visibleObjects: VisibleObject[];
  analyzedAt: number;
  source: 'online-gemini' | 'offline-local';
}

export interface RouteWaypoint {
  id: string;
  instruction: string;
  distanceMeters: number;
  targetBearing: number;
  landmarkCue: string;
}

export interface SavedRoute {
  id: string;
  name: string;
  destination: string;
  totalDistanceText: string;
  estimatedMinutes: number;
  cachedOffline: boolean;
  steps: RouteWaypoint[];
}

export interface CalibrationState {
  compassHeading: number | null;
  referenceBearing: number;
  gpsAccuracyMeters: number | null;
  lastCalibratedAt: number | null;
  calibrationCount: number;
  isCalibrating: boolean;
  precisionLabel: 'Standard' | 'High Precision' | 'Recalibrating';
}

export interface AudioSettings {
  speechRate: number;
  autoScanIntervalSec: number; // 0 = manual, 3 = rapid, 5 = balanced
  spatialEarcons: boolean;
  hapticFeedback: boolean;
  voiceEngine: 'device' | 'gemini';
  announceAllObjectsOnScan: boolean;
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
  type: 'alert' | 'answer' | 'calibration' | 'route' | 'system';
  text: string;
  urgency?: UrgencyLevel;
}
