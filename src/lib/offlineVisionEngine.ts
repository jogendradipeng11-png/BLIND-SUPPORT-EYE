import type {
  DetectedObstacle,
  PathDirection,
  SavedRoute,
  UrgencyLevel,
  VisibleObject,
  VisionAnalysisResult,
} from '../types/navigation';

/**
 * Local on-device computer-vision safety analyzer that runs 100% offline on
 * live HTML5 Canvas pixel data. Computes Sobel gradient density across Left,
 * Center, and Right walking corridors, head-level overhang contrast, high-visibility
 * caution yellow patches (tactile strips / wet-floor cones), ambient lighting,
 * and frame-to-frame motion delta.
 */
let previousLumaFrame: Uint8ClampedArray | null = null;

export function resetOfflineMotionBaseline() {
  previousLumaFrame = null;
}

export function analyzeFrameOffline(
  canvas: HTMLCanvasElement,
  options: {
    destination?: string;
    activeRoute?: SavedRoute | null;
    activeStepIndex?: number;
    headingDegrees?: number | null;
    localModel?: 'local-corridor-sobel' | 'local-motion-hazard';
  } = {}
): VisionAnalysisResult {
  const localModel = options.localModel ?? 'local-corridor-sobel';
  const motionThreshold = localModel === 'local-motion-hazard' ? 12 : 18;
  const edgeThreshold = localModel === 'local-motion-hazard' ? 26 : 30;
  const sampleW = 160;
  const sampleH = 90;
  const offscreen = document.createElement('canvas');
  offscreen.width = sampleW;
  offscreen.height = sampleH;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });

  if (!ctx) {
    return buildFallbackOfflineResult(options);
  }

  ctx.drawImage(canvas, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

  const luma = new Uint8ClampedArray(sampleW * sampleH);
  let totalLuma = 0;

  // Yellow/amber caution pixel counters per zone (tactile curb, caution sign)
  const yellowCounts = { left: 0, center: 0, right: 0 };

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const idx = (y * sampleW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const yVal = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      luma[y * sampleW + x] = yVal;
      totalLuma += yVal;

      // Detect high-visibility yellow hazard/tactile paving in lower 65%
      if (y > sampleH * 0.35 && r > 175 && g > 145 && b < 95 && r - b > 85) {
        if (x < sampleW / 3) yellowCounts.left++;
        else if (x < (sampleW * 2) / 3) yellowCounts.center++;
        else yellowCounts.right++;
      }
    }
  }

  const avgLuma = totalLuma / (sampleW * sampleH);
  const lightingCondition: 'bright' | 'moderate' | 'dim' =
    avgLuma > 135 ? 'bright' : avgLuma > 68 ? 'moderate' : 'dim';

  // Compute Sobel edge energy in lower-to-mid pedestrian corridor (y: 35% to 92%)
  // and head-height overhang corridor (y: 6% to 32%)
  const edgeEnergy = { left: 0, center: 0, right: 0, headLeft: 0, headRight: 0 };
  const zoneCounts = { left: 0, center: 0, right: 0, headLeft: 0, headRight: 0 };

  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const tl = luma[(y - 1) * sampleW + (x - 1)];
      const tc = luma[(y - 1) * sampleW + x];
      const tr = luma[(y - 1) * sampleW + (x + 1)];
      const ml = luma[y * sampleW + (x - 1)];
      const mr = luma[y * sampleW + (x + 1)];
      const bl = luma[(y + 1) * sampleW + (x - 1)];
      const bc = luma[(y + 1) * sampleW + x];
      const br = luma[(y + 1) * sampleW + (x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.min(255, Math.sqrt(gx * gx + gy * gy) / 4);

      if (y >= sampleH * 0.36 && y <= sampleH * 0.92) {
        if (x < sampleW * 0.34) {
          edgeEnergy.left += mag;
          zoneCounts.left++;
        } else if (x <= sampleW * 0.66) {
          edgeEnergy.center += mag;
          zoneCounts.center++;
        } else {
          edgeEnergy.right += mag;
          zoneCounts.right++;
        }
      } else if (y < sampleH * 0.32) {
        if (x < sampleW * 0.5) {
          edgeEnergy.headLeft += mag;
          zoneCounts.headLeft++;
        } else {
          edgeEnergy.headRight += mag;
          zoneCounts.headRight++;
        }
      }
    }
  }

  const scoreLeft = edgeEnergy.left / Math.max(1, zoneCounts.left);
  const scoreCenter = edgeEnergy.center / Math.max(1, zoneCounts.center);
  const scoreRight = edgeEnergy.right / Math.max(1, zoneCounts.right);
  const scoreHeadRight = edgeEnergy.headRight / Math.max(1, zoneCounts.headRight);

  // Compute frame-to-frame motion in center zone
  let centerMotion = 0;
  if (previousLumaFrame && previousLumaFrame.length === luma.length) {
    let diffSum = 0;
    let count = 0;
    for (let y = Math.floor(sampleH * 0.3); y < Math.floor(sampleH * 0.85); y++) {
      for (let x = Math.floor(sampleW * 0.3); x < Math.floor(sampleW * 0.7); x++) {
        diffSum += Math.abs(luma[y * sampleW + x] - previousLumaFrame[y * sampleW + x]);
        count++;
      }
    }
    centerMotion = diffSum / Math.max(1, count);
  }
  previousLumaFrame = luma;

  const obstacles: DetectedObstacle[] = [];
  const visibleObjects: VisibleObject[] = [];

  // Evaluate center corridor blockage
  const centerBlocked = scoreCenter > edgeThreshold || yellowCounts.center > 28;
  const leftBlocked = scoreLeft > edgeThreshold + 2 || yellowCounts.left > 35;
  const rightBlocked = scoreRight > edgeThreshold + 2 || yellowCounts.right > 28;

  if (centerMotion > motionThreshold) {
    obstacles.push({
      id: 'offline-motion-center',
      name: 'Moving object or pedestrian ahead',
      clockPosition: '12 o\'clock',
      distanceMeters: 2.0,
      distanceSteps: 3,
      zone: 'center',
      heightLevel: 'waist',
      severity: 'high',
      avoidanceTip: 'Pause briefly until forward movement clears.',
    });
  }

  if (yellowCounts.center > 22 || yellowCounts.right > 22 || yellowCounts.left > 32) {
    const zone =
      yellowCounts.center >= yellowCounts.right && yellowCounts.center >= yellowCounts.left
        ? 'center'
        : yellowCounts.right >= yellowCounts.left
          ? 'right'
          : 'left';
    const clock = zone === 'left' ? '10 o\'clock' : zone === 'right' ? '1 o\'clock' : '12 o\'clock';
    obstacles.push({
      id: `offline-yellow-${zone}`,
      name: 'High-visibility yellow caution marker or tactile strip',
      clockPosition: clock,
      distanceMeters: 1.8,
      distanceSteps: 2,
      zone,
      heightLevel: 'ground',
      severity: zone === 'center' ? 'high' : 'medium',
      avoidanceTip:
        zone === 'center'
          ? 'Check underfoot with cane; step around marker.'
          : zone === 'right'
            ? 'Keep slightly left of yellow floor marker.'
            : 'Follow tactile edge carefully on your left.',
    });
    visibleObjects.push({
      name: 'Yellow tactile strip or floor warning sign',
      clockPosition: clock,
      distanceText: '1.8 meters (2 steps)',
      zone,
      heightLevel: 'ground',
      spatialNote: 'Detected locally via high-visibility yellow contrast signature.',
    });
  }

  if (scoreCenter > 29) {
    obstacles.push({
      id: 'offline-center-obstruction',
      name: 'Dense structural object or vertical barrier',
      clockPosition: '12 o\'clock',
      distanceMeters: 1.6,
      distanceSteps: 2,
      zone: 'center',
      heightLevel: 'waist',
      severity: 'high',
      avoidanceTip: scoreLeft < scoreRight ? 'Sidestep two paces left.' : 'Sidestep two paces right.',
    });
  }

  if (scoreRight > 30) {
    obstacles.push({
      id: 'offline-right-edge',
      name: 'Right-side obstruction or street furniture',
      clockPosition: '2 o\'clock',
      distanceMeters: 1.5,
      distanceSteps: 2,
      zone: 'right',
      heightLevel: 'waist',
      severity: 'medium',
      avoidanceTip: 'Hold center-left to maintain clear elbow clearance.',
    });
    visibleObjects.push({
      name: 'Right corridor surface or fixture',
      clockPosition: '2 o\'clock',
      distanceText: '1.5 meters (2 steps)',
      zone: 'right',
      heightLevel: 'waist',
      spatialNote: 'High vertical edge density detected along right margin.',
    });
  }

  if (scoreLeft > 30) {
    obstacles.push({
      id: 'offline-left-edge',
      name: 'Left-side boundary or seated structure',
      clockPosition: '10 o\'clock',
      distanceMeters: 1.7,
      distanceSteps: 2,
      zone: 'left',
      heightLevel: 'waist',
      severity: 'low',
      avoidanceTip: 'Stay slightly right of the left boundary.',
    });
    visibleObjects.push({
      name: 'Left boundary wall, curb, or bench',
      clockPosition: '10 o\'clock',
      distanceText: '1.7 meters (2 steps)',
      zone: 'left',
      heightLevel: 'waist',
      spatialNote: 'Continuous structural edge detected on left flank.',
    });
  }

  if (scoreHeadRight > 34) {
    obstacles.push({
      id: 'offline-head-right',
      name: 'Low overhead structure or foliage',
      clockPosition: '1 o\'clock',
      distanceMeters: 2.0,
      distanceSteps: 3,
      zone: 'right',
      heightLevel: 'head',
      severity: 'medium',
      avoidanceTip: 'Keep head clear by walking slightly left.',
    });
    visibleObjects.push({
      name: 'Upper-right overhang or canopy',
      clockPosition: '1 o\'clock',
      distanceText: '2 meters (3 steps)',
      zone: 'right',
      heightLevel: 'head',
      spatialNote: 'Dense upper-frame contrast detected near head height.',
    });
  }

  // Always add ground corridor openness reading for spatial awareness
  const clearestZone =
    scoreCenter <= scoreLeft && scoreCenter <= scoreRight
      ? 'center'
      : scoreLeft <= scoreRight
        ? 'left'
        : 'right';

  visibleObjects.push({
    name:
      clearestZone === 'center'
        ? 'Open central walking lane'
        : clearestZone === 'left'
          ? 'Clearer walking corridor on left'
          : 'Clearer walking corridor on right',
    clockPosition:
      clearestZone === 'center' ? '12 o\'clock' : clearestZone === 'left' ? '11 o\'clock' : '1 o\'clock',
    distanceText: '2 to 4 meters ahead',
    zone: clearestZone,
    heightLevel: 'ground',
    spatialNote: 'Lowest obstacle edge density measured in local offline vision pass.',
  });

  if (lightingCondition === 'dim') {
    visibleObjects.push({
      name: 'Low-light area ahead',
      clockPosition: '12 o\'clock',
      distanceText: 'Immediate surroundings',
      zone: 'center',
      heightLevel: 'ground',
      spatialNote: 'Ambient light is dim; reduce walking pace and use tactile probe.',
    });
  }

  let safestPathDirection: PathDirection = 'straight';
  let urgencyLevel: UrgencyLevel = 'clear';
  let urgentAlert = 'Offline scan: center corridor appears clearest. Proceed straight carefully.';

  if (centerMotion > motionThreshold) {
    safestPathDirection = 'stop';
    urgencyLevel = 'danger';
    urgentAlert = 'Pause now. Movement detected directly ahead at 12 o\'clock.';
  } else if (centerBlocked && leftBlocked && rightBlocked) {
    safestPathDirection = 'stop';
    urgencyLevel = 'danger';
    urgentAlert = 'Slow down and check ahead. Obstacles detected across all lanes.';
  } else if (centerBlocked || yellowCounts.center > 22) {
    if (scoreLeft <= scoreRight) {
      safestPathDirection = 'slight_left';
      urgencyLevel = 'caution';
      urgentAlert = 'Bear slightly left. Obstacle or marker ahead at 12 o\'clock.';
    } else {
      safestPathDirection = 'slight_right';
      urgencyLevel = 'caution';
      urgentAlert = 'Bear slightly right. Obstacle or marker ahead at 12 o\'clock.';
    }
  } else if (rightBlocked && !leftBlocked) {
    safestPathDirection = 'slight_left';
    urgencyLevel = 'caution';
    urgentAlert = 'Keep slightly left. Obstruction detected along 2 o\'clock.';
  } else if (leftBlocked && !rightBlocked) {
    safestPathDirection = 'slight_right';
    urgencyLevel = 'caution';
    urgentAlert = 'Keep slightly right. Boundary close on 10 o\'clock.';
  }

  const activeStep =
    options.activeRoute && options.activeStepIndex !== undefined
      ? options.activeRoute.steps[options.activeStepIndex]
      : null;

  const destinationProgress = activeStep
    ? `Offline cached route to ${options.activeRoute?.destination}: Step ${(options.activeStepIndex ?? 0) + 1} — ${activeStep.instruction}`
    : options.destination
      ? `Offline compass tracking active toward ${options.destination}. Maintain your calibrated heading.`
      : 'Offline local obstacle detection active. No network connection required.';

  return {
    urgentAlert,
    urgencyLevel,
    safestPathDirection,
    safestPathInstruction:
      safestPathDirection === 'straight'
        ? 'The central lane shows the cleanest open surface. Walk straight at a steady pace.'
        : safestPathDirection === 'slight_left'
          ? 'Shift one step to 11 o\'clock where the floor path is most open.'
          : safestPathDirection === 'slight_right'
            ? 'Shift one step to 1 o\'clock where the floor path is most open.'
            : 'Pause and sweep ahead before advancing; high density detected across the lane.',
    sceneSummary: `On-device offline vision active in ${lightingCondition} lighting. Clearest floor lane measured at ${
      clearestZone === 'center' ? '12 o\'clock' : clearestZone === 'left' ? '11 o\'clock' : '1 o\'clock'
    }.`,
    destinationProgress,
    lightingCondition,
    obstacles,
    visibleObjects,
    analyzedAt: Date.now(),
    source: 'offline-local',
    modelUsed: localModel,
  };
}

function buildFallbackOfflineResult(options: { destination?: string }): VisionAnalysisResult {
  return {
    urgentAlert: 'Offline mode active. Keep camera steady for local obstacle checks.',
    urgencyLevel: 'caution',
    safestPathDirection: 'straight',
    safestPathInstruction: 'Proceed slowly and tap Scan Now once the camera image stabilizes.',
    sceneSummary: 'On-device offline safety fallback is active.',
    destinationProgress: options.destination
      ? `Tracking saved direction toward ${options.destination}.`
      : 'Ready for offline guidance.',
    lightingCondition: 'moderate',
    obstacles: [],
    visibleObjects: [],
    analyzedAt: Date.now(),
    source: 'offline-local',
  };
}
