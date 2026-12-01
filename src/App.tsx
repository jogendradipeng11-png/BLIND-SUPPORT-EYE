import { useCallback, useEffect, useRef, useState } from 'react';
import { Header, type WorkspaceSection } from './components/Header';
import { CameraEyesViewport } from './components/CameraEyesViewport';
import { GuidanceControlsBar } from './components/GuidanceControlsBar';
import { SurroundingsPanel } from './components/SurroundingsPanel';
import { MobileBottomBar } from './components/MobileBottomBar';
import { audioEngine } from './lib/audioEngine';
import { analyzeFrameOffline, resetOfflineMotionBaseline } from './lib/offlineVisionEngine';
import {
  SAMPLE_CAMERA_SCENES,
  loadSavedRoutes,
  persistSavedRoutes,
} from './lib/offlineRoutes';
import type {
  AudioSettings,
  CalibrationState,
  CameraSourceMode,
  GuidanceLogEntry,
  SampleCameraScene,
  SavedRoute,
  VisionAnalysisResult,
} from './types/navigation';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function App() {
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('guidance');
  const [isDarkTheme, setIsDarkTheme] = useState(true);

  // Camera & visual source state
  const [cameraMode, setCameraMode] = useState<CameraSourceMode>('sample');
  const [activeSample, setActiveSample] = useState<SampleCameraScene>(SAMPLE_CAMERA_SCENES[0]);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // Navigation & connectivity state
  const [offlineMode, setOfflineMode] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [isGuidanceActive, setIsGuidanceActive] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [destination, setDestination] = useState(SAMPLE_CAMERA_SCENES[0].suggestedDestination);
  const [analysis, setAnalysis] = useState<VisionAnalysisResult | null>(null);
  const [apiNotice, setApiNotice] = useState<string | null>(null);

  // Saved offline routes
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>(() => loadSavedRoutes());
  const [activeRouteId, setActiveRouteId] = useState<string | null>(
    () => loadSavedRoutes()[0]?.id ?? null
  );
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  // Precision calibration & sensors
  const [calibration, setCalibration] = useState<CalibrationState>({
    compassHeading: null,
    referenceBearing: SAMPLE_CAMERA_SCENES[0].defaultBearing,
    gpsAccuracyMeters: null,
    lastCalibratedAt: null,
    calibrationCount: 0,
    isCalibrating: false,
    precisionLabel: 'Standard',
  });

  // Voice & Audio preferences
  const [audioSettings, setAudioSettings] = useState<AudioSettings>({
    speechRate: 1.15,
    autoScanIntervalSec: 5,
    spatialEarcons: true,
    hapticFeedback: true,
    voiceEngine: 'device',
    announceAllObjectsOnScan: false,
  });

  // Voice command recognition state
  const [isListening, setIsListening] = useState(false);
  const [transcriptPreview, setTranscriptPreview] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    );

  // Screen-reader announcements & log history
  const [politeAnnouncement, setPoliteAnnouncement] = useState('');
  const [assertiveAnnouncement, setAssertiveAnnouncement] = useState('');
  const [logs, setLogs] = useState<GuidanceLogEntry[]>([]);

  const scanningLockRef = useRef(false);
  const lastSpokenAlertRef = useRef('');

  const appendLog = useCallback(
    (type: GuidanceLogEntry['type'], text: string, urgency?: VisionAnalysisResult['urgencyLevel']) => {
      setLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: Date.now(),
          type,
          text,
          urgency,
        },
        ...prev.slice(0, 19),
      ]);
    },
    []
  );

  const speakMessage = useCallback(
    (text: string, options?: { urgent?: boolean; logType?: GuidanceLogEntry['type']; urgency?: VisionAnalysisResult['urgencyLevel'] }) => {
      const urgent = options?.urgent ?? false;
      if (urgent) {
        setAssertiveAnnouncement(text);
        lastSpokenAlertRef.current = text;
      } else {
        setPoliteAnnouncement(text);
      }
      if (options?.logType) {
        appendLog(options.logType, text, options.urgency);
      }
      void audioEngine.speak(text, {
        priority: urgent ? 'urgent' : 'normal',
        rate: audioSettings.speechRate,
        useGeminiTts: audioSettings.voiceEngine === 'gemini',
        offlineMode,
      });
    },
    [appendLog, audioSettings.speechRate, audioSettings.voiceEngine, offlineMode]
  );

  // Sync Tailwind v4 dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDarkTheme) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDarkTheme]);

  // Listen for OS/Browser online & offline transitions so connectivity never breaks guidance
  useEffect(() => {
    const handleOffline = () => {
      setOfflineMode(true);
      audioEngine.playModeToggleTone(true, audioSettings.spatialEarcons);
      speakMessage(
        'Network connection lost. Offline Mode enabled automatically. Local obstacle detection and saved routes remain active.',
        { urgent: true, logType: 'system' }
      );
    };
    const handleOnline = () => {
      setPoliteAnnouncement('Internet connection restored. You may switch back to Online Mode whenever ready.');
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [audioSettings.spatialEarcons, speakMessage]);

  // Listen for live compass heading on mobile devices
  useEffect(() => {
    const handleOrientation = (e: DeviceOrientationEvent) => {
      const webkitHeading = (e as DeviceOrientationEvent & { webkitCompassHeading?: number })
        .webkitCompassHeading;
      if (typeof webkitHeading === 'number' && !Number.isNaN(webkitHeading)) {
        setCalibration((prev) => ({ ...prev, compassHeading: Math.round(webkitHeading) }));
      } else if (typeof e.alpha === 'number' && !Number.isNaN(e.alpha)) {
        const heading = Math.round((360 - e.alpha) % 360);
        setCalibration((prev) => ({ ...prev, compassHeading: heading }));
      }
    };
    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, []);

  // Cleanup camera stream & speech on unmount
  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      audioEngine.stopSpeech();
    };
  }, []);

  const stopLiveCamera = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const startLiveCamera = useCallback(
    async (requestedFacing: 'environment' | 'user' = facingMode) => {
      setCameraError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const msg =
          'Live camera is not available in this browser context. Using interactive street and indoor test scenes instead.';
        setCameraError(msg);
        speakMessage(msg, { urgent: true, logType: 'system' });
        return;
      }

      stopLiveCamera();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        mediaStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraMode('live');
        setFacingMode(requestedFacing);
        resetOfflineMotionBaseline();
        speakMessage(
          `Live ${requestedFacing === 'environment' ? 'rear' : 'front'} camera eyes active. Double tap the camera view anytime to recalibrate.`,
          { urgent: true, logType: 'system' }
        );
      } catch {
        const msg =
          'Camera permission was declined or no camera was detected. You can continue using test scenes or upload a photo.';
        setCameraError(msg);
        setCameraMode('sample');
        speakMessage(msg, { urgent: true, logType: 'system' });
      }
    },
    [facingMode, speakMessage, stopLiveCamera]
  );

  // Capture current visible camera/image frame onto offscreen canvas for both Online Gemini & Offline Local CV
  const captureCurrentFrame = useCallback((): {
    canvas: HTMLCanvasElement;
    dataUrl: string;
  } | null => {
    if (!captureCanvasRef.current) {
      captureCanvasRef.current = document.createElement('canvas');
    }
    const canvas = captureCanvasRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    if (cameraMode === 'live' && videoRef.current && videoRef.current.videoWidth > 0) {
      const vw = videoRef.current.videoWidth;
      const vh = videoRef.current.videoHeight;
      const targetW = Math.min(768, vw);
      const targetH = Math.round((vh / vw) * targetW);
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.drawImage(videoRef.current, 0, 0, targetW, targetH);
      return { canvas, dataUrl: canvas.toDataURL('image/jpeg', 0.78) };
    }

    if (imageRef.current && imageRef.current.complete && imageRef.current.naturalWidth > 0) {
      const iw = imageRef.current.naturalWidth;
      const ih = imageRef.current.naturalHeight;
      const targetW = Math.min(768, iw);
      const targetH = Math.round((ih / iw) * targetW);
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.drawImage(imageRef.current, 0, 0, targetW, targetH);
      return { canvas, dataUrl: canvas.toDataURL('image/jpeg', 0.78) };
    }

    return null;
  }, [cameraMode]);

  // Core spatial scan handler (Online Gemini Vision OR 100% Offline Local Canvas Vision)
  const runSpatialScan = useCallback(
    async (options: {
      recalibrated?: boolean;
      manualTrigger?: boolean;
      forceOffline?: boolean;
    } = {}) => {
      if (scanningLockRef.current) return;
      const frame = captureCurrentFrame();
      if (!frame) {
        if (options.manualTrigger) {
          speakMessage('Camera frame is still loading. Please try scanning again in a moment.', {
            urgent: true,
          });
        }
        return;
      }

      scanningLockRef.current = true;
      setIsScanning(true);
      setApiNotice(null);

      const useOffline = options.forceOffline ?? offlineMode;
      const activeRoute = savedRoutes.find((r) => r.id === activeRouteId) ?? null;

      try {
        let result: VisionAnalysisResult;

        if (useOffline) {
          result = analyzeFrameOffline(frame.canvas, {
            destination,
            activeRoute,
            activeStepIndex,
            headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
          });
        } else {
          const res = await fetch('/api/vision/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: frame.dataUrl,
              mimeType: 'image/jpeg',
              destination,
              headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
              recalibrated: Boolean(options.recalibrated),
            }),
          });

          if (!res.ok) {
            const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(errPayload.error || `Server error ${res.status}`);
          }
          result = (await res.json()) as VisionAnalysisResult;
        }

        setAnalysis(result);

        // Fire immediate directional stereo spatial earcon based on highest-severity obstacle
        const primaryHazard =
          result.obstacles.find((o) => o.severity === 'high') || result.obstacles[0];

        if (primaryHazard) {
          audioEngine.playObstacleEarcon(
            primaryHazard.zone,
            primaryHazard.severity,
            audioSettings
          );
        } else {
          audioEngine.playClearPathChime(audioSettings.spatialEarcons);
        }

        // Compose spoken output: always lead with fast urgent adjustment alert
        let spoken = result.urgentAlert;
        if (options.manualTrigger) {
          spoken = `${result.urgentAlert} ${result.safestPathInstruction}`;
          if (audioSettings.announceAllObjectsOnScan && result.visibleObjects.length > 0) {
            const objSnippet = result.visibleObjects
              .slice(0, 5)
              .map((o) => `${o.name} at ${o.clockPosition}`)
              .join(', ');
            spoken += ` Visible nearby: ${objSnippet}.`;
          }
        }

        speakMessage(spoken, {
          urgent: result.urgencyLevel !== 'clear' || Boolean(options.manualTrigger),
          logType: 'alert',
          urgency: result.urgencyLevel,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to reach vision service.';
        setApiNotice(message);
        speakMessage(
          `${message} You can toggle Offline Mode for continuous on-device obstacle guidance.`,
          { urgent: true, logType: 'system' }
        );
      } finally {
        scanningLockRef.current = false;
        setIsScanning(false);
      }
    },
    [
      activeRouteId,
      activeStepIndex,
      audioSettings,
      calibration.compassHeading,
      calibration.referenceBearing,
      captureCurrentFrame,
      destination,
      offlineMode,
      savedRoutes,
      speakMessage,
    ]
  );

  // Continuous live guidance interval when Guidance is active
  useEffect(() => {
    if (!isGuidanceActive || audioSettings.autoScanIntervalSec <= 0) return;
    const id = window.setInterval(() => {
      void runSpatialScan({ manualTrigger: false });
    }, audioSettings.autoScanIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [isGuidanceActive, audioSettings.autoScanIntervalSec, runSpatialScan]);

  // Double-tap / 1-tap Precision Navigation Recalibration
  const handleRecalibrate = useCallback(() => {
    audioEngine.playRecalibrationChime(audioSettings);
    resetOfflineMotionBaseline();

    setCalibration((prev) => ({
      ...prev,
      isCalibrating: true,
      precisionLabel: 'Recalibrating',
    }));

    const finishRecalibration = (gpsAcc: number | null) => {
      setCalibration((prev) => {
        const lockedBearing = prev.compassHeading ?? prev.referenceBearing;
        const nextCount = prev.calibrationCount + 1;
        const accuracyText = gpsAcc !== null ? ` GPS accuracy within ${Math.round(gpsAcc)} meters.` : '';
        speakMessage(
          `Navigation recalibrated. High precision locked at ${lockedBearing} degrees.${accuracyText} Scanning immediate path now.`,
          { urgent: true, logType: 'calibration' }
        );
        return {
          ...prev,
          referenceBearing: lockedBearing,
          gpsAccuracyMeters: gpsAcc ?? prev.gpsAccuracyMeters,
          lastCalibratedAt: Date.now(),
          calibrationCount: nextCount,
          isCalibrating: false,
          precisionLabel: 'High Precision',
        };
      });

      window.setTimeout(() => {
        void runSpatialScan({ recalibrated: true, manualTrigger: true });
      }, 350);
    };

    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      let settled = false;
      const fallbackTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          finishRecalibration(null);
        }
      }, 1600);

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(fallbackTimer);
            finishRecalibration(pos.coords.accuracy);
          }
        },
        () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(fallbackTimer);
            finishRecalibration(null);
          }
        },
        { enableHighAccuracy: true, timeout: 1500, maximumAge: 0 }
      );
    } else {
      window.setTimeout(() => finishRecalibration(null), 450);
    }
  }, [audioSettings, runSpatialScan, speakMessage]);

  // Ask Camera Eyes a spoken or typed question
  const handleAskCamera = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (!trimmed) return;

      const frame = captureCurrentFrame();
      if (!frame) {
        speakMessage('Camera feed is not ready yet. Select a camera source first.', { urgent: true });
        return;
      }

      setIsAsking(true);
      setApiNotice(null);

      try {
        if (offlineMode) {
          const local = analyzeFrameOffline(frame.canvas, {
            destination,
            activeRoute: savedRoutes.find((r) => r.id === activeRouteId) ?? null,
            activeStepIndex,
            headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
          });
          setAnalysis(local);
          const reply = `Offline camera response: ${local.urgentAlert} ${local.safestPathInstruction} ${local.destinationProgress}`;
          speakMessage(reply, { urgent: true, logType: 'answer' });
          return;
        }

        const res = await fetch('/api/vision/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: frame.dataUrl,
            mimeType: 'image/jpeg',
            question: trimmed,
            destination,
            headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
          }),
        });

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || `Server error ${res.status}`);
        }

        const data = (await res.json()) as {
          spokenAnswer: string;
          actionHint: string;
          safestPathDirection: VisionAnalysisResult['safestPathDirection'];
        };

        setAnalysis((prev) =>
          prev
            ? {
                ...prev,
                urgentAlert: data.actionHint || prev.urgentAlert,
                safestPathDirection: data.safestPathDirection || prev.safestPathDirection,
              }
            : prev
        );

        speakMessage(data.spokenAnswer, { urgent: true, logType: 'answer' });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to answer camera question.';
        setApiNotice(message);
        speakMessage(message, { urgent: true, logType: 'system' });
      } finally {
        setIsAsking(false);
      }
    },
    [
      activeRouteId,
      activeStepIndex,
      calibration.compassHeading,
      calibration.referenceBearing,
      captureCurrentFrame,
      destination,
      offlineMode,
      savedRoutes,
      speakMessage,
    ]
  );

  // Read every visible object aloud in clock-face order
  const handleReadAllObjects = useCallback(() => {
    if (!analysis || analysis.visibleObjects.length === 0) {
      speakMessage('No surrounding objects scanned yet. Scanning your view now.', { urgent: true });
      void runSpatialScan({ manualTrigger: true });
      return;
    }

    const lines = analysis.visibleObjects.map(
      (obj) =>
        `${obj.name} at ${obj.clockPosition}, ${obj.distanceText}, ${obj.heightLevel} level. ${obj.spatialNote}`
    );
    const fullText = `Surroundings inventory: ${analysis.visibleObjects.length} visible objects. ${lines.join(' ')}`;
    speakMessage(fullText, { urgent: true, logType: 'answer' });
  }, [analysis, runSpatialScan, speakMessage]);

  const handleToggleOfflineMode = useCallback(() => {
    setOfflineMode((prev) => {
      const next = !prev;
      audioEngine.playModeToggleTone(next, audioSettings.spatialEarcons);
      speakMessage(
        next
          ? 'Offline Mode enabled. On-device obstacle detection, stereo audio cues, and cached routes are active without internet.'
          : 'Online Mode enabled. Live AI camera explanation and detailed object recognition are active.',
        { urgent: true, logType: 'system' }
      );
      return next;
    });
  }, [audioSettings.spatialEarcons, speakMessage]);

  const handleToggleGuidance = useCallback(() => {
    setIsGuidanceActive((prev) => {
      const next = !prev;
      if (next) {
        speakMessage(
          `Voice-guided navigation started${destination ? ` toward ${destination}` : ''}. Double tap camera anytime to recalibrate.`,
          { urgent: true, logType: 'system' }
        );
        window.setTimeout(() => {
          void runSpatialScan({ manualTrigger: true });
        }, 250);
      } else {
        audioEngine.stopSpeech();
        speakMessage('Continuous guidance paused. Tap Scan Scene anytime for a single update.', {
          urgent: true,
          logType: 'system',
        });
      }
      return next;
    });
  }, [destination, runSpatialScan, speakMessage]);

  // Interpret spoken voice commands seamlessly
  const processSpokenCommand = useCallback(
    (rawSpeech: string) => {
      const clean = rawSpeech.trim();
      const lower = clean.toLowerCase();
      if (!clean) return;

      if (lower.includes('recalibrate') || lower.includes('calibrate')) {
        handleRecalibrate();
        return;
      }

      if (lower.includes('offline mode') || lower.includes('go offline')) {
        if (!offlineMode) handleToggleOfflineMode();
        else speakMessage('Offline Mode is already active.', { urgent: true });
        return;
      }

      if (lower.includes('online mode') || lower.includes('go online')) {
        if (offlineMode) handleToggleOfflineMode();
        else speakMessage('Online Mode is already active.', { urgent: true });
        return;
      }

      if (lower === 'stop' || lower.includes('pause guidance')) {
        if (isGuidanceActive) handleToggleGuidance();
        else audioEngine.stopSpeech();
        return;
      }

      if (lower.includes('start guidance') || lower.includes('resume guidance')) {
        if (!isGuidanceActive) handleToggleGuidance();
        else void runSpatialScan({ manualTrigger: true });
        return;
      }

      if (
        lower.includes('all objects') ||
        lower.includes('every object') ||
        lower.includes('describe everything')
      ) {
        setActiveSection('objects');
        handleReadAllObjects();
        return;
      }

      const navMatch = clean.match(
        /(?:take me to|navigate to|guide me to|directions to|go to)\s+(.+)/i
      );
      if (navMatch && navMatch[1]) {
        const newDest = navMatch[1].trim();
        setDestination(newDest);
        // Match an offline cached route if keywords overlap
        const matchedRoute = savedRoutes.find((r) =>
          r.destination.toLowerCase().includes(newDest.toLowerCase()) ||
          r.name.toLowerCase().includes(newDest.toLowerCase())
        );
        if (matchedRoute) {
          setActiveRouteId(matchedRoute.id);
          setActiveStepIndex(0);
          speakMessage(
            `Destination set to ${matchedRoute.destination}. Cached route loaded. Step 1: ${matchedRoute.steps[0].instruction}`,
            { urgent: true, logType: 'route' }
          );
        } else {
          speakMessage(
            `Destination set to ${newDest}. Scanning camera eyes now to guide your safest path.`,
            { urgent: true, logType: 'route' }
          );
        }
        window.setTimeout(() => {
          void runSpatialScan({ manualTrigger: true });
        }, 300);
        return;
      }

      // Otherwise treat as a live camera eyes question
      void handleAskCamera(clean);
    },
    [
      handleAskCamera,
      handleReadAllObjects,
      handleRecalibrate,
      handleToggleGuidance,
      handleToggleOfflineMode,
      isGuidanceActive,
      offlineMode,
      runSpatialScan,
      savedRoutes,
      speakMessage,
    ]
  );

  // Voice Recognition Toggle
  const handleToggleVoiceCommand = useCallback(() => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      audioEngine.playMicTone(false, audioSettings.spatialEarcons);
      return;
    }

    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      setActiveSection('guidance');
      const input = document.getElementById('ask-camera-input');
      input?.focus();
      speakMessage(
        'Browser speech recognition is unavailable here. Focus moved to the Ask Camera text box.',
        { urgent: true }
      );
      return;
    }

    audioEngine.stopSpeech();
    audioEngine.playMicTone(true, audioSettings.spatialEarcons);

    const rec = new SpeechRecCtor();
    rec.lang = 'en-US';
    rec.continuous = false;
    rec.interimResults = true;

    let finalSpoken = '';

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalSpoken += chunk;
        } else {
          interim += chunk;
        }
      }
      setTranscriptPreview((finalSpoken || interim).trim());
    };

    rec.onerror = (event) => {
      setIsListening(false);
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        speakMessage('Microphone could not capture speech. Please try again or type your question.', {
          urgent: true,
        });
      }
    };

    rec.onend = () => {
      setIsListening(false);
      audioEngine.playMicTone(false, audioSettings.spatialEarcons);
      if (finalSpoken.trim()) {
        processSpokenCommand(finalSpoken.trim());
      }
    };

    recognitionRef.current = rec;
    setTranscriptPreview('');
    setIsListening(true);
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  }, [audioSettings.spatialEarcons, isListening, processSpokenCommand, speakMessage]);

  // Select a test camera scene
  const handleSelectSampleScene = useCallback(
    (scene: SampleCameraScene) => {
      stopLiveCamera();
      setCameraError(null);
      setCameraMode('sample');
      setActiveSample(scene);
      setDestination(scene.suggestedDestination);
      setCalibration((prev) => ({ ...prev, referenceBearing: scene.defaultBearing }));
      resetOfflineMotionBaseline();

      const matchingRoute = savedRoutes.find((r) => r.destination === scene.suggestedDestination);
      if (matchingRoute) {
        setActiveRouteId(matchingRoute.id);
        setActiveStepIndex(0);
      }

      speakMessage(`Switched camera preview to ${scene.label}. Tap Scan Scene to analyze.`, {
        urgent: true,
        logType: 'system',
      });
    },
    [savedRoutes, speakMessage, stopLiveCamera]
  );

  // Upload photo as camera frame
  const handleUploadImage = useCallback(
    (file: File) => {
      stopLiveCamera();
      const objectUrl = URL.createObjectURL(file);
      setUploadedImageUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objectUrl;
      });
      setCameraMode('upload');
      setCameraError(null);
      resetOfflineMotionBaseline();
      speakMessage('Photo loaded into Camera Eyes. Analyzing surroundings now.', {
        urgent: true,
        logType: 'system',
      });
      window.setTimeout(() => {
        void runSpatialScan({ manualTrigger: true });
      }, 350);
    },
    [runSpatialScan, speakMessage, stopLiveCamera]
  );

  // Offline route handlers
  const handleSelectRoute = useCallback(
    (route: SavedRoute) => {
      setActiveRouteId(route.id);
      setActiveStepIndex(0);
      setDestination(route.destination);
      setActiveSection('guidance');
      const first = route.steps[0];
      speakMessage(
        `Selected offline route ${route.name}, ${route.totalDistanceText}. Step 1: ${first.instruction}`,
        { urgent: true, logType: 'route' }
      );
    },
    [speakMessage]
  );

  const handleStepRoute = useCallback(
    (delta: number) => {
      const route = savedRoutes.find((r) => r.id === activeRouteId);
      if (!route) return;
      const nextIdx = Math.max(0, Math.min(route.steps.length - 1, activeStepIndex + delta));
      setActiveStepIndex(nextIdx);
      const step = route.steps[nextIdx];
      speakMessage(
        `Step ${nextIdx + 1} of ${route.steps.length}: ${step.instruction} Landmark cue: ${step.landmarkCue}`,
        { urgent: true, logType: 'route' }
      );
    },
    [activeRouteId, activeStepIndex, savedRoutes, speakMessage]
  );

  const handleRepeatRouteStep = useCallback(() => {
    const route = savedRoutes.find((r) => r.id === activeRouteId);
    const step = route?.steps[activeStepIndex];
    if (!route || !step) return;
    speakMessage(
      `Route to ${route.destination}, step ${activeStepIndex + 1}: ${step.instruction} Landmark cue: ${step.landmarkCue}`,
      { urgent: true, logType: 'route' }
    );
  }, [activeRouteId, activeStepIndex, savedRoutes, speakMessage]);

  const handleSaveCustomRoute = useCallback(
    (name: string, dest: string, notes: string) => {
      const bearing = calibration.compassHeading ?? calibration.referenceBearing;
      const newRoute: SavedRoute = {
        id: `custom-${Date.now()}`,
        name,
        destination: dest,
        totalDistanceText: 'Custom',
        estimatedMinutes: 3,
        cachedOffline: true,
        steps: [
          {
            id: `step-${Date.now()}-1`,
            instruction: `Walk forward along calibrated heading ${bearing} degrees toward ${dest}.`,
            distanceMeters: 25,
            targetBearing: bearing,
            landmarkCue: notes || 'Use live camera eyes for curb and entrance alignment.',
          },
          {
            id: `step-${Date.now()}-2`,
            instruction: `Slow down as you approach ${dest} and scan surroundings for entrance doors or tactile strips.`,
            distanceMeters: 15,
            targetBearing: bearing,
            landmarkCue: notes || 'Listen for entrance cue.',
          },
        ],
      };
      const updated = [newRoute, ...savedRoutes];
      setSavedRoutes(updated);
      persistSavedRoutes(updated);
      setActiveRouteId(newRoute.id);
      setActiveStepIndex(0);
      setDestination(dest);
      speakMessage(`Route ${name} saved to device storage for offline travel.`, {
        urgent: true,
        logType: 'route',
      });
    },
    [calibration.compassHeading, calibration.referenceBearing, savedRoutes, speakMessage]
  );

  // Global keyboard shortcuts for screen-reader & keyboard users
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'v') {
        e.preventDefault();
        handleToggleVoiceCommand();
      } else if (key === 's') {
        e.preventDefault();
        void runSpatialScan({ manualTrigger: true });
      } else if (key === 'r') {
        e.preventDefault();
        handleRecalibrate();
      } else if (key === 'o') {
        e.preventDefault();
        handleToggleOfflineMode();
      } else if (key === 'g') {
        e.preventDefault();
        handleToggleGuidance();
      } else if (key === 'a') {
        e.preventDefault();
        handleReadAllObjects();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleReadAllObjects,
    handleRecalibrate,
    handleToggleGuidance,
    handleToggleOfflineMode,
    handleToggleVoiceCommand,
    runSpatialScan,
  ]);

  return (
    <div className="min-h-screen bg-stone-50 text-stone-950 dark:bg-[#090B0E] dark:text-[#F8FAFC] pb-20 md:pb-10">
      {/* Skip to Main Content Link for Screen Readers */}
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-amber-400 focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-stone-950"
      >
        Skip to live navigation workspace
      </a>

      {/* Dedicated Screen Reader ARIA Live Regions */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {politeAnnouncement}
      </div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
        {assertiveAnnouncement}
      </div>

      {/* Top Bar Contract Header */}
      <Header
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        isGuidanceActive={isGuidanceActive}
        onToggleGuidance={handleToggleGuidance}
      />

      {/* Main Responsive Workspace (Full 1440px presence on desktop, thumb-ergonomic on mobile) */}
      <main
        id="main-workspace"
        className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8"
      >
        {/* Clean Contextual Intro Line */}
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-950 dark:text-stone-50">
              Voice-Guided Camera Eyes
            </h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Real-time obstacle alerts, full spatial object awareness, double-tap precision recalibration, and offline travel support.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-stone-600 dark:text-stone-400">
            <span>{offlineMode ? 'Offline Mode Active' : 'Online AI Vision'}</span>
            <span aria-hidden="true">·</span>
            <span>{calibration.precisionLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{analysis ? `${analysis.visibleObjects.length} Objects Mapped` : 'Ready to Scan'}</span>
          </div>
        </div>

        {/* Non-blocking API Notice if online call failed */}
        {apiNotice && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/50 bg-amber-50 px-4 py-3 text-sm text-stone-900 dark:bg-amber-400/10 dark:text-amber-100"
          >
            <span>{apiNotice}</span>
            {!offlineMode && (
              <button
                type="button"
                onClick={handleToggleOfflineMode}
                className="min-h-[36px] rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-stone-950 hover:bg-amber-300 cursor-pointer"
              >
                Switch to Offline Mode
              </button>
            )}
          </div>
        )}

        {/* Primary 2-Column Responsive Split */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Dominant Focal Anchor: Camera Eyes + Tactile Controls (7 cols on desktop) */}
          <div className="space-y-4 lg:col-span-7">
            <CameraEyesViewport
              cameraMode={cameraMode}
              activeSample={activeSample}
              uploadedImageUrl={uploadedImageUrl}
              cameraError={cameraError}
              videoRef={videoRef}
              imageRef={imageRef}
              facingMode={facingMode}
              offlineMode={offlineMode}
              isScanning={isScanning}
              isGuidanceActive={isGuidanceActive}
              analysis={analysis}
              calibration={calibration}
              onStartLiveCamera={() => void startLiveCamera(facingMode)}
              onFlipCamera={() =>
                void startLiveCamera(facingMode === 'environment' ? 'user' : 'environment')
              }
              onSelectSampleScene={handleSelectSampleScene}
              onUploadImage={handleUploadImage}
              onDoubleTapRecalibrate={handleRecalibrate}
              onReplayAlert={() => {
                const text =
                  analysis?.urgentAlert ||
                  lastSpokenAlertRef.current ||
                  'No voice alert yet. Tap Scan Scene to analyze your path.';
                speakMessage(text, { urgent: true });
              }}
            />

            <GuidanceControlsBar
              isListening={isListening}
              voiceSupported={voiceSupported}
              transcriptPreview={transcriptPreview}
              isScanning={isScanning}
              offlineMode={offlineMode}
              isCalibrating={calibration.isCalibrating}
              onToggleVoiceCommand={handleToggleVoiceCommand}
              onScanNow={() => void runSpatialScan({ manualTrigger: true })}
              onRecalibrate={handleRecalibrate}
              onToggleOfflineMode={handleToggleOfflineMode}
            />
          </div>

          {/* Right Column: Spatial Guidance, Every Visible Object, Offline Routes & Audio Settings (5 cols on desktop) */}
          <div className="lg:col-span-5">
            <SurroundingsPanel
              activeSection={activeSection}
              onSelectSection={setActiveSection}
              destination={destination}
              onChangeDestination={setDestination}
              onAskCamera={(q) => void handleAskCamera(q)}
              isAsking={isAsking}
              offlineMode={offlineMode}
              analysis={analysis}
              logs={logs}
              savedRoutes={savedRoutes}
              activeRouteId={activeRouteId}
              activeStepIndex={activeStepIndex}
              onSelectRoute={handleSelectRoute}
              onStepRoute={handleStepRoute}
              onRepeatRouteStep={handleRepeatRouteStep}
              onSaveCustomRoute={handleSaveCustomRoute}
              onSpeakText={(text, urgent) => speakMessage(text, { urgent })}
              onReadAllObjects={handleReadAllObjects}
              audioSettings={audioSettings}
              onUpdateAudioSettings={(patch) =>
                setAudioSettings((prev) => ({ ...prev, ...patch }))
              }
              isDarkTheme={isDarkTheme}
              onToggleTheme={() => setIsDarkTheme((prev) => !prev)}
            />
          </div>
        </div>
      </main>

      {/* Mobile Compact Thumb-Zone Bottom Bar */}
      <MobileBottomBar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        objectCount={analysis?.visibleObjects.length ?? 0}
      />
    </div>
  );
}
