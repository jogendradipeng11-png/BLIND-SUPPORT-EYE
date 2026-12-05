import { useCallback, useEffect, useRef, useState } from 'react';
import { Header, type WorkspaceSection } from './components/Header';
import { CameraEyesViewport } from './components/CameraEyesViewport';
import { GuidanceControlsBar } from './components/GuidanceControlsBar';
import { SurroundingsPanel } from './components/SurroundingsPanel';
import { MobileBottomBar } from './components/MobileBottomBar';
import { HelpAssistModal } from './components/HelpAssistModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { audioEngine } from './lib/audioEngine';
import {
  geminiLiveJarvis,
  type LiveJarvisStatus,
  type LiveJarvisToolCall,
} from './lib/geminiLiveJarvis';
import { resetOfflineMotionBaseline } from './lib/offlineVisionEngine';
import {
  analyzeFrameInstantFree,
  analyzeFrameWithLocalModel,
  clearWebCachedModels,
  ensureFreeNeuralVisionWarm,
  loadOrCacheNeuralModel,
  loadWebCachedModelStatuses,
  runInstantReflexCheck,
  type WebCachedModelStatus,
} from './lib/localWebCacheModels';
import {
  answerOfflineWithJarvisBrain,
  cacheOfflineJarvisBrain,
} from './lib/offlineJarvisBrain';
import {
  clearAllCachedLocalLlms,
  downloadAndLoadLocalLlm,
  generateLocalLlmReply,
  getPreferredLocalLlmId,
  loadCachedLocalLlmRecords,
  type CachedLocalLlmRecord,
} from './lib/localBrowserLlm';
import { TOTAL_MODEL_COUNT } from './lib/modelRegistry';
import {
  SAMPLE_CAMERA_SCENES,
  loadSavedRoutes,
  persistSavedRoutes,
} from './lib/offlineRoutes';
import {
  calculateBearingDegrees,
  cardinalFromBearing,
  downloadOfflineMapRegion,
  haversineDistanceMeters,
  loadOfflineMapRegions,
  persistOfflineMapRegions,
  removeOfflineMapRegionCache,
} from './lib/offlineMapStore';
import {
  SUPPORTED_LANGUAGES,
  detectSpokenLanguageSwitch,
  findLanguageByCode,
  getSpeechRecognitionLang,
} from './lib/languages';
import {
  extractVisualSignature,
  findBestLocalPlaceMatch,
  inferEnvironmentType,
  loadLocationMemories,
  matchMemoryBySpokenQuery,
  persistLocationMemories,
} from './lib/locationMemory';
import {
  buildReturnObstacleWarning,
  computeRecordedPathMeters,
  loadRecordedSafeRoutes,
  mirrorZoneForReturn,
  persistRecordedSafeRoutes,
} from './lib/recordedObstacleRoutes';
import type {
  AudioSettings,
  CalibrationState,
  CameraSourceMode,
  EnvironmentType,
  GuidanceLogEntry,
  HelpAssistResult,
  LensInspectionResult,
  LocationMemoryRecord,
  MapsGroundingResult,
  ModelRuntimeStatus,
  OfflineMapRegion,
  RecordedObstaclePin,
  RecordedSafeRoute,
  RouteCoordinate,
  RouteWaypoint,
  SampleCameraScene,
  SavedRoute,
  VisionAnalysisResult,
} from './types/navigation';

const JARVIS_VOICE_CHOICES = ['Charon', 'Kore', 'Aoede', 'Fenrir', 'Puck'] as const;
type JarvisVoiceName = (typeof JARVIS_VOICE_CHOICES)[number];
const JARVIS_VOICE_STORAGE_KEY = 'clearway_jarvis_voice_v1';

function loadSavedJarvisVoice(): JarvisVoiceName {
  if (typeof window === 'undefined') return 'Charon';
  try {
    const saved = window.localStorage.getItem(JARVIS_VOICE_STORAGE_KEY);
    if (saved && (JARVIS_VOICE_CHOICES as readonly string[]).includes(saved)) {
      return saved as JarvisVoiceName;
    }
  } catch {
    // Ignore storage errors
  }
  return 'Charon';
}

function resolveRequestedJarvisVoice(rawInput: string, current: JarvisVoiceName): JarvisVoiceName {
  const lower = (rawInput || '').trim().toLowerCase();
  if (lower.includes('charon')) return 'Charon';
  if (lower.includes('kore')) return 'Kore';
  if (lower.includes('aoede') || lower.includes('aode')) return 'Aoede';
  if (lower.includes('fenrir')) return 'Fenrir';
  if (lower.includes('puck')) return 'Puck';
  if (
    lower.includes('soft') ||
    lower.includes('gentle') ||
    lower.includes('calm female') ||
    lower.includes('warm female')
  ) {
    return 'Aoede';
  }
  if (
    lower.includes('female') ||
    lower.includes('woman') ||
    lower.includes('girl') ||
    lower.includes('lady') ||
    lower.includes('mahila') ||
    lower.includes('ladki')
  ) {
    return current === 'Kore' ? 'Aoede' : 'Kore';
  }
  if (lower.includes('deep') || lower.includes('heavy') || lower.includes('strong')) {
    return 'Fenrir';
  }
  if (lower.includes('fast') || lower.includes('bright') || lower.includes('upbeat') || lower.includes('young')) {
    return 'Puck';
  }
  if (lower.includes('male') || lower.includes('man') || lower.includes('boy') || lower.includes('default') || lower.includes('original')) {
    return current === 'Charon' ? 'Fenrir' : 'Charon';
  }
  const idx = JARVIS_VOICE_CHOICES.indexOf(current);
  return JARVIS_VOICE_CHOICES[(idx + 1) % JARVIS_VOICE_CHOICES.length];
}

function findLanguageBySpokenOrName(rawQuery: string) {
  const clean = (rawQuery || '').trim();
  if (!clean) return null;
  const detected = detectSpokenLanguageSwitch(clean);
  if (detected) return detected;
  const lower = clean.toLowerCase();
  return (
    SUPPORTED_LANGUAGES.find(
      (l) =>
        l.name.toLowerCase() === lower ||
        l.nativeLabel.toLowerCase() === lower ||
        l.code.toLowerCase() === lower ||
        l.name.toLowerCase().includes(lower) ||
        lower.includes(l.name.toLowerCase()) ||
        l.voiceKeywords.some((kw) => lower.includes(kw.toLowerCase()))
    ) ?? null
  );
}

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
  const [routesSubView, setRoutesSubView] = useState<'memory' | 'maps'>('maps');
  const [isDarkTheme, setIsDarkTheme] = useState(true);
  // Blind Safe-Tap Mode: 1st tap on any button speaks what it does + suggestion; 2nd tap runs it.
  // Sighted/visible users keep instant 1-tap responsiveness when OFF.
  const [blindSafeTapMode, setBlindSafeTapMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('clearway_blind_safe_tap_v1') === 'true';
    } catch {
      return false;
    }
  });
  const armedButtonRef = useRef<HTMLButtonElement | null>(null);
  const armedResetTimerRef = useRef<number | null>(null);

  // Camera & visual source state — start directly in Live Camera mode on app open
  const [cameraMode, setCameraMode] = useState<CameraSourceMode>('live');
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
  const [isLensInspecting, setIsLensInspecting] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [destination, setDestination] = useState(SAMPLE_CAMERA_SCENES[0].suggestedDestination);
  const [analysis, setAnalysis] = useState<VisionAnalysisResult | null>(null);
  const [lensResult, setLensResult] = useState<LensInspectionResult | null>(null);
  const [apiNotice, setApiNotice] = useState<string | null>(null);

  // Indoor & Outdoor Spatial Location Memory
  const [memories, setMemories] = useState<LocationMemoryRecord[]>(() => loadLocationMemories());
  const [activeMemoryId, setActiveMemoryId] = useState<string | null>(null);
  const [isRecallingLocation, setIsRecallingLocation] = useState(false);
  const [lastRecallSummary, setLastRecallSummary] = useState<string | null>(null);

  // Google Maps Grounding & Download Offline Map regions
  const [downloadedRegions, setDownloadedRegions] = useState<OfflineMapRegion[]>(() =>
    loadOfflineMapRegions()
  );
  const [isDownloadingRegion, setIsDownloadingRegion] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [mapsGroundingResult, setMapsGroundingResult] = useState<MapsGroundingResult | null>(null);
  const [isSearchingMaps, setIsSearchingMaps] = useState(false);

  // Ask for Help modal state
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isHelpLoading, setIsHelpLoading] = useState(false);
  const [helpResult, setHelpResult] = useState<HelpAssistResult | null>(null);

  // Saved & Auto-Completed offline routes
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>(() => loadSavedRoutes());
  const [activeRouteId, setActiveRouteId] = useState<string | null>(
    () => loadSavedRoutes()[0]?.id ?? null
  );
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  // Precision calibration & always-on live location sensors
  const [calibration, setCalibration] = useState<CalibrationState>(() => {
    let cachedStreet: string | null = null;
    try {
      cachedStreet = window.localStorage.getItem('clearway_last_street_v1');
    } catch {
      cachedStreet = null;
    }
    return {
      compassHeading: null,
      referenceBearing: SAMPLE_CAMERA_SCENES[0].defaultBearing,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAccuracyMeters: null,
      liveStreetAddress: cachedStreet,
      lastCalibratedAt: null,
      calibrationCount: 0,
      isCalibrating: false,
      precisionLabel: 'Standard',
    };
  });
  const lastGeocodedCoordRef = useRef<{ lat: number; lng: number; at: number } | null>(null);
  const lastReflexAlertAtRef = useRef<number>(0);

  // Recorded Routes with Obstacles for Safe Return-Way Guidance
  const [recordedSafeRoutes, setRecordedSafeRoutes] = useState<RecordedSafeRoute[]>(() =>
    loadRecordedSafeRoutes()
  );
  const [isRecordingSafeRoute, setIsRecordingSafeRoute] = useState<boolean>(false);
  const [recordingPath, setRecordingPath] = useState<RouteCoordinate[]>([]);
  const [recordingObstacles, setRecordingObstacles] = useState<RecordedObstaclePin[]>([]);
  const [selectedSafeRouteId, setSelectedSafeRouteId] = useState<string | null>(null);
  const [activeReturnRouteId, setActiveReturnRouteId] = useState<string | null>(null);
  const recordingStartedAtRef = useRef<number>(0);
  const warnedReturnKeysRef = useRef<Set<string>>(new Set());
  const returnStartedAwayFromStartRef = useRef<boolean>(false);

  // Multilingual Jarvis Voice, 62-Model Auto-Failover & Web-Cached Offline Models
  const [audioSettings, setAudioSettings] = useState<AudioSettings>({
    languageCode: 'en-US',
    speechRate: 1.15,
    autoScanIntervalSec: 1,
    spatialEarcons: true,
    hapticFeedback: true,
    voiceEngine: 'gemini',
    cloudVisionModel: 'auto',
    localVisionModel: 'local-hybrid-neural-cv',
    autoQuotaFailover: true,
    announceAllObjectsOnScan: false,
    autoRecordMemory: true,
    trustedHelperPhone: '',
  });

  // Live 62-model multi-provider status, Web-Cache Vision & Browser-Cached Local LLMs (Small/Medium/Large)
  const [modelStatus, setModelStatus] = useState<ModelRuntimeStatus | null>(null);
  const [webCachedModels, setWebCachedModels] = useState<WebCachedModelStatus[]>(() =>
    loadWebCachedModelStatuses()
  );
  const [cachingModelId, setCachingModelId] = useState<string | null>(null);
  const [cachingProgressText, setCachingProgressText] = useState<string | null>(null);

  const [cachedLocalLlms, setCachedLocalLlms] = useState<CachedLocalLlmRecord[]>(() =>
    loadCachedLocalLlmRecords()
  );
  const [activeLocalLlmId, setActiveLocalLlmId] = useState<string | null>(null);
  const [downloadingLlmId, setDownloadingLlmId] = useState<string | null>(null);
  const [llmDownloadProgress, setLlmDownloadProgress] = useState<{
    percent: number;
    text: string;
  } | null>(null);

  const activeLanguage = findLanguageByCode(audioSettings.languageCode);

  // Voice command & Real-Time Native Human Jarvis (Gemini Live) state
  const [isListening, setIsListening] = useState(false);
  const [handsFreeVoice, setHandsFreeVoice] = useState(false);
  const [liveJarvisStatus, setLiveJarvisStatus] = useState<LiveJarvisStatus>('idle');
  const [liveJarvisReply, setLiveJarvisReply] = useState('');
  const [jarvisVoiceName, setJarvisVoiceName] = useState<JarvisVoiceName>(() =>
    loadSavedJarvisVoice()
  );
  const [isVoiceOrchestrating, setIsVoiceOrchestrating] = useState(false);
  const [isAssistantSpeaking, setIsAssistantSpeaking] = useState(false);
  const [lastAiActionLabel, setLastAiActionLabel] = useState<string | null>(null);
  const [transcriptPreview, setTranscriptPreview] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const handsFreeVoiceRef = useRef(false);
  const liveJarvisActiveRef = useRef(false);
  const jarvisVoiceNameRef = useRef<JarvisVoiceName>(jarvisVoiceName);
  const lastLiveActionTextRef = useRef('');
  const lastToolActionAtRef = useRef<{ action: string; at: number }>({ action: '', at: 0 });
  const isListeningRef = useRef(false);
  const isAssistantSpeakingRef = useRef(false);
  const restartListenTimerRef = useRef<number | null>(null);
  const startVoiceSessionRef = useRef<((silentTone?: boolean) => void) | null>(null);
  const startLiveJarvisSessionRef = useRef<
    ((overrides?: { voiceName?: JarvisVoiceName; languageName?: string; customGreeting?: string }) => void) | null
  >(null);
  const startLiveCameraRef = useRef<
    ((requestedFacing?: 'environment' | 'user', opts?: { silentOnFail?: boolean }) => Promise<void>) | null
  >(null);
  const autoOpenedCameraRef = useRef(false);
  const pendingAutoJarvisOnGestureRef = useRef(false);
  const executeJarvisActionRef = useRef<((action: string, value?: string) => void) | null>(null);
  const routeActionsRef = useRef<{
    stepRoute: (delta: number) => void;
    repeatRouteStep: () => void;
  } | null>(null);

  useEffect(() => {
    jarvisVoiceNameRef.current = jarvisVoiceName;
  }, [jarvisVoiceName]);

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
  const cloudEnrichLockRef = useRef(false);
  const lastCloudEnrichAtRef = useRef(0);
  const lastSpokenAlertRef = useRef('');
  const lastAutoSpokenKeyRef = useRef('');
  const lastAutoSpokenAtRef = useRef(0);
  const runSpatialScanRef = useRef<
    ((options?: { recalibrated?: boolean; manualTrigger?: boolean; forceOffline?: boolean; forceSpeak?: boolean }) => Promise<void>) | null
  >(null);
  const [liveScanTicks, setLiveScanTicks] = useState(0);

  const clearRestartListenTimer = useCallback(() => {
    if (restartListenTimerRef.current !== null) {
      window.clearTimeout(restartListenTimerRef.current);
      restartListenTimerRef.current = null;
    }
  }, []);

  const scheduleHandsFreeResume = useCallback(
    (delayMs = 420) => {
      clearRestartListenTimer();
      if (!handsFreeVoiceRef.current) return;
      restartListenTimerRef.current = window.setTimeout(() => {
        restartListenTimerRef.current = null;
        if (
          handsFreeVoiceRef.current &&
          !isAssistantSpeakingRef.current &&
          !isListeningRef.current
        ) {
          startVoiceSessionRef.current?.(true);
        }
      }, delayMs);
    },
    [clearRestartListenTimer]
  );

  const appendLog = useCallback(
    (
      type: GuidanceLogEntry['type'],
      text: string,
      urgency?: VisionAnalysisResult['urgencyLevel']
    ) => {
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
    (
      text: string,
      options?: {
        urgent?: boolean;
        preferInstantLocal?: boolean;
        forceLiveSpeak?: boolean;
        cameraInstruction?: boolean;
        logType?: GuidanceLogEntry['type'];
        urgency?: VisionAnalysisResult['urgencyLevel'];
        overrideLangCode?: string;
        overrideLanguageName?: string;
        overrideVoiceName?: JarvisVoiceName;
      }
    ) => {
      const urgent = options?.urgent ?? false;
      if (urgent) {
        setAssertiveAnnouncement(text);
        lastSpokenAlertRef.current = text;
      } else {
        setPoliteAnnouncement(text);
        lastSpokenAlertRef.current = text;
      }
      if (options?.logType) {
        appendLog(options.logType, text, options.urgency);
      }
      // AI Live Human Jarvis is the ONLY voice online — NO separate camera/browser voice!
      if (!offlineMode) {
        if (liveJarvisActiveRef.current || geminiLiveJarvis.isActive()) {
          if (urgent || options?.forceLiveSpeak) {
            const spokenLang = options?.overrideLanguageName ?? activeLanguage.name;
            // Never interrupt Jarvis mid-sentence on routine camera updates; queue smoothly right after current sentence!
            const allowInterrupt = Boolean(!options?.cameraInstruction && urgent);
            geminiLiveJarvis.sendContextUpdate(
              `Speak strictly in ${spokenLang}. Tell the user this instruction clearly right now in 1 short sentence: ${text}`,
              true,
              { interruptIfSpeaking: allowInterrupt }
            );
          }
        }
        return;
      }

      // Offline-only fallback speech (only when device has no internet for Live Jarvis)
      clearRestartListenTimer();
      isAssistantSpeakingRef.current = true;
      setIsAssistantSpeaking(true);
      if (isListeningRef.current && recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore stop race
        }
      }

      void audioEngine.speak(text, {
        priority: urgent ? 'urgent' : 'normal',
        preferInstantLocal: options?.preferInstantLocal,
        rate: audioSettings.speechRate,
        langCode: options?.overrideLangCode ?? activeLanguage.code,
        languageName: options?.overrideLanguageName ?? activeLanguage.name,
        voiceName: options?.overrideVoiceName ?? jarvisVoiceNameRef.current,
        useGeminiTts: audioSettings.voiceEngine === 'gemini',
        offlineMode,
        onStart: () => {
          isAssistantSpeakingRef.current = true;
          setIsAssistantSpeaking(true);
        },
        onEnd: () => {
          isAssistantSpeakingRef.current = false;
          setIsAssistantSpeaking(false);
          scheduleHandsFreeResume(380);
        },
      });
    },
    [
      activeLanguage.code,
      activeLanguage.name,
      appendLog,
      audioSettings.speechRate,
      audioSettings.voiceEngine,
      clearRestartListenTimer,
      offlineMode,
      scheduleHandsFreeResume,
    ]
  );

  // Switch spoken/listening language cleanly with spoken Jarvis confirmation (works from Language Set OR by asking Jarvis!)
  const handleSelectLanguage = useCallback(
    (langCode: string) => {
      const target = findLanguageByCode(langCode);
      setAudioSettings((prev) => ({ ...prev, languageCode: target.code }));
      setLastAiActionLabel(`Language: ${target.name}`);
      if (liveJarvisActiveRef.current) {
        geminiLiveJarvis.sendContextUpdate(
          `LANGUAGE SWITCH: From right now onward, listen and speak strictly in ${target.name}. Greet the user briefly in ${target.name}: "${target.jarvisGreeting}"`,
          true
        );
        return;
      }
      speakMessage(target.jarvisGreeting, {
        urgent: true,
        forceLiveSpeak: true,
        logType: 'system',
        overrideLangCode: target.code,
        overrideLanguageName: target.name,
      });
    },
    [speakMessage]
  );

  // Switch Jarvis voice persona (Charon / Kore / Aoede / Fenrir / Puck) by asking Jarvis verbally!
  const handleChangeJarvisVoice = useCallback(
    (requestedVoice: string) => {
      const nextVoice = resolveRequestedJarvisVoice(requestedVoice, jarvisVoiceNameRef.current);
      jarvisVoiceNameRef.current = nextVoice;
      setJarvisVoiceName(nextVoice);
      try {
        window.localStorage.setItem(JARVIS_VOICE_STORAGE_KEY, nextVoice);
      } catch {
        // Ignore storage errors
      }
      setLastAiActionLabel(`Jarvis Voice: ${nextVoice}`);

      if (liveJarvisActiveRef.current && !offlineMode) {
        startLiveJarvisSessionRef.current?.({
          voiceName: nextVoice,
          languageName: activeLanguage.name,
          customGreeting: `Speak strictly in ${activeLanguage.name}. Confirm in 1 brief, warm human sentence that you switched your Jarvis voice to ${nextVoice} and are ready to help.`,
        });
        return;
      }

      speakMessage(`Jarvis voice changed to ${nextVoice}.`, {
        urgent: true,
        logType: 'system',
        overrideVoiceName: nextVoice,
      });
    },
    [activeLanguage.name, offlineMode, speakMessage]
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

  // Fetch server-side 62-model provider readiness & quota cooldown status
  const fetchModelRuntimeStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/models/status');
      if (res.ok) {
        const data = (await res.json()) as ModelRuntimeStatus;
        setModelStatus(data);
      }
    } catch {
      // Ignore while offline
    }
  }, []);

  useEffect(() => {
    void fetchModelRuntimeStatus();
  }, [fetchModelRuntimeStatus]);

  // Automatically warm 100% FREE on-device COCO-SSD Lite neural vision + Instant Offline Jarvis Brain on startup
  // so every live camera scan identifies 80 real objects in ~35ms with ZERO API cost or network wait!
  useEffect(() => {
    void cacheOfflineJarvisBrain();
    void ensureFreeNeuralVisionWarm().then((detector) => {
      if (detector) {
        setWebCachedModels(loadWebCachedModelStatuses());
      }
    });
    return () => {
      geminiLiveJarvis.stop();
    };
  }, []);

  // Download & load any Small, Medium, or Large Local LLM into persistent Browser CacheStorage
  const handleDownloadLocalLlm = useCallback(
    async (llmId: string) => {
      setDownloadingLlmId(llmId);
      setLlmDownloadProgress({ percent: 4, text: 'Preparing browser cache for Local LLM...' });
      speakMessage(
        'Downloading and caching local AI language model into your browser for offline support. You can keep using ClearWay while it loads.',
        { urgent: true, logType: 'system' }
      );
      try {
        const rec = await downloadAndLoadLocalLlm(llmId, (status) => {
          setLlmDownloadProgress(status);
        });
        setCachedLocalLlms(loadCachedLocalLlmRecords());
        setActiveLocalLlmId(rec.id);
        speakMessage(
          `${rec.label} is cached in your browser and active now. You now have full offline Jarvis conversation support.`,
          { urgent: false, logType: 'system' }
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to cache local LLM on this device right now.';
        setLlmDownloadProgress({ percent: 0, text: msg });
        speakMessage(
          'That local LLM could not finish loading on this browser. Your Instant Offline Jarvis Brain remains active.',
          { urgent: true, logType: 'system' }
        );
      } finally {
        setDownloadingLlmId(null);
      }
    },
    [speakMessage]
  );

  const handleClearLocalLlmCache = useCallback(async () => {
    await clearAllCachedLocalLlms();
    setCachedLocalLlms([]);
    setActiveLocalLlmId(null);
    setLlmDownloadProgress(null);
    speakMessage(
      'Cleared cached local LLMs from browser storage. Instant Offline Jarvis Brain remains ready.',
      { urgent: true, logType: 'system' }
    );
  }, [speakMessage]);

  // Download & save TensorFlow.js COCO-SSD model weights into Browser Web Cache for 100% offline use
  const handleCacheWebModel = useCallback(
    async (modelId: 'local-coco-ssd-lite' | 'local-coco-ssd-mobilenet') => {
      setCachingModelId(modelId);
      setCachingProgressText('Starting Web Cache model download...');
      speakMessage('Downloading offline neural vision model into your browser web cache. Please wait a moment.', {
        urgent: true,
        logType: 'system',
      });
      try {
        await cacheOfflineJarvisBrain();
        await loadOrCacheNeuralModel(modelId, (stage) => setCachingProgressText(stage));
        setWebCachedModels(loadWebCachedModelStatuses());
        setAudioSettings((prev) => ({ ...prev, localVisionModel: modelId }));
        speakMessage(
          'Offline neural vision model saved to your browser web cache! It will now recognize 80 objects completely offline in under 50 milliseconds.',
          { urgent: false, logType: 'system' }
        );
      } catch {
        setCachingProgressText('Unable to cache neural model right now. Built-in Sobel CV remains active offline.');
        speakMessage(
          'Could not download neural weights right now. Built-in offline Sobel obstacle vision remains active.',
          { urgent: true, logType: 'system' }
        );
      } finally {
        setCachingModelId(null);
      }
    },
    [speakMessage]
  );

  const handleClearWebModelCache = useCallback(async () => {
    await clearWebCachedModels();
    setWebCachedModels([]);
    setCachingProgressText(null);
    speakMessage('Cleared cached browser neural models. Instant built-in offline vision remains ready.', {
      urgent: true,
      logType: 'system',
    });
  }, [speakMessage]);

  // Listen for OS/Browser online & offline transitions
  useEffect(() => {
    const handleOffline = () => {
      setOfflineMode(true);
      audioEngine.playModeToggleTone(true, audioSettings.spatialEarcons);
      speakMessage(
        'Network connection lost. Offline Mode enabled automatically. Local obstacle detection, location memory, downloaded offline maps, and saved routes remain active.',
        { urgent: true, logType: 'system' }
      );
    };
    const handleOnline = () => {
      setPoliteAnnouncement(
        'Internet connection restored. You may switch back to Online Mode whenever ready.'
      );
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [audioSettings.spatialEarcons, speakMessage]);

  const reverseGeocodeQuietly = useCallback(
    async (lat: number, lng: number) => {
      if (offlineMode) return;
      const prev = lastGeocodedCoordRef.current;
      const now = Date.now();
      if (prev) {
        const movedMeters = haversineDistanceMeters({ lat: prev.lat, lng: prev.lng }, { lat, lng });
        if (movedMeters < 25 && now - prev.at < 25000) {
          return;
        }
      }
      lastGeocodedCoordRef.current = { lat, lng, at: now };
      try {
        const res = await fetch(`/api/maps/geocode?lat=${lat}&lng=${lng}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          label?: string;
          fullAddress?: string;
          displayName?: string;
          road?: string;
        };
        const street = (data.label || data.fullAddress || data.displayName || data.road || '').trim();
        if (street) {
          setCalibration((curr) => ({ ...curr, liveStreetAddress: street }));
          try {
            window.localStorage.setItem('clearway_last_street_v1', street);
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // Ignore silent background geocode failure
      }
    },
    [offlineMode]
  );

  const requestGpsFix = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setCalibration((prev) => ({
          ...prev,
          gpsLatitude: latitude,
          gpsLongitude: longitude,
          gpsAccuracyMeters: accuracy,
        }));
        void reverseGeocodeQuietly(latitude, longitude);
      },
      () => {
        // Ignore silent background GPS errors
      },
      { enableHighAccuracy: true, timeout: 4500, maximumAge: 10000 }
    );
  }, [reverseGeocodeQuietly]);

  // Always-On Live Location Tracking (Continuous GPS Watch + Automatic Street Name Awareness)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
    requestGpsFix();
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, heading } = pos.coords;
        setCalibration((prev) => ({
          ...prev,
          gpsLatitude: latitude,
          gpsLongitude: longitude,
          gpsAccuracyMeters: accuracy,
          compassHeading:
            prev.compassHeading === null && typeof heading === 'number' && !Number.isNaN(heading)
              ? Math.round(heading)
              : prev.compassHeading,
        }));
        void reverseGeocodeQuietly(latitude, longitude);
      },
      () => {
        // Keep graceful fallback if permission is pending or denied
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [requestGpsFix, reverseGeocodeQuietly]);

  // 1) Automatically record live GPS path breadcrumbs while Record Route & Obstacles is active
  useEffect(() => {
    if (!isRecordingSafeRoute || calibration.gpsLatitude === null || calibration.gpsLongitude === null) {
      return;
    }
    const nextPt: RouteCoordinate = {
      lat: Number(calibration.gpsLatitude.toFixed(6)),
      lng: Number(calibration.gpsLongitude.toFixed(6)),
    };
    setRecordingPath((prev) => {
      if (prev.length === 0) return [{ ...nextPt, label: 'Start' }];
      const last = prev[prev.length - 1];
      if (haversineDistanceMeters(last, nextPt) >= 2.5) {
        return [...prev, nextPt];
      }
      return prev;
    });
  }, [calibration.gpsLatitude, calibration.gpsLongitude, isRecordingSafeRoute]);

  // 2) Automatically pin every camera-detected obstacle onto the recorded route map while recording
  useEffect(() => {
    if (!isRecordingSafeRoute || !analysis || analysis.obstacles.length === 0) return;
    const baseLat =
      calibration.gpsLatitude ??
      recordingPath[recordingPath.length - 1]?.lat ??
      37.7897;
    const baseLng =
      calibration.gpsLongitude ??
      recordingPath[recordingPath.length - 1]?.lng ??
      -122.4014;

    const topObstacles = analysis.obstacles.slice(0, 2);
    setRecordingObstacles((prev) => {
      const nextList = [...prev];
      for (const obs of topObstacles) {
        const cleanName = obs.name.trim();
        if (!cleanName || cleanName.toLowerCase() === 'unknown') continue;
        const alreadyPinnedNearby = nextList.some(
          (existing) =>
            existing.name.toLowerCase() === cleanName.toLowerCase() &&
            haversineDistanceMeters(
              { lat: existing.lat, lng: existing.lng },
              { lat: baseLat, lng: baseLng }
            ) < 4
        );
        if (!alreadyPinnedNearby) {
          nextList.push({
            id: `obs-pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: cleanName,
            lat: Number(baseLat.toFixed(6)),
            lng: Number(baseLng.toFixed(6)),
            zone: obs.zone,
            severity: obs.severity,
            distanceMeters: obs.distanceMeters,
            avoidanceTip: obs.avoidanceTip || analysis.safestPathInstruction,
            recordedAt: Date.now(),
          });
        }
      }
      return nextList.slice(-80);
    });
  }, [analysis, calibration.gpsLatitude, calibration.gpsLongitude, isRecordingSafeRoute, recordingPath]);

  // 3) Live Safe Return-Way Proximity Monitor: alerts the user ahead of every recorded obstacle with Left/Right mirrored!
  useEffect(() => {
    if (!activeReturnRouteId || calibration.gpsLatitude === null || calibration.gpsLongitude === null) {
      return;
    }
    const route = recordedSafeRoutes.find((r) => r.id === activeReturnRouteId);
    if (!route) return;

    const userPt = { lat: calibration.gpsLatitude, lng: calibration.gpsLongitude };
    const startPt = route.path[0];
    if (startPt) {
      const distToStart = haversineDistanceMeters(userPt, startPt);
      if (distToStart > 12) {
        returnStartedAwayFromStartRef.current = true;
      } else if (returnStartedAwayFromStartRef.current && distToStart <= 7) {
        returnStartedAwayFromStartRef.current = false;
        setActiveReturnRouteId(null);
        audioEngine.triggerHaptic([60, 40, 80], audioSettings.hapticFeedback);
        speakMessage(
          `You have safely arrived back at the start of ${route.name}.`,
          { urgent: true, forceLiveSpeak: true, logType: 'route' }
        );
        return;
      }
    }

    for (const pin of route.obstacles) {
      const dist = haversineDistanceMeters(userPt, { lat: pin.lat, lng: pin.lng });
      const nearKey = `near:${pin.id}`;
      const urgentKey = `urgent:${pin.id}`;

      if (dist <= 5 && !warnedReturnKeysRef.current.has(urgentKey)) {
        warnedReturnKeysRef.current.add(urgentKey);
        warnedReturnKeysRef.current.add(nearKey);
        const warning = buildReturnObstacleWarning(pin, dist);
        audioEngine.triggerHaptic([110, 45, 110], audioSettings.hapticFeedback);
        speakMessage(`Stop! ${warning.spokenMessage}`, {
          urgent: true,
          forceLiveSpeak: true,
          cameraInstruction: true,
          logType: 'alert',
          urgency: 'danger',
        });
        break;
      } else if (dist <= 12 && !warnedReturnKeysRef.current.has(nearKey)) {
        warnedReturnKeysRef.current.add(nearKey);
        const warning = buildReturnObstacleWarning(pin, dist);
        audioEngine.triggerHaptic([70, 40, 70], audioSettings.hapticFeedback);
        speakMessage(warning.spokenMessage, {
          urgent: true,
          forceLiveSpeak: true,
          cameraInstruction: true,
          logType: 'alert',
          urgency: 'caution',
        });
        break;
      }
    }
  }, [
    activeReturnRouteId,
    audioSettings,
    calibration.gpsLatitude,
    calibration.gpsLongitude,
    recordedSafeRoutes,
    speakMessage,
  ]);

  const handleToggleRecordSafeRoute = useCallback(() => {
    if (isRecordingSafeRoute) {
      // Stop and save the recorded route + all obstacle pins
      const finalPath = [...recordingPath];
      if (calibration.gpsLatitude !== null && calibration.gpsLongitude !== null) {
        const endPt: RouteCoordinate = {
          lat: Number(calibration.gpsLatitude.toFixed(6)),
          lng: Number(calibration.gpsLongitude.toFixed(6)),
          label: 'End',
        };
        if (
          finalPath.length === 0 ||
          haversineDistanceMeters(finalPath[finalPath.length - 1], endPt) >= 1
        ) {
          finalPath.push(endPt);
        }
      }
      const totalMeters = computeRecordedPathMeters(finalPath);
      const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const routeName = calibration.liveStreetAddress
        ? `${calibration.liveStreetAddress.slice(0, 28)} (${timeLabel})`
        : destination.trim()
          ? `Path to ${destination.trim().slice(0, 24)} (${timeLabel})`
          : `Recorded Safe Route (${timeLabel})`;

      const newRoute: RecordedSafeRoute = {
        id: `safe-route-${Date.now()}`,
        name: routeName,
        startedAt: recordingStartedAtRef.current || Date.now(),
        endedAt: Date.now(),
        totalMeters,
        path: finalPath,
        obstacles: recordingObstacles,
      };

      const updated = [newRoute, ...recordedSafeRoutes].slice(0, 25);
      setRecordedSafeRoutes(updated);
      persistRecordedSafeRoutes(updated);
      setSelectedSafeRouteId(newRoute.id);
      setIsRecordingSafeRoute(false);
      setRecordingPath([]);
      setRecordingObstacles([]);
      audioEngine.playRecalibrationChime(audioSettings);
      speakMessage(
        `Saved ${newRoute.name} with ${newRoute.obstacles.length} recorded obstacles over ${totalMeters} meters. Tap Guide Back anytime to return safely along the same way.`,
        { urgent: true, forceLiveSpeak: true, logType: 'route' }
      );
      return;
    }

    // Start fresh safe route + obstacle recording
    requestGpsFix();
    setActiveReturnRouteId(null);
    recordingStartedAtRef.current = Date.now();
    const initialPath: RouteCoordinate[] =
      calibration.gpsLatitude !== null && calibration.gpsLongitude !== null
        ? [
            {
              lat: Number(calibration.gpsLatitude.toFixed(6)),
              lng: Number(calibration.gpsLongitude.toFixed(6)),
              label: 'Start',
            },
          ]
        : [];
    setRecordingPath(initialPath);
    setRecordingObstacles([]);
    setIsRecordingSafeRoute(true);
    setIsGuidanceActive(true);
    speakMessage(
      'Recording your route and all obstacles on the map now. Walk normally; every obstacle the camera sees will be pinned so you can return safely on the same way.',
      { urgent: true, forceLiveSpeak: true, logType: 'route' }
    );
  }, [
    audioSettings,
    calibration.gpsLatitude,
    calibration.gpsLongitude,
    calibration.liveStreetAddress,
    destination,
    isRecordingSafeRoute,
    recordedSafeRoutes,
    recordingObstacles,
    recordingPath,
    requestGpsFix,
    speakMessage,
  ]);

  const handlePinCurrentObstacle = useCallback(() => {
    const lat = calibration.gpsLatitude ?? recordingPath[recordingPath.length - 1]?.lat ?? null;
    const lng = calibration.gpsLongitude ?? recordingPath[recordingPath.length - 1]?.lng ?? null;
    if (lat === null || lng === null) {
      requestGpsFix();
      speakMessage('Waiting for GPS location to pin this obstacle on the map.', {
        urgent: true,
        forceLiveSpeak: true,
      });
      return;
    }
    const topObs = analysis?.obstacles[0];
    const topObj = analysis?.visibleObjects[0];
    const pin: RecordedObstaclePin = {
      id: `manual-obs-${Date.now()}`,
      name: topObs?.name || topObj?.name || 'Marked Obstacle',
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      zone: topObs?.zone || topObj?.zone || 'center',
      severity: topObs?.severity || 'high',
      distanceMeters: topObs?.distanceMeters || 2,
      avoidanceTip: topObs?.avoidanceTip || analysis?.safestPathInstruction || 'Step carefully around this marked spot.',
      recordedAt: Date.now(),
    };
    setRecordingObstacles((prev) => [...prev, pin]);
    audioEngine.triggerHaptic([60, 40, 60], audioSettings.hapticFeedback);
    speakMessage(
      `Pinned ${pin.name} on your ${pin.zone} onto your recorded route map.`,
      { urgent: true, forceLiveSpeak: true, logType: 'alert' }
    );
  }, [
    analysis,
    audioSettings,
    calibration.gpsLatitude,
    calibration.gpsLongitude,
    recordingPath,
    requestGpsFix,
    speakMessage,
  ]);

  const handleStartSafeReturn = useCallback(
    (route: RecordedSafeRoute) => {
      setIsRecordingSafeRoute(false);
      setSelectedSafeRouteId(route.id);
      setActiveReturnRouteId(route.id);
      warnedReturnKeysRef.current = new Set();
      returnStartedAwayFromStartRef.current = false;
      setIsGuidanceActive(true);
      requestGpsFix();
      const firstReturnObs = [...route.obstacles].reverse()[0];
      const firstCue = firstReturnObs
        ? ` First recorded obstacle coming back: ${firstReturnObs.name} on your ${mirrorZoneForReturn(firstReturnObs.zone)}.`
        : ' No obstacles were recorded on this path.';
      speakMessage(
        `Safe return guidance started for ${route.name}. Left and right sides are mirrored for your way back.${firstCue}`,
        { urgent: true, forceLiveSpeak: true, logType: 'route' }
      );
    },
    [requestGpsFix, speakMessage]
  );

  const handleStopSafeReturn = useCallback(() => {
    setActiveReturnRouteId(null);
    warnedReturnKeysRef.current = new Set();
    speakMessage('Safe return guidance stopped.', {
      urgent: true,
      forceLiveSpeak: true,
      logType: 'route',
    });
  }, [speakMessage]);

  const handleSpeakReturnBriefing = useCallback(
    (route: RecordedSafeRoute) => {
      if (route.obstacles.length === 0) {
        speakMessage(
          `Return briefing for ${route.name}: zero obstacles were recorded along this ${route.totalMeters} meter route. Walk back steadily while live camera watches ahead.`,
          { urgent: true, forceLiveSpeak: true, logType: 'route' }
        );
        return;
      }
      const reversed = [...route.obstacles].reverse().slice(0, 6);
      const summaryItems = reversed.map((pin, idx) => {
        const side = mirrorZoneForReturn(pin.zone);
        return `${idx + 1}, ${pin.name} on your ${side}`;
      });
      speakMessage(
        `Safe return briefing for ${route.name}, ${route.obstacles.length} recorded obstacles coming back: ${summaryItems.join('; ')}.`,
        { urgent: true, forceLiveSpeak: true, logType: 'route' }
      );
    },
    [speakMessage]
  );

  const handleDeleteSafeRoute = useCallback(
    (routeId: string) => {
      const updated = recordedSafeRoutes.filter((r) => r.id !== routeId);
      setRecordedSafeRoutes(updated);
      persistRecordedSafeRoutes(updated);
      if (selectedSafeRouteId === routeId) setSelectedSafeRouteId(null);
      if (activeReturnRouteId === routeId) setActiveReturnRouteId(null);
      speakMessage('Deleted recorded safe route from map storage.', {
        urgent: true,
        forceLiveSpeak: true,
        logType: 'route',
      });
    },
    [activeReturnRouteId, recordedSafeRoutes, selectedSafeRouteId, speakMessage]
  );

  // Auto-load previously preferred cached Local LLM cleanly when offline mode starts (if cached)
  useEffect(() => {
    const preferred = getPreferredLocalLlmId();
    if (preferred && offlineMode && !activeLocalLlmId && !downloadingLlmId) {
      const exists = cachedLocalLlms.some((r) => r.id === preferred);
      if (exists) {
        void downloadAndLoadLocalLlm(preferred, (st) => setLlmDownloadProgress(st))
          .then((rec) => setActiveLocalLlmId(rec.id))
          .catch(() => {
            // Instant Jarvis Brain stays ready
          });
      }
    }
  }, [activeLocalLlmId, cachedLocalLlms, downloadingLlmId, offlineMode]);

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

  // Cleanup camera stream, recognition timers & speech on unmount
  useEffect(() => {
    return () => {
      clearRestartListenTimer();
      handsFreeVoiceRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      audioEngine.stopSpeech();
    };
  }, [clearRestartListenTimer]);

  const stopLiveCamera = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const startLiveCamera = useCallback(
    async (
      requestedFacing: 'environment' | 'user' = facingMode,
      opts?: { silentOnFail?: boolean }
    ) => {
      setCameraError(null);
      // Stop any separate camera/browser voice immediately — ONLY Live Human Jarvis controls all speech!
      audioEngine.stopSpeech();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const msg =
          'Live camera is not available in this browser context. Using interactive street and indoor test scenes instead.';
        setCameraError(msg);
        setCameraMode('sample');
        return;
      }

      stopLiveCamera();
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: requestedFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          // Fallback to default available camera (e.g. desktop webcam without rear facingMode)
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        mediaStreamRef.current = stream;
        setCameraMode('live');
        setFacingMode(requestedFacing);
        resetOfflineMotionBaseline();
        audioEngine.stopSpeech();

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.muted = true;
          videoRef.current.playsInline = true;
          void videoRef.current.play().catch(() => {});
        }

        // Ensure 100% free on-device 80-object neural model is warm in RAM immediately
        void ensureFreeNeuralVisionWarm().then((detector) => {
          if (detector) setWebCachedModels(loadWebCachedModelStatuses());
        });

        // Automatically start every-1-second continuous camera watch + 3ft proximity guard
        setIsGuidanceActive(true);
        lastAutoSpokenKeyRef.current = '';

        // Automatically turn ON Live Human Jarvis voice & instructions immediately when Live Camera opens!
        if (!offlineMode && !liveJarvisActiveRef.current && !geminiLiveJarvis.isActive()) {
          handsFreeVoiceRef.current = true;
          setHandsFreeVoice(true);
          pendingAutoJarvisOnGestureRef.current = true;
          startLiveJarvisSessionRef.current?.();
        }

        window.setTimeout(() => {
          void runSpatialScanRef.current?.({ manualTrigger: false, forceSpeak: false });
        }, 1500);
      } catch {
        const msg =
          'Camera permission was declined or no camera was detected. Tap Live Camera to retry, or use test scenes.';
        setCameraError(msg);
        setCameraMode('sample');
        // Still auto-start Live Human Jarvis even if camera permission is pending/denied so Jarvis can guide the user!
        if (!offlineMode && !liveJarvisActiveRef.current && !geminiLiveJarvis.isActive()) {
          handsFreeVoiceRef.current = true;
          setHandsFreeVoice(true);
          pendingAutoJarvisOnGestureRef.current = true;
          startLiveJarvisSessionRef.current?.();
        }
        if (!opts?.silentOnFail) {
          speakMessage(msg, { urgent: true, logType: 'system' });
        }
      }
    },
    [facingMode, offlineMode, speakMessage, stopLiveCamera]
  );

  // Guarantee <video> element always stays bound to the active MediaStream whenever cameraMode is 'live'
  useEffect(() => {
    if (cameraMode === 'live' && mediaStreamRef.current && videoRef.current) {
      if (videoRef.current.srcObject !== mediaStreamRef.current) {
        videoRef.current.srcObject = mediaStreamRef.current;
      }
      void videoRef.current.play().catch(() => {});
    }
  }, [cameraMode]);

  useEffect(() => {
    startLiveCameraRef.current = startLiveCamera;
  }, [startLiveCamera]);

  // Automatically open Live Camera directly (and auto-on Live Human Jarvis) the instant the app opens!
  useEffect(() => {
    if (autoOpenedCameraRef.current) return;
    autoOpenedCameraRef.current = true;
    void startLiveCameraRef.current?.('environment', { silentOnFail: true });
  }, []);

  // Ensure browser AudioContext, <video> playback & Live Human Jarvis unlock cleanly on first tap/key if browser autoplay paused audio on open
  useEffect(() => {
    const handleFirstGesture = () => {
      audioEngine.unlockAudioContexts();
      geminiLiveJarvis.ensureAudioUnlocked();
      if (cameraMode === 'live' && videoRef.current && mediaStreamRef.current && videoRef.current.paused) {
        void videoRef.current.play().catch(() => {});
      }
      if (
        pendingAutoJarvisOnGestureRef.current &&
        !offlineMode &&
        !liveJarvisActiveRef.current &&
        !geminiLiveJarvis.isActive()
      ) {
        handsFreeVoiceRef.current = true;
        setHandsFreeVoice(true);
        startLiveJarvisSessionRef.current?.();
      }
    };
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, [cameraMode, offlineMode]);

  // Capture current visible camera/image frame onto offscreen canvas
  // fastMode=true uses compact 416px JPEG (0.58 quality, ~14KB) for sub-second every-1-second identification!
  const captureCurrentFrame = useCallback(
    (fastMode = false): {
      canvas: HTMLCanvasElement;
      dataUrl: string;
    } | null => {
      if (!captureCanvasRef.current) {
        captureCanvasRef.current = document.createElement('canvas');
      }
      const canvas = captureCanvasRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;

      const maxW = fastMode ? 320 : 768;
      const quality = fastMode ? 0.5 : 0.78;

      if (cameraMode === 'live' && videoRef.current && videoRef.current.videoWidth > 0) {
        const vw = videoRef.current.videoWidth;
        const vh = videoRef.current.videoHeight;
        const targetW = Math.min(maxW, vw);
        const targetH = Math.round((vh / vw) * targetW);
        canvas.width = targetW;
        canvas.height = targetH;
        ctx.drawImage(videoRef.current, 0, 0, targetW, targetH);
        return { canvas, dataUrl: canvas.toDataURL('image/jpeg', quality) };
      }

      if (imageRef.current && imageRef.current.complete && imageRef.current.naturalWidth > 0) {
        const iw = imageRef.current.naturalWidth;
        const ih = imageRef.current.naturalHeight;
        const targetW = Math.min(maxW, iw);
        const targetH = Math.round((ih / iw) * targetW);
        canvas.width = targetW;
        canvas.height = targetH;
        ctx.drawImage(imageRef.current, 0, 0, targetW, targetH);
        return { canvas, dataUrl: canvas.toDataURL('image/jpeg', quality) };
      }

      return null;
    },
    [cameraMode]
  );

  // Record a new or updated Indoor/Outdoor Location Memory snapshot
  const handleRecordCurrentPlace = useCallback(
    (name: string, env: EnvironmentType, customNotes: string, silent = false) => {
      const frame = captureCurrentFrame();
      const visual = frame
        ? extractVisualSignature(frame.canvas)
        : { signature: [], thumbnailDataUrl: '' };

      const recognizedObjects = analysis
        ? analysis.visibleObjects.slice(0, 8).map((o) => `${o.name} (${o.clockPosition})`)
        : [];

      const now = Date.now();
      const existing = memories.find(
        (m) => m.name.toLowerCase() === name.trim().toLowerCase()
      );

      let updated: LocationMemoryRecord[];
      let savedRecord: LocationMemoryRecord;

      if (existing) {
        savedRecord = {
          ...existing,
          environment: env,
          sceneSummary: analysis?.sceneSummary || existing.sceneSummary,
          recognizedObjects:
            recognizedObjects.length > 0 ? recognizedObjects : existing.recognizedObjects,
          navigationNotes:
            customNotes || analysis?.directionalTurnCue || analysis?.safestPathInstruction || existing.navigationNotes,
          headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
          latitude: calibration.gpsLatitude ?? existing.latitude,
          longitude: calibration.gpsLongitude ?? existing.longitude,
          visualSignature:
            visual.signature.length > 0 ? visual.signature : existing.visualSignature,
          thumbnailDataUrl: visual.thumbnailDataUrl || existing.thumbnailDataUrl,
          visitCount: existing.visitCount + 1,
          lastVisitedAt: now,
        };
        updated = [savedRecord, ...memories.filter((m) => m.id !== existing.id)];
      } else {
        savedRecord = {
          id: `mem-${now}`,
          name: name.trim(),
          environment: env,
          sceneSummary:
            analysis?.sceneSummary ||
            `Recorded ${env} location at heading ${calibration.compassHeading ?? calibration.referenceBearing} degrees.`,
          recognizedObjects,
          navigationNotes:
            customNotes ||
            analysis?.directionalTurnCue ||
            analysis?.safestPathInstruction ||
            'Walk carefully and scan ahead for turn cues.',
          headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
          latitude: calibration.gpsLatitude,
          longitude: calibration.gpsLongitude,
          visualSignature: visual.signature,
          thumbnailDataUrl: visual.thumbnailDataUrl,
          visitCount: 1,
          createdAt: now,
          lastVisitedAt: now,
          autoRecorded: silent,
        };
        updated = [savedRecord, ...memories];
      }

      setMemories(updated);
      persistLocationMemories(updated);
      setActiveMemoryId(savedRecord.id);

      if (!silent) {
        audioEngine.playRecalibrationChime(audioSettings);
        speakMessage(
          `Saved ${savedRecord.name} (${savedRecord.environment}) to your location memory. Next time you return here, ClearWay will recognize where you are standing automatically.`,
          { urgent: false, logType: 'route' }
        );
      }
    },
    [
      analysis,
      audioSettings,
      calibration.compassHeading,
      calibration.gpsLatitude,
      calibration.gpsLongitude,
      calibration.referenceBearing,
      captureCurrentFrame,
      memories,
      speakMessage,
    ]
  );

  // Recall "Where Am I Standing Right Now?" using real-time camera + GPS + Saved Location Memory
  const handleRecallWhereAmI = useCallback(async () => {
    const frame = captureCurrentFrame();
    setIsRecallingLocation(true);
    setApiNotice(null);
    requestGpsFix();

    try {
      // First check instant local visual + GPS memory matcher (works 100% offline indoors & outdoors!)
      const localMatch = findBestLocalPlaceMatch(frame?.canvas ?? null, memories, {
        lat: calibration.gpsLatitude,
        lng: calibration.gpsLongitude,
      });

      if (offlineMode || !frame) {
        if (localMatch) {
          const rec = localMatch.record;
          setActiveMemoryId(rec.id);
          const updated = memories.map((m) =>
            m.id === rec.id
              ? { ...m, visitCount: m.visitCount + 1, lastVisitedAt: Date.now() }
              : m
          );
          setMemories(updated);
          persistLocationMemories(updated);

          const summary = `You are standing at ${rec.name} (${rec.environment}, ${localMatch.confidence}% match). ${rec.sceneSummary} Guidance: ${rec.navigationNotes}`;
          setLastRecallSummary(summary);
          speakMessage(summary, { urgent: true, logType: 'route' });
        } else {
          const summary =
            'Offline Location Check: This spot does not match a previously recorded place yet. Say "Save this place as" followed by a room or landmark name to remember it.';
          setLastRecallSummary(summary);
          speakMessage(summary, { urgent: true, logType: 'route' });
        }
        return;
      }

      // Online: Use free Gemini Vision (/api/memory/match) comparing live camera against all saved indoor/outdoor places in user's chosen language!
      const compactPlaces = memories.slice(0, 15).map((m) => ({
        id: m.id,
        name: m.name,
        environment: m.environment,
        sceneSummary: m.sceneSummary,
        recognizedObjects: m.recognizedObjects,
        navigationNotes: m.navigationNotes,
        headingDegrees: m.headingDegrees,
      }));

      const res = await fetch('/api/memory/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: frame.dataUrl,
          mimeType: 'image/jpeg',
          savedPlaces: compactPlaces,
          headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
          latitude: calibration.gpsLatitude,
          longitude: calibration.gpsLongitude,
          destination,
          model: audioSettings.cloudVisionModel,
          autoFailover: audioSettings.autoQuotaFailover,
          language: activeLanguage.name,
        }),
      });

      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `Memory recall error ${res.status}`);
      }

      const data = (await res.json()) as {
        matchedPlaceId: string;
        matchedPlaceName: string;
        confidencePercent: number;
        standingPositionSpoken: string;
        nextTurnGuidance: string;
      };

      if (data.matchedPlaceId) {
        const matched = memories.find((m) => m.id === data.matchedPlaceId);
        if (matched) {
          setActiveMemoryId(matched.id);
          const updated = memories.map((m) =>
            m.id === matched.id
              ? { ...m, visitCount: m.visitCount + 1, lastVisitedAt: Date.now() }
              : m
          );
          setMemories(updated);
          persistLocationMemories(updated);
        }
      }

      const spokenFull = `${data.standingPositionSpoken} ${data.nextTurnGuidance}`;
      setLastRecallSummary(spokenFull);
      speakMessage(spokenFull, { urgent: false, forceLiveSpeak: true, logType: 'route' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to recall location right now.';
      setApiNotice(msg);
      const localMatch = findBestLocalPlaceMatch(frame?.canvas ?? null, memories, {
        lat: calibration.gpsLatitude,
        lng: calibration.gpsLongitude,
      });
      if (localMatch) {
        const rec = localMatch.record;
        setActiveMemoryId(rec.id);
        const fallbackSummary = `Cloud AI is temporarily busy. Using local memory match: ${rec.name} (${rec.environment}, ${localMatch.confidence}% match). ${rec.navigationNotes}`;
        setLastRecallSummary(fallbackSummary);
        speakMessage(fallbackSummary, { urgent: true, logType: 'route' });
      } else {
        speakMessage(msg, { urgent: true, logType: 'system' });
      }
    } finally {
      setIsRecallingLocation(false);
    }
  }, [
    activeLanguage.name,
    audioSettings.cloudVisionModel,
    calibration.compassHeading,
    calibration.gpsLatitude,
    calibration.gpsLongitude,
    calibration.referenceBearing,
    captureCurrentFrame,
    destination,
    memories,
    offlineMode,
    requestGpsFix,
    speakMessage,
  ]);

  // Open a specific saved place record and immediately guide the user from that memory
  const handleOpenAndGuideMemory = useCallback(
    (record: LocationMemoryRecord) => {
      setActiveMemoryId(record.id);
      setDestination(record.name);
      const updated = memories.map((m) =>
        m.id === record.id
          ? { ...m, visitCount: m.visitCount + 1, lastVisitedAt: Date.now() }
          : m
      );
      setMemories(updated);
      persistLocationMemories(updated);

      const objectsText =
        record.recognizedObjects.length > 0
          ? ` Remembered objects: ${record.recognizedObjects.slice(0, 4).join(', ')}.`
          : '';
      const guideText = `Opened saved ${record.environment} location: ${record.name}. ${record.sceneSummary}${objectsText} Direction: ${record.navigationNotes}`;
      setLastRecallSummary(guideText);
      speakMessage(guideText, { urgent: false, logType: 'route' });
    },
    [memories, speakMessage]
  );

  const handleDeleteMemory = useCallback(
    (id: string) => {
      const target = memories.find((m) => m.id === id);
      const updated = memories.filter((m) => m.id !== id);
      setMemories(updated);
      persistLocationMemories(updated);
      if (activeMemoryId === id) setActiveMemoryId(null);
      if (target) {
        speakMessage(`Deleted ${target.name} from saved location memory.`, {
          urgent: true,
          logType: 'system',
        });
      }
    },
    [activeMemoryId, memories, speakMessage]
  );

  // Core spatial scan handler:
  // STAGE 1 (~35ms, 100% FREE on-device COCO-SSD Lite + Corridor CV) replies & speaks IMMEDIATELY with zero wait!
  // STAGE 2 (non-blocking free Gemini Flash-Lite enrichment when online) adds doors/stairs/signs without ever stalling Stage 1!
  const runSpatialScan = useCallback(
    async (
      options: {
        recalibrated?: boolean;
        manualTrigger?: boolean;
        forceOffline?: boolean;
        forceSpeak?: boolean;
      } = {}
    ) => {
      if (scanningLockRef.current) return;
      // Ultra-compact 320px capture (~7KB) for ~35ms local neural detection + sub-second free cloud enrichment
      const frame = captureCurrentFrame(true);
      if (!frame) {
        if (options.manualTrigger) {
          speakMessage('Camera frame is still loading. Please try scanning again in a moment.', {
            urgent: true,
            preferInstantLocal: true,
          });
        }
        return;
      }

      scanningLockRef.current = true;
      setIsScanning(true);
      setApiNotice(null);

      const useOffline = options.forceOffline ?? offlineMode;
      const activeRoute = savedRoutes.find((r) => r.id === activeRouteId) ?? null;
      const activeStep = activeRoute?.steps[activeStepIndex] ?? null;
      const heading = calibration.compassHeading ?? calibration.referenceBearing;

      const emitVoiceReply = (
        result: VisionAnalysisResult,
        opts: { immediateForce: boolean; isCloudUpgrade?: boolean; localHadObjects?: boolean }
      ) => {
        const primaryHazard =
          result.obstacles.find((o) => o.severity === 'high') || result.obstacles[0];
        const threeFootObstacle = result.obstacles.find((o) => o.distanceMeters <= 1.05);

        // Silent haptic only for 3-foot obstacles — NO camera warning sound so Jarvis speaking NEVER stops!
        if (threeFootObstacle) {
          audioEngine.triggerHaptic([110, 45, 110], audioSettings.hapticFeedback);
        }

        const isHazard = result.urgencyLevel !== 'clear';
        const detailedObjects = result.visibleObjects
          .slice(0, 3)
          .map((o) => `${o.name} on ${o.zone === 'center' ? 'center ahead' : o.zone}`)
          .filter(Boolean);
        const objectNames = result.visibleObjects
          .slice(0, 3)
          .map((o) => o.name)
          .filter(Boolean);
        const objectsFrontLine =
          detailedObjects.length > 0 ? `In front of camera: ${detailedObjects.join(', ')}. ` : '';
        const stopLead =
          threeFootObstacle && !result.urgentAlert.toLowerCase().includes('sir, stop')
            ? `Sir, stop, there is a ${threeFootObstacle.name.toLowerCase()} within ${Math.max(1, Math.min(3, Math.round(threeFootObstacle.distanceMeters * 3.28084)))} feet in front of you. `
            : '';
        const routeLine =
          result.safestPathInstruction &&
          result.safestPathInstruction.toLowerCase() !== result.urgentAlert.toLowerCase()
            ? ` ${result.safestPathInstruction}`
            : '';

        const topObjName = primaryHazard?.name || objectNames[0] || 'clear';
        const sceneKey = `${result.urgencyLevel}:${result.safestPathDirection}:${topObjName.toLowerCase()}:${objectNames.join(',').toLowerCase()}`;
        const now = Date.now();
        const sceneChanged = sceneKey !== lastAutoSpokenKeyRef.current;
        const elapsed = now - lastAutoSpokenAtRef.current;
        const currentlySpeaking = geminiLiveJarvis.isSpeaking() || audioEngine.isSpeaking();

        // If this is a background cloud upgrade, ONLY speak if Jarvis isn't already mid-sentence and it adds new objects/danger!
        if (opts.isCloudUpgrade) {
          const cloudAddsNewInfo =
            !opts.localHadObjects ||
            (sceneChanged && (isHazard || objectNames.length > 0 || result.safestPathDirection !== 'straight'));
          if (!cloudAddsNewInfo) return;
          if (currentlySpeaking && !threeFootObstacle) return;

          lastAutoSpokenKeyRef.current = sceneKey;
          lastAutoSpokenAtRef.current = now;
          speakMessage(`${stopLead}${objectsFrontLine}${result.urgentAlert}${routeLine}`.trim(), {
            urgent: Boolean(threeFootObstacle) || result.urgencyLevel === 'danger' || !opts.localHadObjects,
            forceLiveSpeak: true,
            cameraInstruction: true,
            logType: 'alert',
            urgency: result.urgencyLevel,
          });
          return;
        }

        if (opts.immediateForce) {
          const spoken = `${stopLead}${objectsFrontLine}${result.urgentAlert}${routeLine}`.trim();
          lastAutoSpokenKeyRef.current = sceneKey;
          lastAutoSpokenAtRef.current = now;
          speakMessage(spoken, {
            urgent: true,
            forceLiveSpeak: true,
            cameraInstruction: true,
            logType: 'alert',
            urgency: result.urgencyLevel,
          });
          return;
        }

        // Continuous Live Camera awareness via Jarvis ONLY: never interrupt Jarvis mid-sentence; report objects in front & stop alerts cleanly!
        const shouldSpeakNow =
          Boolean(threeFootObstacle)
            ? !currentlySpeaking && (sceneChanged || elapsed >= 2800)
            : result.urgencyLevel === 'danger'
              ? !currentlySpeaking && (sceneChanged || elapsed >= 3000)
              : sceneChanged
                ? !currentlySpeaking && elapsed >= 1800
                : !currentlySpeaking && elapsed >= (objectNames.length > 0 ? 4500 : 6000);

        if (shouldSpeakNow) {
          lastAutoSpokenKeyRef.current = sceneKey;
          lastAutoSpokenAtRef.current = now;
          const fastSpoken = `${stopLead}${objectsFrontLine}${result.urgentAlert}${routeLine}`.trim();
          speakMessage(fastSpoken, {
            urgent: Boolean(threeFootObstacle) || result.urgencyLevel === 'danger' || sceneChanged,
            forceLiveSpeak: true,
            cameraInstruction: true,
            logType: 'alert',
            urgency: result.urgencyLevel,
          });
        }
      };

      let localHadNeuralObjects = false;

      try {
        // STAGE 1 (~15-45ms, 100% FREE ON-DEVICE): Identify objects & route immediately with ZERO network delay!
        const instant = await analyzeFrameInstantFree(frame.canvas, {
          destination,
          activeRoute,
          activeStepIndex,
          headingDegrees: heading,
        });
        localHadNeuralObjects = instant.hasNeuralDetections;
        let instantResult = instant.result;

        if (activeStep && instantResult.safestPathInstruction) {
          instantResult = {
            ...instantResult,
            destinationProgress: `Route step ${activeStepIndex + 1}: ${activeStep.instruction}`,
          };
        }

        // Offline automatic memory match check (<5ms)
        const localMatch = findBestLocalPlaceMatch(frame.canvas, memories, {
          lat: calibration.gpsLatitude,
          lng: calibration.gpsLongitude,
        });
        if (localMatch) {
          instantResult = {
            ...instantResult,
            matchedMemoryName: localMatch.record.name,
          };
          setActiveMemoryId(localMatch.record.id);
        }

        // Update UI and speak IMMEDIATELY (~35ms from camera frame capture!)
        setAnalysis(instantResult);
        setLiveScanTicks((c) => c + 1);

        // Always speak immediately on manual scan / camera open / neural object detection / live changes
        emitVoiceReply(instantResult, {
          immediateForce: Boolean(options.manualTrigger || options.forceSpeak),
          isCloudUpgrade: false,
          localHadObjects: localHadNeuralObjects,
        });

        // If user explicitly chose offline mode, stop right here — 100% local & already done!
        if (useOffline) {
          return;
        }
      } finally {
        // Release local scan lock immediately (~45ms) so every-1-second live camera NEVER stalls!
        scanningLockRef.current = false;
        setIsScanning(false);
      }

      // STAGE 2 (NON-BLOCKING FREE CLOUD ENRICHMENT):
      // Spots structural things COCO-SSD doesn't have (stairs, doors, signs, curbs, room layout)
      // without ever blocking the ~35ms instant loop!
      const nowMs = Date.now();
      const shouldRunCloudEnrich =
        !cloudEnrichLockRef.current &&
        (Boolean(options.manualTrigger || options.forceSpeak || options.recalibrated) ||
          !localHadNeuralObjects ||
          nowMs - lastCloudEnrichAtRef.current >= 2200);

      if (!shouldRunCloudEnrich) {
        return;
      }

      cloudEnrichLockRef.current = true;
      lastCloudEnrichAtRef.current = nowMs;

      void (async () => {
        const controller = new AbortController();
        const safetyTimer = window.setTimeout(() => controller.abort(), 2400);
        try {
          const res = await fetch('/api/vision/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              imageBase64: frame.dataUrl,
              mimeType: 'image/jpeg',
              destination:
                destination || (activeStep ? `Step: ${activeStep.instruction}` : ''),
              headingDegrees: heading,
              latitude: calibration.gpsLatitude,
              longitude: calibration.gpsLongitude,
              liveStreetAddress: calibration.liveStreetAddress,
              recalibrated: Boolean(options.recalibrated),
              fastScan: true,
              model: audioSettings.cloudVisionModel,
              autoFailover: audioSettings.autoQuotaFailover,
              language: activeLanguage.name,
              savedPlacesSummary: [],
            }),
          });
          if (!res.ok) return;
          let cloudResult = (await res.json()) as VisionAnalysisResult;
          if (activeStep && cloudResult.safestPathInstruction) {
            cloudResult = {
              ...cloudResult,
              destinationProgress: `Route step ${activeStepIndex + 1}: ${activeStep.instruction}`,
            };
          }

          setAnalysis(cloudResult);
          void fetchModelRuntimeStatus();

          // Auto-record memory on manual scan if enabled
          if (audioSettings.autoRecordMemory && options.manualTrigger) {
            const matchedName = cloudResult.matchedMemoryName?.trim();
            if (matchedName) {
              const matchedRec = memories.find(
                (m) => m.name.toLowerCase() === matchedName.toLowerCase()
              );
              if (matchedRec) {
                setActiveMemoryId(matchedRec.id);
                const updated = memories.map((m) =>
                  m.id === matchedRec.id
                    ? { ...m, visitCount: m.visitCount + 1, lastVisitedAt: Date.now() }
                    : m
                );
                setMemories(updated);
                persistLocationMemories(updated);
              }
            } else {
              const visual = extractVisualSignature(frame.canvas);
              const autoLabel = destination.trim()
                ? `${cloudResult.environmentType === 'indoor' ? 'Indoor' : 'Outdoor'} near ${destination.trim().slice(0, 28)}`
                : `${cloudResult.environmentType === 'indoor' ? 'Indoor Spot' : 'Outdoor Spot'} (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;

              const autoRec: LocationMemoryRecord = {
                id: `auto-mem-${Date.now()}`,
                name: autoLabel,
                environment:
                  cloudResult.environmentType ?? inferEnvironmentType(cloudResult.sceneSummary),
                sceneSummary: cloudResult.sceneSummary,
                recognizedObjects: cloudResult.visibleObjects
                  .slice(0, 6)
                  .map((o) => `${o.name} (${o.clockPosition})`),
                navigationNotes:
                  cloudResult.directionalTurnCue || cloudResult.safestPathInstruction,
                headingDegrees: heading,
                latitude: calibration.gpsLatitude,
                longitude: calibration.gpsLongitude,
                visualSignature: visual.signature,
                thumbnailDataUrl: visual.thumbnailDataUrl,
                visitCount: 1,
                createdAt: Date.now(),
                lastVisitedAt: Date.now(),
                autoRecorded: true,
              };
              const updated = [
                autoRec,
                ...memories.filter((m) => m.name !== autoLabel),
              ].slice(0, 35);
              setMemories(updated);
              persistLocationMemories(updated);
              setActiveMemoryId(autoRec.id);
            }
          }

          emitVoiceReply(cloudResult, {
            immediateForce: false,
            isCloudUpgrade: true,
            localHadObjects: localHadNeuralObjects,
          });
        } catch {
          // Stage 1 100% free on-device result ALREADY spoke immediately — ignore silent cloud timeout!
        } finally {
          window.clearTimeout(safetyTimer);
          cloudEnrichLockRef.current = false;
        }
      })();
    },
    [
      activeLanguage.name,
      activeRouteId,
      activeStepIndex,
      audioSettings,
      calibration.compassHeading,
      calibration.gpsLatitude,
      calibration.gpsLongitude,
      calibration.liveStreetAddress,
      calibration.referenceBearing,
      captureCurrentFrame,
      destination,
      fetchModelRuntimeStatus,
      memories,
      offlineMode,
      savedRoutes,
      speakMessage,
    ]
  );

  // Real Google Lens-Style Live Visual Inspection & Verbatim Sign/Text Reader
  const handleLensInspect = useCallback(
    async (customFocus?: string) => {
      const frame = captureCurrentFrame();
      if (!frame) {
        speakMessage('Camera feed is not ready for Lens inspection yet.', { urgent: true });
        return;
      }

      setIsLensInspecting(true);
      setApiNotice(null);
      setActiveSection('guidance');

      try {
        if (offlineMode) {
          const local = await analyzeFrameWithLocalModel(frame.canvas, {
            destination,
            activeRoute: savedRoutes.find((r) => r.id === activeRouteId) ?? null,
            activeStepIndex,
            headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
            localModel: audioSettings.localVisionModel,
          });
          setAnalysis(local);
          const localLens: LensInspectionResult = {
            headline: 'Offline Web-Cache Visual Inspection',
            spokenGuide: `${local.urgentAlert} ${local.sceneSummary}`,
            detectedText: [],
            identifiedEntities: local.visibleObjects.map((o) => ({
              label: o.name,
              category: `${o.heightLevel} level`,
              clockPosition: o.clockPosition,
              detail: o.spatialNote,
            })),
            safetyInstruction: local.safestPathInstruction,
            inspectedAt: Date.now(),
            modelUsed: local.modelUsed || audioSettings.localVisionModel,
          };
          setLensResult(localLens);
          speakMessage(
            `Offline Lens check: ${localLens.spokenGuide} ${localLens.safetyInstruction}`,
            { urgent: true, logType: 'lens' }
          );
          return;
        }

        const res = await fetch('/api/lens/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: frame.dataUrl,
            mimeType: 'image/jpeg',
            focusPrompt:
              customFocus ||
              'Read all signs, storefronts, warning markers, street labels, and identify every key landmark and object clearly.',
            model: audioSettings.cloudVisionModel,
            autoFailover: audioSettings.autoQuotaFailover,
            language: activeLanguage.name,
          }),
        });

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || `Lens error ${res.status}`);
        }

        const data = (await res.json()) as LensInspectionResult;
        setLensResult(data);
        void fetchModelRuntimeStatus();

        const textLine =
          data.detectedText.length > 0
            ? ` ${data.detectedText.slice(0, 4).join(', ')}.`
            : '';

        speakMessage(`${data.headline}. ${data.spokenGuide}${textLine} ${data.safetyInstruction}`, {
          urgent: false,
          forceLiveSpeak: true,
          logType: 'lens',
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Lens inspection failed.';
        setApiNotice(message);
        void fetchModelRuntimeStatus();
        const local = await analyzeFrameWithLocalModel(frame.canvas, {
          destination,
          activeRoute: savedRoutes.find((r) => r.id === activeRouteId) ?? null,
          activeStepIndex,
          headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
          localModel: audioSettings.localVisionModel,
        });
        setAnalysis(local);
        const localLens: LensInspectionResult = {
          headline: 'Local Web-Cache Visual Fallback',
          spokenGuide: `${local.urgentAlert} ${local.sceneSummary}`,
          detectedText: [],
          identifiedEntities: local.visibleObjects.map((o) => ({
            label: o.name,
            category: `${o.heightLevel} level`,
            clockPosition: o.clockPosition,
            detail: o.spatialNote,
          })),
          safetyInstruction: local.safestPathInstruction,
          inspectedAt: Date.now(),
          modelUsed: local.modelUsed || audioSettings.localVisionModel,
        };
        setLensResult(localLens);
        speakMessage(
          `Cloud Lens busy. Auto-switched to local offline model: ${localLens.spokenGuide}`,
          { urgent: true, logType: 'lens' }
        );
      } finally {
        setIsLensInspecting(false);
      }
    },
    [
      activeLanguage.name,
      activeRouteId,
      activeStepIndex,
      audioSettings.cloudVisionModel,
      audioSettings.localVisionModel,
      calibration.compassHeading,
      calibration.referenceBearing,
      captureCurrentFrame,
      destination,
      offlineMode,
      savedRoutes,
      speakMessage,
    ]
  );

  // Google Maps Grounding live search via gemini-4-hydrogen
  const handleSearchMapsGrounding = useCallback(
    async (query: string, lat?: number, lng?: number) => {
      if (offlineMode) {
        speakMessage(
          'Offline Mode is active. Switch online for live Google Maps updates, or select one of your downloaded offline map regions.',
          { urgent: true, logType: 'maps' }
        );
        return;
      }

      setIsSearchingMaps(true);
      setApiNotice(null);

      try {
        const res = await fetch('/api/maps/grounding', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query,
            latitude: lat ?? calibration.gpsLatitude ?? undefined,
            longitude: lng ?? calibration.gpsLongitude ?? undefined,
            language: activeLanguage.name,
          }),
        });

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || `Maps search failed (${res.status})`);
        }

        const data = (await res.json()) as {
          answerText: string;
          places: MapsGroundingResult['places'];
          groundedAt: number;
        };

        const result: MapsGroundingResult = {
          query,
          answerText: data.answerText,
          places: data.places || [],
          groundedAt: data.groundedAt,
        };
        setMapsGroundingResult(result);

        const conciseSpoken = result.answerText.replace(/[*#`]/g, '').slice(0, 420);
        speakMessage(conciseSpoken, { urgent: false, logType: 'maps' });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google Maps search failed.';
        setApiNotice(msg);
        speakMessage(msg, { urgent: true, logType: 'system' });
      } finally {
        setIsSearchingMaps(false);
      }
    },
    [
      activeLanguage.name,
      calibration.gpsLatitude,
      calibration.gpsLongitude,
      offlineMode,
      speakMessage,
    ]
  );

  // Download Offline Map region
  const handleDownloadOfflineRegion = useCallback(
    async (params: { name: string; lat: number; lng: number; radiusKm: number }) => {
      setIsDownloadingRegion(true);
      setDownloadProgress({ completed: 0, total: 1 });
      speakMessage(
        `Downloading offline map for ${params.name}, ${params.radiusKm} kilometer radius. Please wait a moment.`,
        { urgent: true, logType: 'maps' }
      );

      let landmarkSummary = `Offline tiles saved for ${params.name} (${params.radiusKm} km radius).`;
      let groundedPlaces: OfflineMapRegion['groundedPlaces'] = [];

      if (!offlineMode) {
        try {
          const res = await fetch('/api/maps/grounding', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: `List key pedestrian landmarks, transit stations, open pharmacies, and safe crossing corridors around ${params.name} for offline blind navigation.`,
              latitude: params.lat,
              longitude: params.lng,
              language: activeLanguage.name,
            }),
          });
          if (res.ok) {
            const gData = (await res.json()) as {
              answerText?: string;
              places?: OfflineMapRegion['groundedPlaces'];
            };
            if (gData.answerText) {
              landmarkSummary = gData.answerText.replace(/[*#`]/g, '').slice(0, 450);
            }
            if (Array.isArray(gData.places)) {
              groundedPlaces = gData.places;
            }
          }
        } catch {
          // Proceed with tile download
        }
      }

      try {
        const region = await downloadOfflineMapRegion(
          {
            name: params.name,
            centerLat: params.lat,
            centerLng: params.lng,
            radiusKm: params.radiusKm,
            landmarkSummary,
            groundedPlaces,
          },
          (completed, total) => setDownloadProgress({ completed, total })
        );

        const updated = [region, ...downloadedRegions.filter((r) => r.name !== region.name)];
        setDownloadedRegions(updated);
        persistOfflineMapRegions(updated);

        speakMessage(
          `Offline map for ${region.name} downloaded successfully. ${region.cachedTileCount} map tiles and ${region.groundedPlaces.length} verified landmarks are saved locally.`,
          { urgent: false, logType: 'maps' }
        );
      } catch {
        speakMessage('Failed to download offline map region. Please try again.', {
          urgent: true,
          logType: 'system',
        });
      } finally {
        setIsDownloadingRegion(false);
        setDownloadProgress(null);
      }
    },
    [activeLanguage.name, downloadedRegions, offlineMode, speakMessage]
  );

  const handleDeleteOfflineRegion = useCallback(
    async (region: OfflineMapRegion) => {
      await removeOfflineMapRegionCache(region);
      const updated = downloadedRegions.filter((r) => r.id !== region.id);
      setDownloadedRegions(updated);
      persistOfflineMapRegions(updated);
      speakMessage(`Removed offline map region ${region.name} from local storage.`, {
        urgent: true,
        logType: 'maps',
      });
    },
    [downloadedRegions, speakMessage]
  );

  const handleSelectRegionForOfflineUse = useCallback(
    (region: OfflineMapRegion) => {
      setMapsGroundingResult({
        query: `Offline saved region: ${region.name}`,
        answerText: region.landmarkSummary,
        places: region.groundedPlaces,
        groundedAt: region.downloadedAt,
      });
      speakMessage(
        `Loaded offline map ${region.name}, ${region.radiusKm} kilometer radius. ${region.landmarkSummary.slice(0, 220)}`,
        { urgent: true, logType: 'maps' }
      );
    },
    [speakMessage]
  );

  // Always Auto-Save Complete Routes when finished!
  const handleCompleteRouteAndAutoSave = useCallback(() => {
    const existing = savedRoutes.find((r) => r.id === activeRouteId);
    const bearing = calibration.compassHeading ?? calibration.referenceBearing;
    const now = Date.now();

    let updatedRoutes: SavedRoute[];
    let completedTitle: string;

    if (existing) {
      completedTitle = existing.name;
      updatedRoutes = savedRoutes.map((r) =>
        r.id === existing.id
          ? {
              ...r,
              cachedOffline: true,
              autoSaved: true,
              completedCount: (r.completedCount ?? 0) + 1,
              lastCompletedAt: now,
            }
          : r
      );
    } else {
      const destLabel = destination.trim() || 'Completed Walking Route';
      completedTitle = `Completed Route to ${destLabel}`;
      const autoRoute: SavedRoute = {
        id: `auto-route-${now}`,
        name: completedTitle,
        destination: destLabel,
        totalDistanceText: 'Saved Path',
        estimatedMinutes: 3,
        cachedOffline: true,
        autoSaved: true,
        completedCount: 1,
        lastCompletedAt: now,
        steps: [
          {
            id: `auto-step-${now}-1`,
            instruction: `Follow saved heading ${bearing} degrees along your completed safe corridor toward ${destLabel}.`,
            distanceMeters: 25,
            targetBearing: bearing,
            landmarkCue:
              analysis?.sceneSummary || 'Use live camera eyes for curb and entrance confirmation.',
          },
          {
            id: `auto-step-${now}-2`,
            instruction: `Arrive at ${destLabel} and confirm threshold with camera eyes.`,
            distanceMeters: 10,
            targetBearing: bearing,
            landmarkCue: analysis?.destinationProgress || 'Destination reached.',
          },
        ],
      };
      updatedRoutes = [autoRoute, ...savedRoutes];
      setActiveRouteId(autoRoute.id);
    }

    setSavedRoutes(updatedRoutes);
    persistSavedRoutes(updatedRoutes);
    setActiveStepIndex(0);

    // Also automatically record the arrival destination into Location Memory!
    if (destination.trim()) {
      handleRecordCurrentPlace(
        destination.trim(),
        analysis?.environmentType ?? inferEnvironmentType(destination),
        analysis?.directionalTurnCue || analysis?.safestPathInstruction || '',
        true
      );
    }

    audioEngine.playRecalibrationChime(audioSettings);
    speakMessage(
      `Route complete! ${completedTitle} has been automatically saved to your offline routes and location memory.`,
      { urgent: false, logType: 'route' }
    );
  }, [
    activeRouteId,
    analysis?.destinationProgress,
    analysis?.directionalTurnCue,
    analysis?.environmentType,
    analysis?.safestPathInstruction,
    analysis?.sceneSummary,
    audioSettings,
    calibration.compassHeading,
    calibration.referenceBearing,
    destination,
    handleRecordCurrentPlace,
    savedRoutes,
    speakMessage,
  ]);

  // Ask for Help Safety & Orientation Support
  const handleAskForHelp = useCallback(async () => {
    setIsHelpModalOpen(true);
    setIsHelpLoading(true);
    audioEngine.stopSpeech();
    audioEngine.triggerHaptic([80, 60, 80], audioSettings.hapticFeedback);
    requestGpsFix();

    const frame = captureCurrentFrame();

    try {
      if (offlineMode || !frame) {
        const local = frame
          ? await analyzeFrameWithLocalModel(frame.canvas, {
              destination,
              activeRoute: savedRoutes.find((r) => r.id === activeRouteId) ?? null,
              activeStepIndex,
              headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
              localModel: audioSettings.localVisionModel,
            })
          : null;

        const offlineHelp: HelpAssistResult = {
          immediateSafetyAction: 'Pause where you are and keep your cane or hand near a solid wall or curb edge.',
          reassuranceSpoken: local
            ? `You are in Offline Help Mode. ${local.urgentAlert} ${local.sceneSummary} Your compass heading is ${calibration.compassHeading ?? calibration.referenceBearing} degrees.`
            : `You are safe. Pause where you are. Your compass heading is ${calibration.compassHeading ?? calibration.referenceBearing} degrees.`,
          locationDescriptionForCaregiver: local
            ? `Offline check: ${local.sceneSummary} Heading ${calibration.compassHeading ?? calibration.referenceBearing}°.`
            : `Heading ${calibration.compassHeading ?? calibration.referenceBearing}°, destination ${destination || 'not set'}.`,
          assistedAt: Date.now(),
        };
        setHelpResult(offlineHelp);
        speakMessage(`${offlineHelp.immediateSafetyAction} ${offlineHelp.reassuranceSpoken}`, {
          urgent: true,
          logType: 'help',
        });
        return;
      }

      const res = await fetch('/api/help/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: frame.dataUrl,
          mimeType: 'image/jpeg',
          destination,
          latitude: calibration.gpsLatitude ?? undefined,
          longitude: calibration.gpsLongitude ?? undefined,
          language: activeLanguage.name,
        }),
      });

      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `Help assistant error ${res.status}`);
      }

      const data = (await res.json()) as HelpAssistResult;
      setHelpResult(data);
      speakMessage(`${data.immediateSafetyAction}. ${data.reassuranceSpoken}`, {
        urgent: false,
        logType: 'help',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach online help.';
      const fallback: HelpAssistResult = {
        immediateSafetyAction: 'Pause in place away from moving traffic.',
        reassuranceSpoken: `${msg} You can still copy your GPS coordinates or call your trusted contact below.`,
        locationDescriptionForCaregiver: `Heading ${calibration.compassHeading ?? calibration.referenceBearing}°. Destination: ${destination || 'unspecified'}.`,
        assistedAt: Date.now(),
      };
      setHelpResult(fallback);
      speakMessage(`${fallback.immediateSafetyAction} ${fallback.reassuranceSpoken}`, {
        urgent: true,
        logType: 'help',
      });
    } finally {
      setIsHelpLoading(false);
    }
  }, [
    activeLanguage.name,
    activeRouteId,
    activeStepIndex,
    audioSettings.hapticFeedback,
    audioSettings.localVisionModel,
    calibration.compassHeading,
    calibration.gpsLatitude,
    calibration.gpsLongitude,
    calibration.referenceBearing,
    captureCurrentFrame,
    destination,
    offlineMode,
    requestGpsFix,
    savedRoutes,
    speakMessage,
  ]);

  // Keep latest runSpatialScan in a ref so GPS/compass updates NEVER reset the 1-second scan timer!
  useEffect(() => {
    runSpatialScanRef.current = runSpatialScan;
  }, [runSpatialScan]);

  // Continuous live guidance interval when Guidance is active (rock-solid every 1s tick, never reset by GPS!)
  useEffect(() => {
    if (!isGuidanceActive || audioSettings.autoScanIntervalSec <= 0) return;
    const id = window.setInterval(() => {
      void runSpatialScanRef.current?.({ manualTrigger: false });
    }, audioSettings.autoScanIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [isGuidanceActive, audioSettings.autoScanIntervalSec]);

  // STAGE 1: Faster-Than-Fast 450ms On-Device Blind Safety Reflex Guard (< 40ms zero-network-wait!)
  // Fires instant haptic + directional stereo earcon + ultra-short warning if a close center hazard appears!
  useEffect(() => {
    if (!isGuidanceActive) return;
    let busy = false;
    const id = window.setInterval(() => {
      if (busy || scanningLockRef.current) return;
      const frame = captureCurrentFrame(true);
      if (!frame) return;
      busy = true;
      const activeRoute = savedRoutes.find((r) => r.id === activeRouteId) ?? null;
      void runInstantReflexCheck(frame.canvas, {
        destination,
        activeRoute,
        activeStepIndex,
        headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
      })
        .then((reflex) => {
          const now = Date.now();
          if (reflex.isWithinThreeFeet) {
            // NO camera buzzer/warning sound — use silent haptic + clear Jarvis STOP voice alert without cutting Jarvis off!
            audioEngine.triggerHaptic([110, 45, 110], audioSettings.hapticFeedback);
            const jarvisBusy = geminiLiveJarvis.isSpeaking();
            if ((!jarvisBusy && now - lastReflexAlertAtRef.current >= 2200) || now - lastReflexAlertAtRef.current >= 3600) {
              lastReflexAlertAtRef.current = now;
              const stopAlert = reflex.shortWarning.toLowerCase().includes('stop')
                ? reflex.shortWarning
                : `Sir, stop, ${reflex.shortWarning}`;
              speakMessage(stopAlert, {
                urgent: true,
                forceLiveSpeak: true,
                cameraInstruction: true,
                logType: 'alert',
                urgency: 'danger',
              });
            }
          } else if (
            reflex.isImmediateDanger &&
            !geminiLiveJarvis.isSpeaking() &&
            now - lastReflexAlertAtRef.current >= 2800
          ) {
            lastReflexAlertAtRef.current = now;
            const dangerAlert = reflex.shortWarning.toLowerCase().includes('stop')
              ? reflex.shortWarning
              : `Sir, stop, ${reflex.shortWarning}`;
            speakMessage(dangerAlert, {
              urgent: true,
              forceLiveSpeak: true,
              cameraInstruction: true,
              logType: 'alert',
              urgency: 'danger',
            });
          }
        })
        .catch(() => {
          // Ignore reflex tick errors
        })
        .finally(() => {
          busy = false;
        });
    }, 450);
    return () => window.clearInterval(id);
  }, [
    activeRouteId,
    activeStepIndex,
    audioSettings,
    calibration.compassHeading,
    calibration.referenceBearing,
    captureCurrentFrame,
    destination,
    isGuidanceActive,
    savedRoutes,
    speakMessage,
  ]);

  // Double-tap / 1-tap Precision Navigation Recalibration
  const handleRecalibrate = useCallback(() => {
    audioEngine.playRecalibrationChime(audioSettings);
    resetOfflineMotionBaseline();

    setCalibration((prev) => ({
      ...prev,
      isCalibrating: true,
      precisionLabel: 'Recalibrating',
    }));

    const finishRecalibration = (
      gpsLat: number | null,
      gpsLng: number | null,
      gpsAcc: number | null
    ) => {
      setCalibration((prev) => {
        const lockedBearing = prev.compassHeading ?? prev.referenceBearing;
        const nextCount = prev.calibrationCount + 1;
        const accuracyText =
          gpsAcc !== null ? ` GPS accuracy within ${Math.round(gpsAcc)} meters.` : '';
        speakMessage(
          `Navigation recalibrated. High precision locked at ${lockedBearing} degrees.${accuracyText} Scanning immediate path now.`,
          { urgent: true, logType: 'calibration' }
        );
        return {
          ...prev,
          referenceBearing: lockedBearing,
          gpsLatitude: gpsLat ?? prev.gpsLatitude,
          gpsLongitude: gpsLng ?? prev.gpsLongitude,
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
          finishRecalibration(null, null, null);
        }
      }, 1600);

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(fallbackTimer);
            finishRecalibration(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
          }
        },
        () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(fallbackTimer);
            finishRecalibration(null, null, null);
          }
        },
        { enableHighAccuracy: true, timeout: 1500, maximumAge: 0 }
      );
    } else {
      window.setTimeout(() => finishRecalibration(null, null, null), 450);
    }
  }, [audioSettings, runSpatialScan, speakMessage]);

  // Ask Jarvis Camera Eyes a spoken or typed question in ANY language (fast online + instant offline + Browser-Cached Local LLM!)
  const handleAskCamera = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (!trimmed) return;

      const frame = captureCurrentFrame(true);
      const activeRoute = savedRoutes.find((r) => r.id === activeRouteId) ?? null;
      const heading = calibration.compassHeading ?? calibration.referenceBearing;

      setIsAsking(true);
      setApiNotice(null);

      const respondOfflineFast = async () => {
        let localAnalysis = analysis;
        if (frame) {
          localAnalysis = await analyzeFrameWithLocalModel(frame.canvas, {
            destination,
            activeRoute,
            activeStepIndex,
            headingDegrees: heading,
            localModel: audioSettings.localVisionModel,
          });
          setAnalysis(localAnalysis);
        }

        const brain = answerOfflineWithJarvisBrain(trimmed, {
          analysis: localAnalysis,
          destination,
          activeRoute,
          activeStepIndex,
          headingDegrees: heading,
          gpsLatitude: calibration.gpsLatitude,
          gpsLongitude: calibration.gpsLongitude,
          gpsAccuracyMeters: calibration.gpsAccuracyMeters,
          liveStreetAddress: calibration.liveStreetAddress,
          languageName: activeLanguage.name,
        });

        // If exact fast answer (time, math, compass, live street, camera clearance, route), speak in < 15ms!
        if (brain.isInstantExact) {
          speakMessage(brain.answer, { urgent: true, logType: 'answer' });
          return;
        }

        // If user has downloaded & loaded a Small/Medium/Large Local Browser LLM, generate a warm Jarvis reply offline!
        const localLlmAnswer = await generateLocalLlmReply(trimmed, {
          analysis: localAnalysis,
          destination,
          activeRoute,
          activeStepIndex,
          headingDegrees: heading,
          liveStreetAddress: calibration.liveStreetAddress,
          languageName: activeLanguage.name,
        });

        speakMessage(localLlmAnswer || brain.answer, { urgent: true, logType: 'answer' });
      };

      try {
        if (offlineMode || !frame) {
          await respondOfflineFast();
          return;
        }

        const compactMemory = memories.slice(0, 10).map((m) => ({
          name: m.name,
          environment: m.environment,
          objects: m.recognizedObjects.slice(0, 4),
        }));

        // Fast 3.2s cloud race timeout so user NEVER waits on slow networks!
        const controller = new AbortController();
        const fastTimer = window.setTimeout(() => controller.abort(), 3200);
        let res: Response;
        try {
          res = await fetch('/api/vision/ask', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              imageBase64: frame.dataUrl,
              mimeType: 'image/jpeg',
              question: trimmed,
              destination,
              headingDegrees: heading,
              latitude: calibration.gpsLatitude,
              longitude: calibration.gpsLongitude,
              liveStreetAddress: calibration.liveStreetAddress,
              model: audioSettings.cloudVisionModel,
              autoFailover: audioSettings.autoQuotaFailover,
              language: activeLanguage.name,
              savedPlacesSummary: compactMemory,
            }),
          });
        } finally {
          window.clearTimeout(fastTimer);
        }

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || `Server error ${res.status}`);
        }

        const data = (await res.json()) as {
          spokenAnswer: string;
          actionHint: string;
          safestPathDirection: VisionAnalysisResult['safestPathDirection'];
        };
        void fetchModelRuntimeStatus();

        setAnalysis((prev) =>
          prev
            ? {
                ...prev,
                urgentAlert: data.actionHint || prev.urgentAlert,
                safestPathDirection: data.safestPathDirection || prev.safestPathDirection,
              }
            : prev
        );

        speakMessage(data.spokenAnswer, { urgent: false, logType: 'answer' });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Switched to instant local Jarvis.';
        if (!message.toLowerCase().includes('abort')) {
          setApiNotice(message);
        }
        void fetchModelRuntimeStatus();
        await respondOfflineFast();
      } finally {
        setIsAsking(false);
      }
    },
    [
      activeLanguage.name,
      activeRouteId,
      activeStepIndex,
      analysis,
      audioSettings.autoQuotaFailover,
      audioSettings.cloudVisionModel,
      audioSettings.localVisionModel,
      calibration.compassHeading,
      calibration.gpsAccuracyMeters,
      calibration.gpsLatitude,
      calibration.gpsLongitude,
      calibration.liveStreetAddress,
      calibration.referenceBearing,
      captureCurrentFrame,
      destination,
      fetchModelRuntimeStatus,
      memories,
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
        `${obj.name}, ${obj.zone}, ${obj.clockPosition}, ${obj.distanceText}. ${obj.spatialNote}`
    );
    const fullText = `${lines.join(' ')}`;
    speakMessage(fullText, { urgent: false, forceLiveSpeak: true, logType: 'answer' });
  }, [analysis, runSpatialScan, speakMessage]);

  const handleToggleOfflineMode = useCallback(() => {
    setOfflineMode((prev) => {
      const next = !prev;
      audioEngine.playModeToggleTone(next, audioSettings.spatialEarcons);
      speakMessage(
        next
          ? 'Offline Mode enabled. Local on-device obstacle detection, indoor/outdoor location memory, downloaded offline maps, and saved routes are active without mobile data.'
          : 'Online Mode enabled. Free AI live camera vision, multilingual Jarvis guidance, Lens sign reader, and Google Maps data are active.',
        { urgent: true, logType: 'system' }
      );
      return next;
    });
  }, [audioSettings.spatialEarcons, speakMessage]);

  // Toggle Blind Safe-Tap Mode (1st tap speaks button purpose & suggestion; 2nd tap runs it; instant for sighted when off)
  const handleToggleBlindSafeTap = useCallback(() => {
    setBlindSafeTapMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('clearway_blind_safe_tap_v1', String(next));
      } catch {
        // Ignore storage error
      }
      audioEngine.playModeToggleTone(next, audioSettings.spatialEarcons);
      setLastAiActionLabel(next ? 'Blind Safe-Tap On' : 'Visible 1-Tap Mode');
      speakMessage(
        next
          ? 'Blind Safe-Tap Mode turned on. Touch any button once to hear what it does and get a suggestion, then tap the same button again to activate it. Hands-Free AI Voice and Ask for Help always work on a single tap.'
          : 'Visible 1-Tap Mode active. Every button now activates immediately on a single tap.',
        { urgent: true, logType: 'system' }
      );
      return next;
    });
  }, [audioSettings.spatialEarcons, speakMessage]);

  // Open the Close-Up Google-Maps-Style Street Map & Route Saver directly
  const handleOpenCloseUpMap = useCallback(() => {
    setRoutesSubView('maps');
    setActiveSection('routes');
    requestGpsFix();
    setLastAiActionLabel('Opened Close-Up Map');
    speakMessage(
      'Opened Close-Up Street Map. Sighted helpers can zoom up to 19x and tap points to plot a route, or tap Record Walk to save your live GPS walking route directly on the map.',
      { urgent: true, logType: 'maps' }
    );
  }, [requestGpsFix, speakMessage]);

  // Save an exact Google Routes API walking route or plotted/GPS-recorded route directly from the Close-Up Street Map
  const handleSaveMapRoute = useCallback(
    (params: {
      name: string;
      originLabel?: string;
      destination: string;
      coordinates: RouteCoordinate[];
      totalMeters: number;
      estimatedMinutes?: number;
      steps?: RouteWaypoint[];
      routeSource?: 'valhalla-osm' | 'osrm-osm' | 'google-routes' | 'map-plot';
    }) => {
      const {
        name,
        originLabel,
        destination: destName,
        coordinates,
        totalMeters,
        estimatedMinutes,
        steps: providedSteps,
        routeSource = 'map-plot',
      } = params;
      const now = Date.now();
      const steps: RouteWaypoint[] =
        Array.isArray(providedSteps) && providedSteps.length > 0
          ? providedSteps
          : [];

      if (steps.length === 0) {
        for (let i = 0; i < coordinates.length - 1; i++) {
          const from = coordinates[i];
          const to = coordinates[i + 1];
          const segMeters = Math.max(5, Math.round(haversineDistanceMeters(from, to)));
          const bearing = calculateBearingDegrees(from, to);
          const dirText = cardinalFromBearing(bearing);
          const isFinalLeg = i === coordinates.length - 2;
          steps.push({
            id: `map-step-${now}-${i + 1}`,
            instruction: isFinalLeg
              ? `Walk ${segMeters} meters ${dirText} (${bearing} degrees) to arrive at ${destName}.`
              : `Walk ${segMeters} meters ${dirText} (${bearing} degrees) toward waypoint ${i + 2}.`,
            distanceMeters: segMeters,
            targetBearing: bearing,
            landmarkCue: isFinalLeg
              ? `Destination ${destName} saved on close-up street map.`
              : `Pin ${i + 2} at ${to.lat.toFixed(4)}, ${to.lng.toFixed(4)}.`,
            lat: from.lat,
            lng: from.lng,
            endLat: to.lat,
            endLng: to.lng,
          });
        }
      }

      const distanceText =
        totalMeters >= 1000 ? `${(totalMeters / 1000).toFixed(2)} km` : `${totalMeters}m`;
      const newRoute: SavedRoute = {
        id: `map-route-${now}`,
        name,
        originLabel,
        destination: destName,
        totalDistanceText: distanceText,
        estimatedMinutes:
          typeof estimatedMinutes === 'number' && estimatedMinutes > 0
            ? estimatedMinutes
            : Math.max(1, Math.round(totalMeters / 75)),
        cachedOffline: true,
        routeSource,
        savedAt: now,
        coordinates,
        steps:
          steps.length > 0
            ? steps
            : [
                {
                  id: `map-step-${now}-1`,
                  instruction: `Follow your saved street map route toward ${destName}.`,
                  distanceMeters: Math.max(10, totalMeters),
                  targetBearing: calibration.compassHeading ?? calibration.referenceBearing,
                  landmarkCue: 'Saved directly on close-up map.',
                },
              ],
      };

      const updated = [newRoute, ...savedRoutes];
      setSavedRoutes(updated);
      persistSavedRoutes(updated);
      setActiveRouteId(newRoute.id);
      setActiveStepIndex(0);
      setDestination(destName);
      audioEngine.playRecalibrationChime(audioSettings);
      speakMessage(
        `Saved ${name} on the close-up map, ${distanceText} with ${newRoute.steps.length} turn steps${
          routeSource === 'google-routes' ? ' and live Street View step images' : ''
        }. Step 1: ${newRoute.steps[0].instruction}`,
        { urgent: false, logType: 'route' }
      );
    },
    [
      audioSettings,
      calibration.compassHeading,
      calibration.referenceBearing,
      savedRoutes,
      speakMessage,
    ]
  );

  // Global Blind Safe-Tap Interceptor: protects blind users from accidental clicks on ANY button
  // while leaving visible users on instant 1-tap when OFF (and keeping voice/help buttons instant always)
  useEffect(() => {
    const clearArmed = () => {
      if (armedButtonRef.current) {
        armedButtonRef.current.removeAttribute('data-blind-armed');
        armedButtonRef.current = null;
      }
      if (armedResetTimerRef.current !== null) {
        window.clearTimeout(armedResetTimerRef.current);
        armedResetTimerRef.current = null;
      }
    };

    if (!blindSafeTapMode) {
      clearArmed();
      return;
    }

    const handleCaptureClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('button') as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;
      // Voice, Help, Replay, Guide & Safe-Tap toggle always fire on 1 tap
      if (btn.getAttribute('data-instant-action') === 'true') {
        clearArmed();
        return;
      }

      if (armedButtonRef.current === btn) {
        // Second tap confirms & runs the button!
        clearArmed();
        audioEngine.triggerHaptic([45, 30, 45], audioSettings.hapticFeedback);
        return;
      }

      // First tap: do NOT run yet — highlight button, vibrate gently, and speak what it does + suggestion!
      e.preventDefault();
      e.stopPropagation();
      clearArmed();
      armedButtonRef.current = btn;
      btn.setAttribute('data-blind-armed', 'true');
      audioEngine.triggerHaptic([35], audioSettings.hapticFeedback);

      const labelText = (
        btn.getAttribute('aria-label') ||
        btn.innerText ||
        btn.textContent ||
        'Button'
      )
        .replace(/\s+/g, ' ')
        .trim();

      speakMessage(
        `${labelText}. Tap the same button again to activate, or speak to Hands-Free AI Voice.`,
        { urgent: true }
      );

      armedResetTimerRef.current = window.setTimeout(() => {
        clearArmed();
      }, 6500);
    };

    document.addEventListener('click', handleCaptureClick, true);
    return () => {
      document.removeEventListener('click', handleCaptureClick, true);
      clearArmed();
    };
  }, [audioSettings.hapticFeedback, blindSafeTapMode, speakMessage]);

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
        speakMessage('Continuous guidance paused. Tap Scan Path anytime for a single update.', {
          urgent: true,
          logType: 'system',
        });
      }
      return next;
    });
  }, [destination, runSpatialScan, speakMessage]);

  // Speak clear, fast instructions for every button and voice shortcut
  const handleExplainAllButtons = useCallback(() => {
    setLastAiActionLabel('Explaining all buttons');
    speakMessage(
      'ClearWay Voice Guide. You do not need to search for buttons—just turn on Hands-Free AI Voice and speak naturally. Available controls: Start Hands-Free AI Voice listens continuously like Gemini Voice and runs any button for you. Scan Path checks obstacles left, ahead, and right. Lens Inspect reads signs and text aloud. Recalibrate locks your compass direction—you can also double tap the camera. Online or Offline Mode switches between 62 cloud models and your local offline cached models. Where Am I checks your saved indoor or outdoor places. Ask for Help gives calm emergency orientation. You can say things like: What is ahead, Read signs, Save this place as Kitchen, Take me to Pharmacy, Next step, Flip camera, Switch to Hindi, or Stop.',
      { urgent: false, logType: 'system' }
    );
  }, [speakMessage]);

  // Calculate a 100% Free Unlimited Valhalla Walking Route by Voice from Live GPS!
  const planFreeVoiceRoute = useCallback(
    async (destPlace: string) => {
      const cleanDest = destPlace.trim();
      if (!cleanDest) return;
      setDestination(cleanDest);

      if (offlineMode) {
        speakMessage(
          `You are offline. Looking for saved routes toward ${cleanDest} and scanning your camera view.`,
          { urgent: true, logType: 'route' }
        );
        return;
      }

      setRoutesSubView('maps');
      setActiveSection('routes');
      requestGpsFix();

      const originPayload =
        calibration.gpsLatitude !== null && calibration.gpsLongitude !== null
          ? { lat: calibration.gpsLatitude, lng: calibration.gpsLongitude }
          : calibration.liveStreetAddress || { lat: 40.758, lng: -73.9855 };
      const originLabel = calibration.liveStreetAddress || 'My Live GPS';

      try {
        const resp = await fetch('/api/maps/route', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            origin: originPayload,
            destination: cleanDest,
            languageCode: audioSettings.languageCode,
          }),
        });
        if (!resp.ok) throw new Error('Route lookup failed');
        const data = (await resp.json()) as {
          totalDistanceMeters?: number;
          estimatedMinutes?: number;
          polylineCoordinates?: RouteCoordinate[];
          steps?: RouteWaypoint[];
          source?: 'valhalla-osm' | 'osrm-osm';
        };
        if (Array.isArray(data.steps) && data.steps.length > 0) {
          handleSaveMapRoute({
            name: `${originLabel} to ${cleanDest}`,
            originLabel,
            destination: cleanDest,
            coordinates: data.polylineCoordinates ?? [],
            totalMeters: Number(data.totalDistanceMeters || 100),
            estimatedMinutes: Number(data.estimatedMinutes || 2),
            steps: data.steps,
            routeSource: data.source === 'osrm-osm' ? 'osrm-osm' : 'valhalla-osm',
          });
          return;
        }
      } catch {
        // Fallback to maps search
      }
      void handleSearchMapsGrounding(`Walking directions and accessible landmarks to ${cleanDest}`);
    },
    [
      audioSettings.languageCode,
      calibration.gpsLatitude,
      calibration.gpsLongitude,
      calibration.liveStreetAddress,
      handleSaveMapRoute,
      handleSearchMapsGrounding,
      offlineMode,
      requestGpsFix,
      speakMessage,
    ]
  );

  // Execute a destination change cleanly (shared by local voice fallback & AI orchestrator)
  const applySpokenDestination = useCallback(
    (newDest: string, skipIntroSpeech = false) => {
      const cleanDest = newDest.trim();
      if (!cleanDest) return;
      setDestination(cleanDest);

      const matchedMem = matchMemoryBySpokenQuery(cleanDest, memories);
      if (matchedMem) {
        handleOpenAndGuideMemory(matchedMem);
        window.setTimeout(() => {
          void runSpatialScan({ manualTrigger: true });
        }, 350);
        return;
      }

      const matchedRoute = savedRoutes.find(
        (r) =>
          r.destination.toLowerCase().includes(cleanDest.toLowerCase()) ||
          r.name.toLowerCase().includes(cleanDest.toLowerCase())
      );
      if (matchedRoute) {
        setActiveRouteId(matchedRoute.id);
        setActiveStepIndex(0);
        if (!skipIntroSpeech) {
          speakMessage(
            `Destination set to ${matchedRoute.destination}. Saved offline route loaded. Step 1: ${matchedRoute.steps[0].instruction}`,
            { urgent: true, logType: 'route' }
          );
        }
      } else if (!offlineMode) {
        void planFreeVoiceRoute(cleanDest);
      } else if (!skipIntroSpeech) {
        speakMessage(
          `Destination set to ${cleanDest}. Scanning camera eyes offline to guide your safest path.`,
          { urgent: true, logType: 'route' }
        );
      }
      window.setTimeout(() => {
        void runSpatialScan({ manualTrigger: true });
      }, 350);
    },
    [
      handleOpenAndGuideMemory,
      memories,
      offlineMode,
      planFreeVoiceRoute,
      runSpatialScan,
      savedRoutes,
      speakMessage,
    ]
  );

  // Instant offline/local fallback voice command router
  const runLocalSpokenCommand = useCallback(
    (clean: string) => {
      const lower = clean.toLowerCase();

      if (
        lower.includes('explain button') ||
        lower.includes('what button') ||
        lower.includes('guide button') ||
        lower.includes('how to use') ||
        lower.includes('button')
      ) {
        handleExplainAllButtons();
        return;
      }

      if (lower.includes('safe tap') || lower.includes('blind mode') || lower.includes('double tap button')) {
        handleToggleBlindSafeTap();
        return;
      }

      if (lower.includes('close up map') || lower.includes('street map') || lower.includes('open map') || lower.includes('google map')) {
        handleOpenCloseUpMap();
        return;
      }

      const switchedLang = detectSpokenLanguageSwitch(clean);
      if (switchedLang) {
        setLastAiActionLabel(`Language: ${switchedLang.name}`);
        handleSelectLanguage(switchedLang.code);
        return;
      }

      if (
        lower.includes('change voice') ||
        lower.includes('switch voice') ||
        lower.includes('change your voice') ||
        lower.includes('different voice') ||
        lower.includes('female voice') ||
        lower.includes('male voice') ||
        lower.includes('voice to charon') ||
        lower.includes('voice to kore') ||
        lower.includes('voice to aoede') ||
        lower.includes('voice to fenrir') ||
        lower.includes('voice to puck')
      ) {
        handleChangeJarvisVoice(clean);
        return;
      }

      if (
        lower.includes('help') ||
        lower.includes('emergency') ||
        lower.includes('madad') ||
        lower.includes('मदद') ||
        lower.includes('बचाओ')
      ) {
        setLastAiActionLabel('Opening Ask for Help');
        void handleAskForHelp();
        return;
      }

      if (
        lower.includes('where am i') ||
        lower.includes('my location') ||
        lower.includes('kahan hoon') ||
        lower.includes('kahan khada') ||
        lower.includes('कहाँ हूँ') ||
        lower.includes('कहाँ खड़ा') ||
        lower.includes('कहां खड़ा') ||
        lower.includes('recall place')
      ) {
        setLastAiActionLabel('Checking Location Memory');
        void handleRecallWhereAmI();
        return;
      }

      const savePlaceMatch = clean.match(
        /(?:save this place as|remember this place as|record this place as|save room|save place|सेव करो)\s+(.+)/i
      );
      if (savePlaceMatch && savePlaceMatch[1]) {
        const placeName = savePlaceMatch[1].trim();
        setLastAiActionLabel(`Saving place: ${placeName}`);
        handleRecordCurrentPlace(placeName, inferEnvironmentType(placeName), '');
        return;
      }

      if (
        lower.includes('open ') ||
        lower.includes('record') ||
        lower.includes('memory') ||
        lower.includes('खोलो')
      ) {
        const matchedMem = matchMemoryBySpokenQuery(clean, memories);
        if (matchedMem) {
          setLastAiActionLabel(`Opened ${matchedMem.name}`);
          handleOpenAndGuideMemory(matchedMem);
          return;
        }
      }

      if (lower.includes('recalibrate') || lower.includes('calibrate')) {
        setLastAiActionLabel('Recalibrating compass');
        handleRecalibrate();
        return;
      }

      if (lower.includes('flip camera') || lower.includes('switch camera') || lower.includes('front camera')) {
        setLastAiActionLabel('Flipping camera lens');
        void startLiveCamera(facingMode === 'environment' ? 'user' : 'environment');
        return;
      }

      if (lower.includes('start camera') || lower.includes('open camera') || lower.includes('live camera')) {
        setLastAiActionLabel('Starting live camera');
        void startLiveCamera(facingMode);
        return;
      }

      if (lower.includes('next step') || lower.includes('next turn')) {
        setLastAiActionLabel('Next route step');
        routeActionsRef.current?.stepRoute(1);
        return;
      }

      if (lower.includes('previous step') || lower.includes('prev step') || lower.includes('back step')) {
        setLastAiActionLabel('Previous route step');
        routeActionsRef.current?.stepRoute(-1);
        return;
      }

      if (lower.includes('repeat step') || lower.includes('say step again')) {
        setLastAiActionLabel('Repeating step');
        routeActionsRef.current?.repeatRouteStep();
        return;
      }

      if (
        lower.includes('route finished') ||
        lower.includes('finish route') ||
        lower.includes('complete route') ||
        lower.includes('i arrived') ||
        lower.includes('pahunch gaya') ||
        lower.includes('पहुंच गया')
      ) {
        setLastAiActionLabel('Saving completed route');
        handleCompleteRouteAndAutoSave();
        return;
      }

      if (lower.includes('lens') || lower.includes('read sign') || lower.includes('read text') || lower.includes('पढ़ो')) {
        setLastAiActionLabel('Reading signs (Lens)');
        void handleLensInspect(clean);
        return;
      }

      if (lower.includes('download map') || lower.includes('offline map')) {
        setLastAiActionLabel('Opened Offline Maps');
        setActiveSection('routes');
        speakMessage('Opened Offline Maps panel. Select a region and tap Download Offline Map.', {
          urgent: true,
        });
        return;
      }

      if (lower.includes('download model') || lower.includes('cache model') || lower.includes('local model')) {
        setLastAiActionLabel('Caching offline AI model');
        setActiveSection('audio');
        void handleCacheWebModel('local-coco-ssd-lite');
        return;
      }

      if (lower.includes('offline mode') || lower.includes('go offline')) {
        setLastAiActionLabel('Offline Mode On');
        if (!offlineMode) handleToggleOfflineMode();
        else speakMessage('Offline Mode is already active.', { urgent: true });
        return;
      }

      if (lower.includes('online mode') || lower.includes('go online')) {
        setLastAiActionLabel('Online Mode On');
        if (offlineMode) handleToggleOfflineMode();
        else speakMessage('Online Mode is already active.', { urgent: true });
        return;
      }

      if (lower.includes('scan') || lower.includes('check path') || lower.includes('check obstacle')) {
        setLastAiActionLabel('Scanning path');
        void runSpatialScan({ manualTrigger: true });
        return;
      }

      if (lower.includes('start guidance') || lower.includes('resume guidance') || lower.includes('शुरू करो')) {
        setLastAiActionLabel('Continuous Guidance On');
        if (!isGuidanceActive) handleToggleGuidance();
        else void runSpatialScan({ manualTrigger: true });
        return;
      }

      if (
        lower.includes('all objects') ||
        lower.includes('every object') ||
        lower.includes('describe everything') ||
        lower.includes('सामने क्या है')
      ) {
        setLastAiActionLabel('Reading all objects');
        setActiveSection('objects');
        handleReadAllObjects();
        return;
      }

      const navMatch = clean.match(
        /(?:take me to|navigate to|guide me to|directions to|go to|find nearest|ले चलो)\s+(.+)/i
      );
      if (navMatch && navMatch[1]) {
        setLastAiActionLabel(`Navigating to ${navMatch[1].trim()}`);
        applySpokenDestination(navMatch[1].trim());
        return;
      }

      setLastAiActionLabel('Answering from camera');
      void handleAskCamera(clean);
    },
    [
      applySpokenDestination,
      facingMode,
      handleAskCamera,
      handleAskForHelp,
      handleCacheWebModel,
      handleChangeJarvisVoice,
      handleCompleteRouteAndAutoSave,
      handleExplainAllButtons,
      handleLensInspect,
      handleOpenAndGuideMemory,
      handleOpenCloseUpMap,
      handleReadAllObjects,
      handleRecalibrate,
      handleRecallWhereAmI,
      handleRecordCurrentPlace,
      handleSelectLanguage,
      handleToggleBlindSafeTap,
      handleToggleGuidance,
      handleToggleOfflineMode,
      isGuidanceActive,
      memories,
      offlineMode,
      runSpatialScan,
      speakMessage,
      startLiveCamera,
    ]
  );

  // Full Gemini-Voice-Style AI Orchestrator: listens naturally, sees camera, speaks & executes ANY button/instruction!
  const processSpokenCommand = useCallback(
    async (rawSpeech: string) => {
      const clean = rawSpeech.trim();
      const lower = clean.toLowerCase();
      if (!clean) return;

      // Instant 0ms safety & hands-free voice stop overrides
      if (
        lower.includes('hands free off') ||
        lower.includes('stop hands free') ||
        lower.includes('turn off voice') ||
        lower.includes('stop voice assistant')
      ) {
        handsFreeVoiceRef.current = false;
        setHandsFreeVoice(false);
        clearRestartListenTimer();
        setLastAiActionLabel('Hands-Free Voice Off');
        speakMessage('Hands-Free AI Voice turned off. Tap Start Hands-Free AI Voice whenever you want me back.', {
          urgent: true,
          logType: 'system',
        });
        return;
      }

      if (lower === 'stop' || lower.includes('pause guidance') || lower === 'रुको') {
        setLastAiActionLabel('Paused');
        if (isGuidanceActive) {
          handleToggleGuidance();
        } else {
          audioEngine.stopSpeech();
          isAssistantSpeakingRef.current = false;
          setIsAssistantSpeaking(false);
          scheduleHandsFreeResume(450);
        }
        return;
      }

      // If Offline Mode is enabled, use instant local multilingual command & local Web-Cache vision handler
      if (offlineMode) {
        runLocalSpokenCommand(clean);
        return;
      }

      setIsVoiceOrchestrating(true);
      setApiNotice(null);

      try {
        const frame = captureCurrentFrame(true);
        const controller = new AbortController();
        const fastTimer = window.setTimeout(() => controller.abort(), 3200);
        let res: Response;
        try {
          res = await fetch('/api/voice/orchestrate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              transcript: clean,
              imageBase64: frame?.dataUrl,
              mimeType: 'image/jpeg',
              destination,
              offlineMode,
              isGuidanceActive,
              activeSection,
              cameraMode,
              headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
              latitude: calibration.gpsLatitude,
              longitude: calibration.gpsLongitude,
              liveStreetAddress: calibration.liveStreetAddress,
              language: activeLanguage.name,
              model: audioSettings.cloudVisionModel,
              autoFailover: audioSettings.autoQuotaFailover,
              savedPlacesSummary: memories.slice(0, 10).map((m) => ({
                name: m.name,
                environment: m.environment,
              })),
              savedRoutesSummary: savedRoutes.slice(0, 8).map((r) => ({
                name: r.name,
                destination: r.destination,
              })),
            }),
          });
        } finally {
          window.clearTimeout(fastTimer);
        }

        if (!res.ok) {
          throw new Error(`Voice orchestrator error ${res.status}`);
        }

        const data = (await res.json()) as {
          action: string;
          actionTarget?: string;
          actionSummary?: string;
          spokenResponse: string;
          urgentInstruction?: string;
          safestPathDirection?: VisionAnalysisResult['safestPathDirection'];
          environmentType?: EnvironmentType;
        };

        void fetchModelRuntimeStatus();
        setLastAiActionLabel(data.actionSummary || data.action.replace(/_/g, ' '));

        // Update side panel instruction immediately if AI returned a live visual cue
        if (data.urgentInstruction && data.urgentInstruction.trim()) {
          setAnalysis((prev) =>
            prev
              ? {
                  ...prev,
                  urgentAlert: data.urgentInstruction!.trim(),
                  safestPathDirection: data.safestPathDirection || prev.safestPathDirection,
                }
              : prev
          );
        }

        const target = (data.actionTarget || '').trim();
        const reply = (data.spokenResponse || '').trim();

        switch (data.action) {
          case 'scan_path':
            if (reply) speakMessage(reply, { urgent: true, logType: 'system' });
            void runSpatialScan({ manualTrigger: true });
            break;

          case 'start_guidance':
            if (!isGuidanceActive) {
              handleToggleGuidance();
            } else {
              if (reply) speakMessage(reply, { urgent: true, logType: 'system' });
              void runSpatialScan({ manualTrigger: true });
            }
            break;

          case 'stop_guidance':
            if (isGuidanceActive) handleToggleGuidance();
            else if (reply) speakMessage(reply, { urgent: true, logType: 'system' });
            break;

          case 'lens_inspect':
            if (reply) speakMessage(reply, { urgent: true, logType: 'system' });
            void handleLensInspect(target || clean);
            break;

          case 'recalibrate':
            handleRecalibrate();
            break;

          case 'where_am_i':
            void handleRecallWhereAmI();
            break;

          case 'save_place': {
            const placeName = target || 'Saved Spot';
            handleRecordCurrentPlace(
              placeName,
              data.environmentType || inferEnvironmentType(placeName),
              ''
            );
            break;
          }

          case 'open_memory': {
            const mem = matchMemoryBySpokenQuery(target || clean, memories);
            if (mem) {
              handleOpenAndGuideMemory(mem);
            } else {
              setActiveSection('routes');
              if (reply) speakMessage(reply, { urgent: false, logType: 'route' });
            }
            break;
          }

          case 'plan_route':
            if (reply) speakMessage(reply, { urgent: true, logType: 'route' });
            if (target) void planFreeVoiceRoute(target);
            break;

          case 'set_destination':
            if (reply) speakMessage(reply, { urgent: true, logType: 'route' });
            if (target) applySpokenDestination(target, true);
            break;

          case 'read_all_objects':
            setActiveSection('objects');
            handleReadAllObjects();
            break;

          case 'toggle_offline':
            if (target === 'offline' && !offlineMode) handleToggleOfflineMode();
            else if (target === 'online' && offlineMode) handleToggleOfflineMode();
            else if (target !== 'offline' && target !== 'online') handleToggleOfflineMode();
            else if (reply) speakMessage(reply, { urgent: true, logType: 'system' });
            break;

          case 'ask_help':
            void handleAskForHelp();
            break;

          case 'complete_route':
            handleCompleteRouteAndAutoSave();
            break;

          case 'next_step':
            routeActionsRef.current?.stepRoute(1);
            break;

          case 'prev_step':
            routeActionsRef.current?.stepRoute(-1);
            break;

          case 'repeat_step':
            routeActionsRef.current?.repeatRouteStep();
            break;

          case 'switch_language': {
            const lowerTarget = target.toLowerCase();
            const foundLang =
              SUPPORTED_LANGUAGES.find(
                (l) =>
                  l.code.toLowerCase() === lowerTarget ||
                  l.name.toLowerCase().includes(lowerTarget) ||
                  l.nativeLabel.toLowerCase().includes(lowerTarget)
              ) || detectSpokenLanguageSwitch(clean);
            if (foundLang) {
              handleSelectLanguage(foundLang.code);
            } else if (reply) {
              speakMessage(reply, { urgent: false, logType: 'system' });
            }
            break;
          }

          case 'start_camera':
            void startLiveCamera(facingMode);
            break;

          case 'flip_camera':
            void startLiveCamera(facingMode === 'environment' ? 'user' : 'environment');
            break;

          case 'open_tab': {
            const validTab: WorkspaceSection =
              target === 'objects' || target === 'routes' || target === 'audio'
                ? target
                : 'guidance';
            setActiveSection(validTab);
            if (reply) speakMessage(reply, { urgent: false, logType: 'system' });
            break;
          }

          case 'cache_offline_model':
            setActiveSection('audio');
            void handleCacheWebModel('local-coco-ssd-lite');
            break;

          case 'open_map':
            handleOpenCloseUpMap();
            break;

          case 'toggle_safe_tap':
            if (target === 'on' && !blindSafeTapMode) handleToggleBlindSafeTap();
            else if (target === 'off' && blindSafeTapMode) handleToggleBlindSafeTap();
            else if (target !== 'on' && target !== 'off') handleToggleBlindSafeTap();
            else if (reply) speakMessage(reply, { urgent: true, logType: 'system' });
            break;

          case 'explain_buttons':
            if (reply && reply.length > 60) {
              speakMessage(reply, { urgent: false, logType: 'system' });
            } else {
              handleExplainAllButtons();
            }
            break;

          case 'answer_camera':
          case 'none':
          default:
            if (reply) {
              speakMessage(reply, { urgent: false, logType: 'answer' });
            } else {
              runLocalSpokenCommand(clean);
            }
            break;
        }
      } catch {
        // Seamless automatic fallback to local multilingual command & offline vision handler
        runLocalSpokenCommand(clean);
      } finally {
        setIsVoiceOrchestrating(false);
      }
    },
    [
      activeLanguage.name,
      activeSection,
      applySpokenDestination,
      audioSettings.autoQuotaFailover,
      audioSettings.cloudVisionModel,
      blindSafeTapMode,
      calibration.compassHeading,
      calibration.gpsLatitude,
      calibration.gpsLongitude,
      calibration.liveStreetAddress,
      calibration.referenceBearing,
      cameraMode,
      captureCurrentFrame,
      clearRestartListenTimer,
      destination,
      facingMode,
      fetchModelRuntimeStatus,
      handleAskForHelp,
      handleCacheWebModel,
      handleCompleteRouteAndAutoSave,
      handleExplainAllButtons,
      handleLensInspect,
      handleOpenAndGuideMemory,
      handleOpenCloseUpMap,
      handleReadAllObjects,
      handleRecalibrate,
      handleRecallWhereAmI,
      handleRecordCurrentPlace,
      handleSelectLanguage,
      handleToggleBlindSafeTap,
      handleToggleGuidance,
      handleToggleOfflineMode,
      isGuidanceActive,
      memories,
      offlineMode,
      planFreeVoiceRoute,
      runLocalSpokenCommand,
      runSpatialScan,
      savedRoutes,
      scheduleHandsFreeResume,
      speakMessage,
      startLiveCamera,
    ]
  );

  // Core reusable SpeechRecognition session starter (supports both 1-tap & continuous Hands-Free AI Voice)
  const startVoiceSession = useCallback(
    (silentTone = false) => {
      if (isListeningRef.current) return;

      const SpeechRecCtor =
        (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
          .webkitSpeechRecognition;

      if (!SpeechRecCtor) {
        handsFreeVoiceRef.current = false;
        setHandsFreeVoice(false);
        setActiveSection('guidance');
        const input = document.getElementById('ask-camera-input');
        input?.focus();
        speakMessage(
          'Browser speech recognition is unavailable here. Focus moved to the Ask Camera text box.',
          { urgent: true }
        );
        return;
      }

      if (!silentTone) {
        audioEngine.stopSpeech();
        isAssistantSpeakingRef.current = false;
        setIsAssistantSpeaking(false);
        audioEngine.playMicTone(true, audioSettings.spatialEarcons);
      }

      const rec = new SpeechRecCtor();
      rec.lang = getSpeechRecognitionLang(audioSettings.languageCode);
      rec.continuous = false;
      rec.interimResults = true;

      let finalSpoken = '';
      let hadFatalError = false;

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
        isListeningRef.current = false;
        setIsListening(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          hadFatalError = true;
          handsFreeVoiceRef.current = false;
          setHandsFreeVoice(false);
          clearRestartListenTimer();
          speakMessage(
            'Microphone permission is blocked. Please allow microphone access to use Hands-Free AI Voice.',
            { urgent: true }
          );
        } else if (event.error !== 'no-speech' && event.error !== 'aborted' && !handsFreeVoiceRef.current) {
          speakMessage(
            'Microphone could not capture speech. Please try again or type your question.',
            { urgent: true }
          );
        }
      };

      rec.onend = () => {
        isListeningRef.current = false;
        setIsListening(false);
        if (!silentTone && !handsFreeVoiceRef.current) {
          audioEngine.playMicTone(false, audioSettings.spatialEarcons);
        }
        const captured = finalSpoken.trim();
        if (captured) {
          void processSpokenCommand(captured);
        } else if (!hadFatalError && handsFreeVoiceRef.current && !isAssistantSpeakingRef.current) {
          // Smoothly resume listening in Hands-Free AI Voice mode after silence timeout
          scheduleHandsFreeResume(480);
        }
      };

      recognitionRef.current = rec;
      if (!silentTone) {
        setTranscriptPreview('');
      }
      isListeningRef.current = true;
      setIsListening(true);
      try {
        rec.start();
      } catch {
        isListeningRef.current = false;
        setIsListening(false);
      }
    },
    [
      audioSettings.languageCode,
      audioSettings.spatialEarcons,
      clearRestartListenTimer,
      processSpokenCommand,
      scheduleHandsFreeResume,
      speakMessage,
    ]
  );

  useEffect(() => {
    startVoiceSessionRef.current = startVoiceSession;
  }, [startVoiceSession]);

  // Real-Time Barge-In Voice Interruption (ONLY for offline/fallback SpeechRecognition mode;
  // when Gemini Live Jarvis is active, native 0ms barge-in runs directly inside the Live audio stream!)
  useEffect(() => {
    if (
      !handsFreeVoice ||
      liveJarvisStatus === 'connected' ||
      liveJarvisStatus === 'listening' ||
      liveJarvisStatus === 'speaking' ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }

    let cancelled = false;
    let micStream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let pollTimer: number | null = null;

    const startBargeInMonitor = async () => {
      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        if (cancelled) {
          micStream.getTracks().forEach((t) => t.stop());
          return;
        }

        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;

        audioCtx = new Ctx();
        const source = audioCtx.createMediaStreamSource(micStream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const samples = new Float32Array(analyser.fftSize);
        let speechStreak = 0;

        pollTimer = window.setInterval(() => {
          if (!handsFreeVoiceRef.current || liveJarvisActiveRef.current) return;
          if (!isAssistantSpeakingRef.current || isListeningRef.current) {
            speechStreak = 0;
            return;
          }
          analyser.getFloatTimeDomainData(samples);
          let sumSq = 0;
          for (let i = 0; i < samples.length; i++) {
            sumSq += samples[i] * samples[i];
          }
          const rms = Math.sqrt(sumSq / samples.length);
          if (rms > 0.085) {
            speechStreak += 1;
            if (speechStreak >= 3) {
              speechStreak = 0;
              audioEngine.stopSpeech();
              isAssistantSpeakingRef.current = false;
              setIsAssistantSpeaking(false);
              clearRestartListenTimer();
              audioEngine.playMicTone(true, audioSettings.spatialEarcons);
              window.setTimeout(() => {
                if (handsFreeVoiceRef.current && !isListeningRef.current && !liveJarvisActiveRef.current) {
                  startVoiceSessionRef.current?.(true);
                }
              }, 110);
            }
          } else {
            speechStreak = Math.max(0, speechStreak - 1);
          }
        }, 65);
      } catch {
        // Ignore if browser/device blocks secondary mic monitor
      }
    };

    void startBargeInMonitor();

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (audioCtx) void audioCtx.close().catch(() => {});
      if (micStream) micStream.getTracks().forEach((t) => t.stop());
    };
  }, [audioSettings.spatialEarcons, clearRestartListenTimer, handsFreeVoice, liveJarvisStatus]);

  // Push live GPS street & destination changes directly into active Real-Time Live Jarvis session
  useEffect(() => {
    if (!liveJarvisActiveRef.current) return;
    const parts: string[] = [];
    if (calibration.liveStreetAddress) {
      parts.push(`User live street is now ${calibration.liveStreetAddress}`);
    } else if (calibration.gpsLatitude !== null && calibration.gpsLongitude !== null) {
      parts.push(`User live GPS is ${calibration.gpsLatitude.toFixed(5)}, ${calibration.gpsLongitude.toFixed(5)}`);
    }
    if (destination) {
      parts.push(`Current destination: ${destination}`);
    }
    if (parts.length > 0) {
      geminiLiveJarvis.sendContextUpdate(`Context update: ${parts.join('. ')}.`, false);
    }
  }, [calibration.gpsLatitude, calibration.gpsLongitude, calibration.liveStreetAddress, destination]);

  // Gracefully stop Live Jarvis WebSocket if user switches to Offline Mode
  useEffect(() => {
    if (offlineMode && liveJarvisActiveRef.current) {
      geminiLiveJarvis.stop();
      liveJarvisActiveRef.current = false;
      setLiveJarvisStatus('idle');
      setLiveJarvisReply('');
      if (handsFreeVoiceRef.current) {
        setLastAiActionLabel('Offline Hands-Free Jarvis');
        scheduleHandsFreeResume(350);
      }
    }
  }, [offlineMode, scheduleHandsFreeResume]);

  // Unified AI Jarvis Action Controller: runs ALL ClearWay tools directly from Live Jarvis tool calls or speech!
  const executeJarvisAction = useCallback(
    (rawAction: string, rawValue?: string) => {
      const action = (rawAction || '').trim().toLowerCase();
      const value = (rawValue || '').trim();
      const now = Date.now();
      const dedupeKey = `${action}:${value.toLowerCase()}`;
      if (
        lastToolActionAtRef.current.action === dedupeKey &&
        now - lastToolActionAtRef.current.at < 1600
      ) {
        return;
      }
      lastToolActionAtRef.current = { action: dedupeKey, at: now };

      switch (action) {
        case 'scan_path':
          setLastAiActionLabel('Jarvis · Scanning Path');
          void runSpatialScan({ manualTrigger: true, forceSpeak: true });
          break;
        case 'lens_inspect':
          setLastAiActionLabel('Jarvis · Lens Inspect');
          void handleLensInspect(value || undefined);
          break;
        case 'where_am_i':
          setLastAiActionLabel('Jarvis · Where Am I');
          void handleRecallWhereAmI();
          break;
        case 'recalibrate':
          setLastAiActionLabel('Jarvis · Recalibrating');
          handleRecalibrate();
          break;
        case 'start_camera':
          setLastAiActionLabel('Jarvis · Starting Camera');
          void startLiveCamera(facingMode);
          break;
        case 'flip_camera':
          setLastAiActionLabel('Jarvis · Flipping Camera');
          void startLiveCamera(facingMode === 'environment' ? 'user' : 'environment');
          break;
        case 'open_map':
          setRoutesSubView('maps');
          setActiveSection('routes');
          setLastAiActionLabel('Jarvis · Opened 10ft Satellite Map');
          break;
        case 'record_safe_route':
          if (!isRecordingSafeRoute) {
            setRoutesSubView('maps');
            setActiveSection('routes');
            handleToggleRecordSafeRoute();
            setLastAiActionLabel('Jarvis · Recording Safe Route');
          }
          break;
        case 'stop_record_safe_route':
          if (isRecordingSafeRoute) {
            handleToggleRecordSafeRoute();
            setLastAiActionLabel('Jarvis · Saved Safe Route');
          }
          break;
        case 'pin_obstacle':
          handlePinCurrentObstacle();
          setLastAiActionLabel('Jarvis · Pinned Obstacle');
          break;
        case 'guide_back_safe_route': {
          const targetRoute =
            recordedSafeRoutes.find((r) => r.id === selectedSafeRouteId) ||
            recordedSafeRoutes[0] ||
            null;
          if (targetRoute) {
            setRoutesSubView('maps');
            setActiveSection('routes');
            handleStartSafeReturn(targetRoute);
            setLastAiActionLabel('Jarvis · Safe Return Active');
          } else if (liveJarvisActiveRef.current) {
            geminiLiveJarvis.sendContextUpdate(
              `Speak strictly in ${activeLanguage.name}. Tell the user no safe return route has been recorded yet, and offer to start recording their route now.`,
              true
            );
          }
          break;
        }
        case 'read_all_objects':
          setLastAiActionLabel('Jarvis · Reading All Objects');
          handleReadAllObjects();
          break;
        case 'ask_help':
          setLastAiActionLabel('Jarvis · Safety Help');
          void handleAskForHelp();
          break;
        case 'next_step':
          setLastAiActionLabel('Jarvis · Next Route Step');
          routeActionsRef.current?.stepRoute(1);
          break;
        case 'prev_step':
          setLastAiActionLabel('Jarvis · Previous Route Step');
          routeActionsRef.current?.stepRoute(-1);
          break;
        case 'repeat_step':
          setLastAiActionLabel('Jarvis · Repeating Step');
          routeActionsRef.current?.repeatRouteStep();
          break;
        case 'set_destination':
          if (value) {
            setDestination(value);
            setLastAiActionLabel(`Jarvis · Destination: ${value}`);
            void runSpatialScan({ manualTrigger: true, forceSpeak: true });
          }
          break;
        case 'switch_language': {
          const matchedLang = findLanguageBySpokenOrName(value);
          if (matchedLang) {
            handleSelectLanguage(matchedLang.code);
          }
          break;
        }
        case 'change_voice':
          handleChangeJarvisVoice(value || 'next');
          break;
        case 'stop_jarvis':
          pendingAutoJarvisOnGestureRef.current = false;
          geminiLiveJarvis.stop();
          liveJarvisActiveRef.current = false;
          handsFreeVoiceRef.current = false;
          setHandsFreeVoice(false);
          setLiveJarvisStatus('idle');
          setLiveJarvisReply('');
          setLastAiActionLabel('Live Jarvis Off');
          break;
        default:
          break;
      }
    },
    [
      activeLanguage.name,
      facingMode,
      handleAskForHelp,
      handleChangeJarvisVoice,
      handleLensInspect,
      handlePinCurrentObstacle,
      handleReadAllObjects,
      handleRecallWhereAmI,
      handleRecalibrate,
      handleSelectLanguage,
      handleStartSafeReturn,
      handleToggleRecordSafeRoute,
      isRecordingSafeRoute,
      recordedSafeRoutes,
      runSpatialScan,
      selectedSafeRouteId,
      startLiveCamera,
    ]
  );

  useEffect(() => {
    executeJarvisActionRef.current = executeJarvisAction;
  }, [executeJarvisAction]);

  // Launch or reconnect Real-Time Human Live Jarvis (`gemini-3.8-live`) with chosen voice, language & full app control
  const startLiveJarvisSession = useCallback(
    (overrides?: {
      voiceName?: JarvisVoiceName;
      languageName?: string;
      customGreeting?: string;
    }) => {
      const chosenVoice = overrides?.voiceName ?? jarvisVoiceNameRef.current;
      const chosenLang = overrides?.languageName ?? activeLanguage.name;
      setLastAiActionLabel(`Connecting Live Jarvis (${chosenVoice})...`);
      setLiveJarvisStatus('connecting');
      setLiveJarvisReply('');
      lastLiveActionTextRef.current = '';

      const activeRouteNow = savedRoutes.find((r) => r.id === activeRouteId) ?? null;
      const activeStepNow = activeRouteNow?.steps[activeStepIndex] ?? null;
      const activeRouteSummary = activeRouteNow
        ? `${activeRouteNow.name} (${activeRouteNow.totalDistanceText}), step ${activeStepIndex + 1}/${activeRouteNow.steps.length}: ${activeStepNow?.instruction || ''}`
        : null;

      void geminiLiveJarvis
        .start({
          language: chosenLang,
          voiceName: chosenVoice,
          customGreeting: overrides?.customGreeting,
          destination,
          liveStreetAddress: calibration.liveStreetAddress,
          gpsLatitude: calibration.gpsLatitude,
          gpsLongitude: calibration.gpsLongitude,
          headingDegrees: calibration.compassHeading ?? calibration.referenceBearing,
          savedPlaces: memories.slice(0, 10).map((m) => `${m.name} (${m.environment})`),
          activeRouteSummary,
          latestSceneSummary: analysis
            ? `${analysis.urgentAlert}. ${analysis.sceneSummary}`
            : null,
          getVideoFrameBase64: () => captureCurrentFrame(true)?.dataUrl ?? null,
          onStatusChange: (status) => {
            setLiveJarvisStatus(status);
            if (status === 'listening' || status === 'connected') {
              pendingAutoJarvisOnGestureRef.current = false;
              audioEngine.stopSpeech();
              liveJarvisActiveRef.current = true;
              isListeningRef.current = true;
              isAssistantSpeakingRef.current = false;
              setIsListening(true);
              setIsAssistantSpeaking(false);
              setLastAiActionLabel(`Live Jarvis (${jarvisVoiceNameRef.current}) · Listening`);
            } else if (status === 'speaking') {
              liveJarvisActiveRef.current = true;
              isAssistantSpeakingRef.current = true;
              setIsAssistantSpeaking(true);
              setLastAiActionLabel(`Live Jarvis (${jarvisVoiceNameRef.current}) Speaking`);
            } else if (status === 'idle') {
              liveJarvisActiveRef.current = false;
              isListeningRef.current = false;
              isAssistantSpeakingRef.current = false;
              setIsListening(false);
              setIsAssistantSpeaking(false);
            }
          },
          onUserInterrupted: () => {
            audioEngine.triggerHaptic(28, audioSettings.hapticFeedback);
            setLiveJarvisReply('');
            setIsAssistantSpeaking(false);
            isAssistantSpeakingRef.current = false;
            setLastAiActionLabel('Stopped · Listening carefully to you');
          },
          onToolCall: (calls: LiveJarvisToolCall[]) => {
            for (const call of calls) {
              const action = typeof call.args?.action === 'string' ? call.args.action : '';
              const value = typeof call.args?.value === 'string' ? call.args.value : '';
              if (action) {
                executeJarvisActionRef.current?.(action, value);
              }
            }
          },
          onUserTranscript: (spokenText) => {
            setTranscriptPreview(spokenText);
            const lower = spokenText.toLowerCase();
            if (lower === lastLiveActionTextRef.current) return;

            // Transcript safety net for instant execution of all ClearWay commands (deduped against native tool calls!)
            if (
              lower.includes('turn off voice') ||
              lower.includes('stop hands free') ||
              lower.includes('hands free off') ||
              lower.includes('stop jarvis')
            ) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('stop_jarvis');
              return;
            }
            const spokenLang = detectSpokenLanguageSwitch(spokenText);
            if (spokenLang) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('switch_language', spokenLang.name);
              return;
            }
            if (
              lower.includes('change voice') ||
              lower.includes('switch voice') ||
              lower.includes('change your voice') ||
              lower.includes('different voice') ||
              lower.includes('female voice') ||
              lower.includes('male voice') ||
              lower.includes('voice to charon') ||
              lower.includes('voice to kore') ||
              lower.includes('voice to aoede') ||
              lower.includes('voice to fenrir') ||
              lower.includes('voice to puck')
            ) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('change_voice', spokenText);
              return;
            }
            if (lower.includes('scan path') || lower.includes('scan ahead') || lower.includes('scan now')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('scan_path');
            } else if (
              lower.includes('lens inspect') ||
              lower.includes('use lens') ||
              lower.includes('inspect with lens') ||
              lower.includes('read sign') ||
              lower.includes('read text')
            ) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('lens_inspect', spokenText);
            } else if (lower.includes('where am i')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('where_am_i');
            } else if (lower.includes('stop recording') || lower.includes('save route')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('stop_record_safe_route');
            } else if (lower.includes('record route') || lower.includes('record path') || lower.includes('record my way')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('record_safe_route');
            } else if (lower.includes('pin obstacle') || lower.includes('mark obstacle')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('pin_obstacle');
            } else if (lower.includes('guide back') || lower.includes('return safely') || lower.includes('take me back')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('guide_back_safe_route');
            } else if (lower.includes('read all objects') || lower.includes('list objects')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('read_all_objects');
            } else if (lower.includes('open map') || lower.includes('satellite map') || lower.includes('street map')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('open_map');
            } else if (lower.includes('flip camera') || lower.includes('switch camera')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('flip_camera');
            } else if (lower.includes('start camera') || lower.includes('open camera')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('start_camera');
            } else if (lower.includes('recalibrate')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('recalibrate');
            } else if (lower.includes('next step')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('next_step');
            } else if (lower.includes('previous step') || lower.includes('prev step')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('prev_step');
            } else if (lower.includes('repeat step')) {
              lastLiveActionTextRef.current = lower;
              executeJarvisActionRef.current?.('repeat_step');
            }
          },
          onJarvisTranscript: (jarvisText, turnComplete) => {
            setLiveJarvisReply(jarvisText);
            if (turnComplete && jarvisText.trim()) {
              appendLog('answer', jarvisText.trim());
              lastLiveActionTextRef.current = '';
            }
          },
          onFatalError: () => {
            // Handled cleanly via fallback below
          },
        })
        .then((ok) => {
          if (!ok && handsFreeVoiceRef.current) {
            liveJarvisActiveRef.current = false;
            setLiveJarvisStatus('idle');
            if (pendingAutoJarvisOnGestureRef.current) {
              // Browser waited for first tap before unlocking mic/audio; gesture listener will launch Live Jarvis immediately
              setLastAiActionLabel('Tap anywhere to activate Live Jarvis');
              return;
            }
            setLastAiActionLabel('Hands-Free Voice On');
            speakMessage(
              'Hands-Free AI Voice is on. Speak naturally anytime—I can watch your camera and answer anything.',
              { urgent: true, logType: 'system' }
            );
          }
        });
    },
    [
      activeLanguage.name,
      activeRouteId,
      activeStepIndex,
      analysis,
      appendLog,
      audioSettings.hapticFeedback,
      calibration.compassHeading,
      calibration.gpsLatitude,
      calibration.gpsLongitude,
      calibration.liveStreetAddress,
      calibration.referenceBearing,
      captureCurrentFrame,
      destination,
      memories,
      savedRoutes,
      speakMessage,
    ]
  );

  useEffect(() => {
    startLiveJarvisSessionRef.current = startLiveJarvisSession;
  }, [startLiveJarvisSession]);

  // Toggle Real-Time Human Jarvis Voice (Gemini Live `gemini-3.8-live` online, Offline Jarvis Brain offline)
  const handleToggleHandsFreeVoice = useCallback(() => {
    if (handsFreeVoiceRef.current || liveJarvisActiveRef.current) {
      pendingAutoJarvisOnGestureRef.current = false;
      handsFreeVoiceRef.current = false;
      liveJarvisActiveRef.current = false;
      geminiLiveJarvis.stop();
      setLiveJarvisStatus('idle');
      setLiveJarvisReply('');
      setHandsFreeVoice(false);
      clearRestartListenTimer();
      if (isListeningRef.current && recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore
        }
      }
      isListeningRef.current = false;
      setIsListening(false);
      isAssistantSpeakingRef.current = false;
      setIsAssistantSpeaking(false);
      audioEngine.playMicTone(false, audioSettings.spatialEarcons);
      setLastAiActionLabel('Live Jarvis Off');
      speakMessage('Live Jarvis voice paused.', {
        urgent: true,
        preferInstantLocal: true,
        logType: 'system',
      });
      return;
    }

    handsFreeVoiceRef.current = true;
    setHandsFreeVoice(true);
    audioEngine.stopSpeech();
    audioEngine.playMicTone(true, audioSettings.spatialEarcons);

    // Offline Mode -> Instant local Hands-Free Jarvis (Web Speech + Offline Jarvis Brain / Browser Local LLM)
    if (offlineMode) {
      setLastAiActionLabel('Offline Hands-Free Jarvis');
      speakMessage(
        'Offline Hands-Free Jarvis is on. Ask anything or say scan path, where am I, or open map.',
        { urgent: true, preferInstantLocal: true, logType: 'system' }
      );
      return;
    }

    // Online Mode -> Launch REAL-TIME Native Human Jarvis (`gemini-3.8-live`) with 1-FPS Live Camera Watch + Full App Tools!
    startLiveJarvisSession();
  }, [
    audioSettings.spatialEarcons,
    clearRestartListenTimer,
    offlineMode,
    speakMessage,
    startLiveJarvisSession,
  ]);

  // 1-Tap Single Voice Command (or interrupt & speak immediately)
  const handleToggleVoiceCommand = useCallback(() => {
    if (isListeningRef.current && recognitionRef.current) {
      clearRestartListenTimer();
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      isListeningRef.current = false;
      setIsListening(false);
      audioEngine.playMicTone(false, audioSettings.spatialEarcons);
      return;
    }
    startVoiceSession(false);
  }, [audioSettings.spatialEarcons, clearRestartListenTimer, startVoiceSession]);

  const handleSelectSampleScene = useCallback(
    (scene: SampleCameraScene) => {
      stopLiveCamera();
      setCameraError(null);
      setCameraMode('sample');
      setActiveSample(scene);
      setDestination(scene.suggestedDestination);
      setLensResult(null);
      setCalibration((prev) => ({ ...prev, referenceBearing: scene.defaultBearing }));
      resetOfflineMotionBaseline();

      const matchingRoute = savedRoutes.find((r) => r.destination === scene.suggestedDestination);
      if (matchingRoute) {
        setActiveRouteId(matchingRoute.id);
        setActiveStepIndex(0);
      }

      speakMessage(`Switched camera preview to ${scene.label}. Tap Scan Path or Where Am I.`, {
        urgent: true,
        logType: 'system',
      });
    },
    [savedRoutes, speakMessage, stopLiveCamera]
  );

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
      setLensResult(null);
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

  const handleSelectRoute = useCallback(
    (route: SavedRoute) => {
      setActiveRouteId(route.id);
      setActiveStepIndex(0);
      setDestination(route.destination);
      setActiveSection('guidance');
      const first = route.steps[0];
      speakMessage(
        `Selected route ${route.name}, ${route.totalDistanceText}. Step 1: ${first.instruction}`,
        { urgent: false, logType: 'route' }
      );
    },
    [speakMessage]
  );

  const handleStepRoute = useCallback(
    (delta: number) => {
      const route = savedRoutes.find((r) => r.id === activeRouteId);
      if (!route) return;
      const nextIdx = activeStepIndex + delta;
      if (nextIdx >= route.steps.length) {
        handleCompleteRouteAndAutoSave();
        return;
      }
      const clamped = Math.max(0, nextIdx);
      setActiveStepIndex(clamped);
      const step = route.steps[clamped];
      speakMessage(
        `Step ${clamped + 1} of ${route.steps.length}: ${step.instruction} Landmark cue: ${step.landmarkCue}`,
        { urgent: false, logType: 'route' }
      );
    },
    [activeRouteId, activeStepIndex, handleCompleteRouteAndAutoSave, savedRoutes, speakMessage]
  );

  const handleRepeatRouteStep = useCallback(() => {
    const route = savedRoutes.find((r) => r.id === activeRouteId);
    const step = route?.steps[activeStepIndex];
    if (!route || !step) return;
    speakMessage(
      `Route to ${route.destination}, step ${activeStepIndex + 1}: ${step.instruction} Landmark cue: ${step.landmarkCue}`,
      { urgent: false, logType: 'route' }
    );
  }, [activeRouteId, activeStepIndex, savedRoutes, speakMessage]);

  useEffect(() => {
    routeActionsRef.current = {
      stepRoute: handleStepRoute,
      repeatRouteStep: handleRepeatRouteStep,
    };
  }, [handleRepeatRouteStep, handleStepRoute]);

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
          target.tagName === 'SELECT' ||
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
      } else if (key === 'l') {
        e.preventDefault();
        void handleLensInspect();
      } else if (key === 'm') {
        e.preventDefault();
        void handleRecallWhereAmI();
      } else if (key === 'r') {
        e.preventDefault();
        handleRecalibrate();
      } else if (key === 'o') {
        e.preventDefault();
        handleToggleOfflineMode();
      } else if (key === 'h') {
        e.preventDefault();
        void handleAskForHelp();
      } else if (key === 'g') {
        e.preventDefault();
        handleToggleGuidance();
      } else if (key === 'a') {
        e.preventDefault();
        handleReadAllObjects();
      } else if (key === 'f') {
        e.preventDefault();
        handleToggleHandsFreeVoice();
      } else if (key === 'b') {
        e.preventDefault();
        handleExplainAllButtons();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleAskForHelp,
    handleExplainAllButtons,
    handleLensInspect,
    handleReadAllObjects,
    handleRecallWhereAmI,
    handleRecalibrate,
    handleToggleGuidance,
    handleToggleHandsFreeVoice,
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

      {/* Main Responsive Workspace */}
      <main id="main-workspace" className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8">
        {/* Clean Contextual Intro Bar with PWA Install Trigger */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-950 dark:text-stone-50">
              Voice-Guided Camera Eyes
            </h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Multilingual Jarvis guidance, live object recognition &amp; turn directions, indoor/outdoor location memory, and downloadable offline maps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-stone-600 dark:text-stone-400">
              <span>{activeLanguage.nativeLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                {calibration.liveStreetAddress
                  ? `GPS: ${calibration.liveStreetAddress.slice(0, 32)}`
                  : calibration.gpsLatitude !== null && calibration.gpsLongitude !== null
                    ? `GPS: ${calibration.gpsLatitude.toFixed(4)}, ${calibration.gpsLongitude.toFixed(4)}`
                    : 'GPS: Live Watch'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {offlineMode
                  ? `Offline · ${activeLocalLlmId || audioSettings.localVisionModel}`
                  : audioSettings.cloudVisionModel === 'auto'
                    ? `Auto (${TOTAL_MODEL_COUNT} Models)`
                    : audioSettings.cloudVisionModel}
              </span>
              <span aria-hidden="true">·</span>
              <span>{memories.length} Saved Places</span>
            </div>
            <PWAInstallButton
              onAnnounce={(msg) => speakMessage(msg, { urgent: true, logType: 'system' })}
            />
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
              isScanning={isScanning || isLensInspecting || isRecallingLocation}
              isGuidanceActive={isGuidanceActive}
              scanIntervalSec={audioSettings.autoScanIntervalSec}
              liveScanTicks={liveScanTicks}
              analysis={analysis}
              calibration={calibration}
              onStartLiveCamera={() => void startLiveCamera(facingMode)}
              onFlipCamera={() =>
                void startLiveCamera(facingMode === 'environment' ? 'user' : 'environment')
              }
              onSelectSampleScene={handleSelectSampleScene}
              onUploadImage={handleUploadImage}
              onDoubleTapRecalibrate={handleRecalibrate}
              onReplayAnswer={() => {
                if (!analysis) {
                  void runSpatialScan({ manualTrigger: true });
                  return;
                }
                const objs = analysis.visibleObjects
                  .slice(0, 3)
                  .map((o) => o.name)
                  .filter(Boolean);
                const objPart = objs.length > 0 ? `Objects: ${objs.join(', ')}. ` : '';
                const routePart =
                  analysis.safestPathInstruction &&
                  analysis.safestPathInstruction.toLowerCase() !== analysis.urgentAlert.toLowerCase()
                    ? ` Route: ${analysis.safestPathInstruction}`
                    : '';
                speakMessage(`${objPart}${analysis.urgentAlert}${routePart}`.trim(), {
                  urgent: true,
                  forceLiveSpeak: true,
                });
              }}
            />

            <GuidanceControlsBar
              isListening={isListening}
              handsFreeVoice={handsFreeVoice}
              liveJarvisStatus={liveJarvisStatus}
              liveJarvisReply={liveJarvisReply}
              blindSafeTapMode={blindSafeTapMode}
              isVoiceOrchestrating={isVoiceOrchestrating}
              isAssistantSpeaking={isAssistantSpeaking}
              lastAiActionLabel={lastAiActionLabel}
              voiceSupported={voiceSupported}
              transcriptPreview={transcriptPreview}
              isScanning={isScanning}
              isLensInspecting={isLensInspecting}
              offlineMode={offlineMode}
              isCalibrating={calibration.isCalibrating}
              onToggleHandsFreeVoice={handleToggleHandsFreeVoice}
              onToggleBlindSafeTap={handleToggleBlindSafeTap}
              onToggleVoiceCommand={handleToggleVoiceCommand}
              onExplainAllButtons={handleExplainAllButtons}
              onOpenCloseUpMap={handleOpenCloseUpMap}
              onScanNow={() => void runSpatialScan({ manualTrigger: true })}
              onLensInspect={() => void handleLensInspect()}
              onRecalibrate={handleRecalibrate}
              onToggleOfflineMode={handleToggleOfflineMode}
              onAskForHelp={() => void handleAskForHelp()}
            />
          </div>

          {/* Right Column: Live Side Instructions, AI Voice Companion, Close-Up Street Map, Location Memory & 62 Models */}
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
              lensResult={lensResult}
              logs={logs}
              savedRoutes={savedRoutes}
              activeRouteId={activeRouteId}
              activeStepIndex={activeStepIndex}
              onSelectRoute={handleSelectRoute}
              onStepRoute={handleStepRoute}
              onCompleteRouteAndAutoSave={handleCompleteRouteAndAutoSave}
              onRepeatRouteStep={handleRepeatRouteStep}
              onSaveCustomRoute={handleSaveCustomRoute}
              onSpeakText={(text, urgent) => speakMessage(text, { urgent })}
              onReadAllObjects={handleReadAllObjects}
              audioSettings={audioSettings}
              onUpdateAudioSettings={(patch) =>
                setAudioSettings((prev) => ({ ...prev, ...patch }))
              }
              onSelectLanguage={handleSelectLanguage}
              isDarkTheme={isDarkTheme}
              onToggleTheme={() => setIsDarkTheme((prev) => !prev)}
              memories={memories}
              activeMemoryId={activeMemoryId}
              isRecallingLocation={isRecallingLocation}
              lastRecallSummary={lastRecallSummary}
              onRecordCurrentPlace={(name, env, notes) =>
                handleRecordCurrentPlace(name, env, notes, false)
              }
              onRecallWhereAmI={() => void handleRecallWhereAmI()}
              onOpenAndGuideMemory={handleOpenAndGuideMemory}
              onDeleteMemory={handleDeleteMemory}
              gpsLatitude={calibration.gpsLatitude}
              gpsLongitude={calibration.gpsLongitude}
              liveStreetAddress={calibration.liveStreetAddress}
              compassHeading={calibration.compassHeading}
              routesSubView={routesSubView}
              onChangeRoutesSubView={setRoutesSubView}
              downloadedRegions={downloadedRegions}
              isDownloadingRegion={isDownloadingRegion}
              downloadProgress={downloadProgress}
              mapsGroundingResult={mapsGroundingResult}
              isSearchingMaps={isSearchingMaps}
              onDownloadRegion={(params) => void handleDownloadOfflineRegion(params)}
              onDeleteRegion={(region) => void handleDeleteOfflineRegion(region)}
              onSelectRegionForOfflineUse={handleSelectRegionForOfflineUse}
              onSaveMapRoute={handleSaveMapRoute}
              onSearchMapsGrounding={(q, lat, lng) => void handleSearchMapsGrounding(q, lat, lng)}
              onRequestCurrentGps={requestGpsFix}
              modelStatus={modelStatus}
              webCachedModels={webCachedModels}
              cachingModelId={cachingModelId}
              cachingProgressText={cachingProgressText}
              onCacheWebModel={(id) => void handleCacheWebModel(id)}
              onClearWebModelCache={() => void handleClearWebModelCache()}
              onRefreshModelStatus={() => void fetchModelRuntimeStatus()}
              cachedLocalLlms={cachedLocalLlms}
              activeLocalLlmId={activeLocalLlmId}
              downloadingLlmId={downloadingLlmId}
              llmDownloadProgress={llmDownloadProgress}
              onDownloadLocalLlm={(id) => void handleDownloadLocalLlm(id)}
              onClearLocalLlmCache={() => void handleClearLocalLlmCache()}
              isGuidanceActive={isGuidanceActive}
              handsFreeVoice={handsFreeVoice}
              isListening={isListening}
              isVoiceOrchestrating={isVoiceOrchestrating}
              isAssistantSpeaking={isAssistantSpeaking}
              lastAiActionLabel={lastAiActionLabel}
              onReplayAlert={() => {
                const text =
                  analysis?.urgentAlert ||
                  lastSpokenAlertRef.current ||
                  'No voice alert yet. Turn on Hands-Free AI Voice or tap Scan Path to hear instructions.';
                speakMessage(text, { urgent: true });
              }}
              onExplainAllButtons={handleExplainAllButtons}
              recordedSafeRoutes={recordedSafeRoutes}
              isRecordingSafeRoute={isRecordingSafeRoute}
              recordingPath={recordingPath}
              recordingObstacles={recordingObstacles}
              selectedSafeRouteId={selectedSafeRouteId}
              activeReturnRouteId={activeReturnRouteId}
              onToggleRecordSafeRoute={handleToggleRecordSafeRoute}
              onPinCurrentObstacle={handlePinCurrentObstacle}
              onStartSafeReturn={handleStartSafeReturn}
              onStopSafeReturn={handleStopSafeReturn}
              onSelectSafeRoute={setSelectedSafeRouteId}
              onSpeakReturnBriefing={handleSpeakReturnBriefing}
              onDeleteSafeRoute={handleDeleteSafeRoute}
            />
          </div>
        </div>
      </main>

      {/* Ask for Help Orientation & Emergency Modal */}
      <HelpAssistModal
        isOpen={isHelpModalOpen}
        isLoading={isHelpLoading}
        helpResult={helpResult}
        calibration={calibration}
        destination={destination}
        trustedHelperPhone={audioSettings.trustedHelperPhone}
        onClose={() => setIsHelpModalOpen(false)}
        onRefreshHelp={() => void handleAskForHelp()}
        onSpeakText={(text, urgent) => speakMessage(text, { urgent })}
      />

      {/* Mobile Compact Thumb-Zone Bottom Bar */}
      <MobileBottomBar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        objectCount={analysis?.visibleObjects.length ?? 0}
      />
    </div>
  );
}
