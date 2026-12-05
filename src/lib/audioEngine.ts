import type { AudioSettings, SeverityLevel, SpatialZone } from '../types/navigation';

class ClearWayAudioEngine {
  private audioCtx: AudioContext | null = null;
  private buzzerCtx: AudioContext | null = null;
  private buzzerActiveUntilMs = 0;
  private lastBuzzerPlayedAtMs = 0;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private activeTtsAbort: AbortController | null = null;
  private speechSeq = 0;
  private charonAudioCache = new Map<string, { audioBase64: string; mimeType: string }>();
  private isMuted = false;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.audioCtx = new Ctx();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  /**
   * Dedicated isolated AudioContext solely for the proximity buzzer / spatial earcons
   * so buzzer tones NEVER collide with, interrupt, or duck Live Human Jarvis voice playback.
   */
  private getBuzzerContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.buzzerCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.buzzerCtx = new Ctx();
      }
    }
    if (this.buzzerCtx && this.buzzerCtx.state === 'suspended') {
      void this.buzzerCtx.resume();
    }
    return this.buzzerCtx;
  }

  /**
   * Returns true while the proximity buzzer is sounding (plus a short 220ms room echo tail)
   * so Live Jarvis's mic barge-in detector ignores the buzzer and never cuts off Jarvis's voice.
   */
  public isBuzzerActive(): boolean {
    return Date.now() < this.buzzerActiveUntilMs;
  }

  public unlockAudioContexts() {
    this.getContext();
    this.getBuzzerContext();
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (muted) {
      this.stopSpeech();
    }
  }

  public stopSpeech() {
    this.speechSeq += 1;
    if (this.activeTtsAbort) {
      this.activeTtsAbort.abort();
      this.activeTtsAbort = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.activeHtmlAudio) {
      this.activeHtmlAudio.pause();
      this.activeHtmlAudio.currentTime = 0;
      this.activeHtmlAudio = null;
    }
  }

  public triggerHaptic(pattern: number | number[], enabled = true) {
    if (!enabled) return;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }

  /**
   * Dedicated 3-foot wall / close-object proximity buzzer on an isolated AudioContext
   * using a crisp high-clarity frequency band (1850Hz–2250Hz, highpass > 1400Hz) so it stays
   * cleanly separated from human Jarvis voice formants and NEVER cancels or disturbs speech.
   */
  public playProximityBuzzer(
    zone: SpatialZone,
    distanceFeet: number,
    settings: Pick<AudioSettings, 'spatialEarcons' | 'hapticFeedback'>
  ) {
    if (this.isMuted) return;
    const nowMs = Date.now();
    if (nowMs - this.lastBuzzerPlayedAtMs < 650) return;
    this.lastBuzzerPlayedAtMs = nowMs;

    const veryClose = distanceFeet <= 2;
    this.triggerHaptic(veryClose ? [110, 40, 110, 40, 130] : [90, 45, 90], settings.hapticFeedback);

    if (!settings.spatialEarcons) return;
    const ctx = this.getBuzzerContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const panValue = zone === 'left' ? -0.88 : zone === 'right' ? 0.88 : 0;
    const pulses = veryClose ? 3 : 2;
    const spacing = veryClose ? 0.105 : 0.125;
    const baseFreq = veryClose ? 2150 : 1850;
    const totalDurationMs = Math.round((pulses * spacing + 0.14) * 1000) + 220;
    this.buzzerActiveUntilMs = Math.max(this.buzzerActiveUntilMs, nowMs + totalDurationMs);

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.setValueAtTime(1400, now);

    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(panValue, now);
      highpass.connect(panner);
      panner.connect(ctx.destination);
    } else {
      highpass.connect(ctx.destination);
    }

    for (let i = 0; i < pulses; i++) {
      const start = now + i * spacing;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, start + 0.065);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.15, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.08);

      osc.connect(gain);
      gain.connect(highpass);
      osc.start(start);
      osc.stop(start + 0.09);
    }
  }

  /**
   * Plays a directional stereo spatial earcon panned left (-0.85), center (0), or right (+0.85)
   * on the isolated buzzer AudioContext so voice playback is never disturbed.
   */
  public playObstacleEarcon(
    zone: SpatialZone,
    severity: SeverityLevel,
    settings: Pick<AudioSettings, 'spatialEarcons' | 'hapticFeedback'>
  ) {
    if (this.isMuted) return;

    if (severity === 'high') {
      this.triggerHaptic([90, 50, 90, 50, 120], settings.hapticFeedback);
    } else if (severity === 'medium') {
      this.triggerHaptic([60, 40, 60], settings.hapticFeedback);
    }

    if (!settings.spatialEarcons) return;
    const ctx = this.getBuzzerContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const panValue = zone === 'left' ? -0.85 : zone === 'right' ? 0.85 : 0;

    const pulses = severity === 'high' ? 3 : severity === 'medium' ? 2 : 1;
    const baseFreq = severity === 'high' ? 1760 : severity === 'medium' ? 1480 : 1240;
    const spacing = severity === 'high' ? 0.11 : 0.14;
    const totalDurationMs = Math.round((pulses * spacing + 0.12) * 1000) + 200;
    this.buzzerActiveUntilMs = Math.max(this.buzzerActiveUntilMs, Date.now() + totalDurationMs);

    for (let i = 0; i < pulses; i++) {
      const start = now + i * spacing;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, start);
      if (severity === 'high') {
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, start + 0.07);
      }

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(severity === 'high' ? 0.14 : 0.1, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.085);

      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(panValue, start);
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        osc.connect(gain);
        gain.connect(ctx.destination);
      }

      osc.start(start);
      osc.stop(start + 0.095);
    }
  }

  public playClearPathChime(enabled = true) {
    if (this.isMuted || !enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now); // C5
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12); // E5

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.1, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playRecalibrationChime(settings: Pick<AudioSettings, 'spatialEarcons' | 'hapticFeedback'>) {
    this.triggerHaptic([40, 45, 95], settings.hapticFeedback);
    if (this.isMuted || !settings.spatialEarcons) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [440, 587.33, 880];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.13);
    });
  }

  public playMicTone(listening: boolean, enabled = true) {
    if (this.isMuted || !enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(listening ? 520 : 680, now);
    osc.frequency.exponentialRampToValueAtTime(listening ? 780 : 420, now + 0.11);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playModeToggleTone(offline: boolean, enabled = true) {
    if (this.isMuted || !enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = offline ? [620, 420] : [420, 620];
    freqs.forEach((f, idx) => {
      const start = now + idx * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.11);
    });
  }

  private async playBase64Audio(
    audioBase64: string,
    mimeType: string,
    rate: number,
    fallbackText: string,
    langCode: string,
    seq: number,
    onStart?: () => void,
    onEnd?: () => void
  ): Promise<void> {
    if (seq !== this.speechSeq || this.isMuted) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.activeHtmlAudio) {
      this.activeHtmlAudio.pause();
      this.activeHtmlAudio.currentTime = 0;
      this.activeHtmlAudio = null;
    }
    const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
    audio.playbackRate = Math.min(1.5, Math.max(0.9, rate));
    this.activeHtmlAudio = audio;
    audio.onplay = () => onStart?.();
    audio.onended = () => {
      if (this.activeHtmlAudio === audio) this.activeHtmlAudio = null;
      onEnd?.();
    };
    audio.onerror = () => {
      if (this.activeHtmlAudio === audio) this.activeHtmlAudio = null;
      this.speakWithBrowser(fallbackText, rate, langCode, false, onStart, onEnd);
    };
    await audio.play();
  }

  /**
   * Speaks navigation text with the exact same real human Gemini Jarvis voice (`Charon`) as Live Jarvis
   * whenever online and `useGeminiTts` is enabled, with an instant in-memory cache for repeated cues.
   * Falls back seamlessly to on-device voice when offline.
   */
  public async speak(
    text: string,
    options: {
      priority?: 'urgent' | 'normal';
      rate?: number;
      langCode?: string;
      languageName?: string;
      voiceName?: string;
      useGeminiTts?: boolean;
      offlineMode?: boolean;
      preferInstantLocal?: boolean;
      onStart?: () => void;
      onEnd?: () => void;
    } = {}
  ): Promise<void> {
    if (this.isMuted || !text.trim()) return;

    const {
      priority = 'normal',
      rate = 1.15,
      langCode = 'en-US',
      languageName = 'English',
      voiceName = 'Charon',
      useGeminiTts = false,
      offlineMode = false,
      preferInstantLocal = false,
      onStart,
      onEnd,
    } = options;

    if (priority === 'urgent') {
      this.stopSpeech();
    }
    const mySeq = ++this.speechSeq;

    // Use real human Gemini Jarvis voice (identical to Live Jarvis) whenever online
    if (useGeminiTts && !offlineMode && !preferInstantLocal) {
      const cacheKey = `${voiceName}::${languageName}::${text.trim()}`;
      const cached = this.charonAudioCache.get(cacheKey);
      if (cached) {
        try {
          await this.playBase64Audio(
            cached.audioBase64,
            cached.mimeType,
            rate,
            text,
            langCode,
            mySeq,
            onStart,
            onEnd
          );
          return;
        } catch {
          // Fall through to browser speech if autoplay blocked
        }
      }

      if (this.activeTtsAbort) {
        this.activeTtsAbort.abort();
      }
      const controller = new AbortController();
      this.activeTtsAbort = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 4800);
      let fallbackText = text;
      try {
        const res = await fetch('/api/voice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ text, languageName, voiceName }),
        });
        window.clearTimeout(timeoutId);
        if (mySeq !== this.speechSeq) return;
        if (res.ok) {
          const data = (await res.json()) as {
            audioBase64?: string;
            mimeType?: string;
            spokenText?: string;
          };
          if (data.spokenText) {
            fallbackText = data.spokenText;
          }
          if (data.audioBase64) {
            const mime = data.mimeType || 'audio/wav';
            if (this.charonAudioCache.size > 60) {
              const firstKey = this.charonAudioCache.keys().next().value;
              if (firstKey) this.charonAudioCache.delete(firstKey);
            }
            this.charonAudioCache.set(cacheKey, { audioBase64: data.audioBase64, mimeType: mime });
            await this.playBase64Audio(
              data.audioBase64,
              mime,
              rate,
              fallbackText,
              langCode,
              mySeq,
              onStart,
              onEnd
            );
            return;
          }
        }
      } catch {
        window.clearTimeout(timeoutId);
        if (mySeq !== this.speechSeq) return;
        // Fallback immediately to on-device voice if offline or timed out
      } finally {
        if (this.activeTtsAbort === controller) {
          this.activeTtsAbort = null;
        }
      }
      if (mySeq !== this.speechSeq) return;
      this.speakWithBrowser(fallbackText, rate, langCode, priority === 'urgent', onStart, onEnd);
      return;
    }

    if (mySeq !== this.speechSeq) return;
    this.speakWithBrowser(text, rate, langCode, priority === 'urgent', onStart, onEnd);
  }

  public isSpeaking(): boolean {
    if (this.activeHtmlAudio && !this.activeHtmlAudio.paused) return true;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      return window.speechSynthesis.speaking || window.speechSynthesis.pending;
    }
    return false;
  }

  private speakWithBrowser(
    text: string,
    rate: number,
    langCode: string,
    interrupt: boolean,
    onStart?: () => void,
    onEnd?: () => void
  ) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onEnd?.();
      return;
    }

    if (interrupt) {
      window.speechSynthesis.cancel();
    }

    const effectiveLang = langCode === 'hi-Latn' ? 'hi-IN' : langCode;
    const baseLang = effectiveLang.split('-')[0].toLowerCase();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = effectiveLang;
    utterance.rate = Math.min(1.85, Math.max(0.8, rate));
    utterance.pitch = 0.99;
    utterance.volume = 1.0;

    // Score voices to pick the warmest, most natural human/neural Jarvis voice available
    const voices = window.speechSynthesis.getVoices();
    const scoreVoice = (v: SpeechSynthesisVoice): number => {
      const vLang = v.lang.toLowerCase();
      const vName = v.name.toLowerCase();
      let score = 0;

      if (vLang === effectiveLang.toLowerCase()) score += 50;
      else if (vLang.startsWith(baseLang)) score += 35;
      else if (vLang.startsWith('en')) score += 5;
      else return -100;

      // Prefer natural/neural/enhanced human voices over robotic voices
      if (
        vName.includes('natural') ||
        vName.includes('neural') ||
        vName.includes('enhanced') ||
        vName.includes('premium')
      ) {
        score += 40;
      }
      if (
        vName.includes('google us english') ||
        vName.includes('google uk english') ||
        vName.includes('microsoft guy') ||
        vName.includes('microsoft ryan') ||
        vName.includes('microsoft aria') ||
        vName.includes('microsoft jenny') ||
        vName.includes('daniel') ||
        vName.includes('samantha') ||
        vName.includes('alex') ||
        vName.includes('karen') ||
        vName.includes('rishi') ||
        vName.includes('lekha')
      ) {
        score += 30;
      }
      if (vName.includes('google')) score += 15;
      if (v.localService) score += 8;
      if (vName.includes('espeak') || vName.includes('compact')) score -= 25;

      return score;
    };

    const ranked = [...voices]
      .map((v) => ({ v, score: scoreVoice(v) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    if (ranked[0]?.v) {
      utterance.voice = ranked[0].v;
    }

    utterance.onstart = () => onStart?.();
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();

    window.speechSynthesis.speak(utterance);
  }
}

export const audioEngine = new ClearWayAudioEngine();
