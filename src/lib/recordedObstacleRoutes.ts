import type {
  RecordedObstaclePin,
  RecordedSafeRoute,
  RouteCoordinate,
  SpatialZone,
} from '../types/navigation';
import { haversineDistanceMeters } from './offlineMapStore';

const RECORDED_SAFE_ROUTES_KEY = 'clearway_recorded_safe_routes_v1';

export function loadRecordedSafeRoutes(): RecordedSafeRoute[] {
  try {
    const raw = localStorage.getItem(RECORDED_SAFE_ROUTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecordedSafeRoute[]) : [];
  } catch {
    return [];
  }
}

export function persistRecordedSafeRoutes(routes: RecordedSafeRoute[]): void {
  try {
    localStorage.setItem(RECORDED_SAFE_ROUTES_KEY, JSON.stringify(routes.slice(0, 25)));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Mirrors left/right side when walking back along the exact same recorded path:
 * An obstacle passed on your LEFT going out will be on your RIGHT coming back!
 */
export function mirrorZoneForReturn(zone: SpatialZone): SpatialZone {
  if (zone === 'left') return 'right';
  if (zone === 'right') return 'left';
  return 'center';
}

export function computeRecordedPathMeters(path: RouteCoordinate[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += haversineDistanceMeters(path[i - 1], path[i]);
  }
  return Math.round(total);
}

export function buildReverseReturnPath(route: RecordedSafeRoute): RouteCoordinate[] {
  return [...route.path].reverse();
}

export function buildReturnObstacleWarning(
  pin: RecordedObstaclePin,
  distanceMeters?: number
): {
  returnSide: SpatialZone;
  spokenMessage: string;
  avoidCue: string;
} {
  const returnSide = mirrorZoneForReturn(pin.zone);
  const avoidCue =
    returnSide === 'left'
      ? 'keep slightly right'
      : returnSide === 'right'
        ? 'keep slightly left'
        : 'slow down and step carefully around it';

  const distPart =
    typeof distanceMeters === 'number' && Number.isFinite(distanceMeters)
      ? ` about ${Math.max(1, Math.round(distanceMeters))} meters ahead`
      : ' ahead on this path';

  const sidePart =
    returnSide === 'center' ? 'directly ahead' : `on your ${returnSide}`;

  const spokenMessage = `Safe return warning: recorded ${pin.name.toLowerCase()}${distPart}, ${sidePart} — ${avoidCue}.`;
  return {
    returnSide,
    spokenMessage,
    avoidCue,
  };
}
