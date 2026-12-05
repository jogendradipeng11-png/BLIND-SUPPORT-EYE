import { audioEngine } from './audioEngine';

export type LiveJarvisStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'listening'
  | 'speaking'
  | 'error';

export interface LiveJarvisToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LiveJarvisStartOptions {
  language: string;
  voiceName?: string;
  customGreeting?: string;
  destination: string;
  liveStreetAddress?: string | null;
  gpsLatitude?: number | null;
  gpsLongitude?: number | null;
  headingDegrees?: number | null;
  savedPlaces?: string[];
  activeRouteSummary?: string | null;
  latestSceneSummary?: string | null;
  getVideoFrameBase64?: () => string | null;
  onStatusChange?: (status: LiveJarvisStatus, detail?: string) => void;
  onUserTranscript?: (text: string) => void;
  onJarvisTranscript?: (text: string, turnComplete?: boolean) => void;
  onToolCall?: (calls: LiveJarvisToolCall[]) => void;
  onUserInterrupted?: () => void;
  onFatalError?: (message: string) => void;
}

/**
 * Downsample Float32 audio samples from native browser sample rate (e.g. 48kHz/44.1kHz)
 * to exact 16kHz Int16 little-endian PCM base64 required by Gemini Live API.
 */
function float32ToPcm16kBase64(input: Float32Array, sourceSampleRate: number): string {
  const targetRate = 16000;
  let samples: Float32Array;

  if (sourceSampleRate === targetRate) {
    samples = input;
  } else {
    const ratio = sourceSampleRate / targetRate;
    const newLength = Math.max(1, Math.round(input.length / ratio));
    samples = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = input[idx] ?? 0;
      const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
      samples[i] = s0 + (s1 - s0) * frac;
    }
  }

  const pcm16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Decode 24kHz 16-bit little-endian raw PCM base64 from Gemini Live into Float32 samples.
 */
function base64Pcm24kToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const out = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

/**
 * Real-Time Native Human Jarvis Voice + 1-FPS Live Camera Client
 * Streams 16kHz mic PCM + live camera JPEG directly to Gemini Live (`gemini-3.8-live`)
 * via `/api/live/jarvis` and plays gapless 24kHz native human audio with 0ms barge-in interruption.
 */
export class GeminiLiveJarvisClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private muteGain: GainNode | null = null;
  private videoTimer: number | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private isReady = false;
  private status: LiveJarvisStatus = 'idle';
  private userTranscriptAcc = '';
  private jarvisTranscriptAcc = '';
  private speechStreakFrames = 0;
  private suppressStaleTurnAudio = false;
  private suppressReleaseTimer: number | null = null;
  private pendingContextMessage: { text: string; shouldSpeak: boolean } | null = null;
  private queuedAfterSpeech: { text: string; shouldSpeak: boolean } | null = null;
  private droppedAudioWhileSuspended = false;
  private options: LiveJarvisStartOptions | null = null;

  public isActive(): boolean {
    return this.status === 'connecting' || this.status === 'connected' || this.status === 'listening' || this.status === 'speaking';
  }

  public isSpeaking(): boolean {
    return this.status === 'speaking' || this.activeSources.size > 0;
  }

  public isReadyConnected(): boolean {
    return this.isReady && this.ws?.readyState === WebSocket.OPEN;
  }

  public ensureAudioUnlocked() {
    if (this.inputCtx && this.inputCtx.state === 'suspended') {
      void this.inputCtx.resume().catch(() => {});
    }
    if (this.outputCtx && this.outputCtx.state === 'suspended') {
      void this.outputCtx
        .resume()
        .then(() => {
          if (this.droppedAudioWhileSuspended && this.isReadyConnected()) {
            this.droppedAudioWhileSuspended = false;
            this.sendContextUpdate(
              'Speak warmly in the active language and say: "Welcome sir, I am ready."',
              true,
              { interruptIfSpeaking: true }
            );
          }
        })
        .catch(() => {});
    }
  }

  private setStatus(next: LiveJarvisStatus, detail?: string) {
    this.status = next;
    this.options?.onStatusChange?.(next, detail);
  }

  public stopPlaybackNow() {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    } else {
      this.nextStartTime = 0;
    }
    if (this.isReady) {
      this.setStatus('listening');
    }
  }

  private clearSuppressTimer() {
    if (this.suppressReleaseTimer !== null) {
      window.clearTimeout(this.suppressReleaseTimer);
      this.suppressReleaseTimer = null;
    }
  }

  /**
   * Immediately cuts Jarvis audio at 0ms when the user begins speaking over Jarvis,
   * and discards any trailing in-flight audio packets from the interrupted old turn
   * until Gemini begins its fresh reply to the user's new input.
   */
  private triggerLocalBargeIn() {
    this.stopPlaybackNow();
    this.jarvisTranscriptAcc = '';
    this.suppressStaleTurnAudio = true;
    this.clearSuppressTimer();
    // Safety release in case server doesn't emit an explicit interrupted frame for very brief sounds
    this.suppressReleaseTimer = window.setTimeout(() => {
      this.suppressStaleTurnAudio = false;
      this.suppressReleaseTimer = null;
    }, 1500);
    this.options?.onUserInterrupted?.();
  }

  private schedulePcm24kAudio(base64Pcm: string) {
    if (this.suppressStaleTurnAudio) return;
    if (!this.outputCtx) return;
    if (this.outputCtx.state === 'suspended') {
      this.droppedAudioWhileSuspended = true;
      void this.outputCtx.resume().catch(() => {});
      return;
    }

    const float32 = base64Pcm24kToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const buffer = this.outputCtx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);

    const src = this.outputCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    if (this.nextStartTime < now + 0.015) {
      this.nextStartTime = now + 0.02;
    }
    const scheduledAt = this.nextStartTime;
    this.nextStartTime += buffer.duration;

    this.activeSources.add(src);
    if (this.status !== 'speaking') {
      this.setStatus('speaking');
    }

    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0 && this.isReady) {
        this.setStatus('listening');
        if (this.queuedAfterSpeech) {
          const nextMsg = this.queuedAfterSpeech;
          this.queuedAfterSpeech = null;
          this.sendContextUpdate(nextMsg.text, nextMsg.shouldSpeak);
        }
      }
    };

    src.start(scheduledAt);
  }

  public sendContextUpdate(
    text: string,
    shouldSpeak = true,
    opts?: { interruptIfSpeaking?: boolean }
  ) {
    const clean = text.trim();
    if (!clean) return;
    if (!this.isReadyConnected()) {
      if (this.status === 'connecting') {
        this.pendingContextMessage = { text: clean, shouldSpeak };
      }
      return;
    }
    // Never cut off Jarvis mid-sentence unless explicitly requested; queue latest alert right after Jarvis finishes!
    if (shouldSpeak && this.isSpeaking() && !opts?.interruptIfSpeaking) {
      this.queuedAfterSpeech = { text: clean, shouldSpeak: true };
      return;
    }
    try {
      this.ws?.send(
        JSON.stringify({
          type: 'text',
          text: clean,
          turnComplete: shouldSpeak,
        })
      );
    } catch {
      // Ignore send races
    }
  }

  public async start(options: LiveJarvisStartOptions): Promise<boolean> {
    this.stop();
    this.options = options;
    this.isReady = false;
    this.userTranscriptAcc = '';
    this.jarvisTranscriptAcc = '';
    this.speechStreakFrames = 0;
    this.suppressStaleTurnAudio = false;
    this.clearSuppressTimer();
    this.setStatus('connecting', 'Connecting to real-time Jarvis voice...');

    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.setStatus('error', 'Microphone API unavailable in this browser.');
      options.onFatalError?.('Microphone API unavailable in this browser.');
      return false;
    }

    try {
      // 1. Open mic stream with hardware acoustic echo cancellation so Jarvis never hears itself
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });

      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxCtor) {
        throw new Error('Web Audio API is unavailable.');
      }

      this.inputCtx = new AudioCtxCtor({ sampleRate: 16000 });
      this.outputCtx = new AudioCtxCtor({ sampleRate: 24000 });
      this.droppedAudioWhileSuspended = false;

      // Never hang if browser suspends AudioContext before the first tap on auto-start!
      const tryResumeQuick = (ctx: AudioContext) =>
        ctx.state === 'suspended'
          ? Promise.race([
              ctx.resume().catch(() => {}),
              new Promise<void>((r) => window.setTimeout(r, 250)),
            ])
          : Promise.resolve();
      await Promise.all([tryResumeQuick(this.inputCtx), tryResumeQuick(this.outputCtx)]);

      // 2. Connect WebSocket to server-side Gemini Live bridge
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/api/live/jarvis`;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      const connectedOk = await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeoutId);
          resolve(ok);
        };

        const timeoutId = window.setTimeout(() => {
          finish(false);
        }, 7000);

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'init',
              language: options.language,
              voiceName: options.voiceName ?? 'Charon',
              destination: options.destination,
              liveStreetAddress: options.liveStreetAddress ?? null,
              gpsLatitude: options.gpsLatitude ?? null,
              gpsLongitude: options.gpsLongitude ?? null,
              headingDegrees: options.headingDegrees ?? null,
              savedPlaces: options.savedPlaces ?? [],
              activeRouteSummary: options.activeRouteSummary ?? null,
              latestSceneSummary: options.latestSceneSummary ?? null,
            })
          );
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as {
              type?: string;
              data?: string;
              text?: string;
              message?: string;
              calls?: LiveJarvisToolCall[];
            };

            if (msg.type === 'ready') {
              this.isReady = true;
              this.setStatus('listening', 'Real-time human Jarvis connected');
              finish(true);
              return;
            }

            if (msg.type === 'toolCall' && Array.isArray(msg.calls) && msg.calls.length > 0) {
              this.options?.onToolCall?.(msg.calls);
              return;
            }

            if (msg.type === 'audio' && msg.data) {
              this.schedulePcm24kAudio(msg.data);
              return;
            }

            if (msg.type === 'interrupted') {
              // Server confirmed barge-in! Stop playback immediately & accept the upcoming fresh reply.
              this.suppressStaleTurnAudio = false;
              this.clearSuppressTimer();
              this.stopPlaybackNow();
              this.jarvisTranscriptAcc = '';
              this.options?.onUserInterrupted?.();
              return;
            }

            if (msg.type === 'inputTranscript' && msg.text) {
              // User is actively speaking! Immediately silence any ongoing Jarvis audio & listen carefully.
              if (this.status === 'speaking' || this.activeSources.size > 0) {
                this.triggerLocalBargeIn();
              }
              this.userTranscriptAcc = `${this.userTranscriptAcc}${msg.text}`.trim();
              this.options?.onUserTranscript?.(this.userTranscriptAcc);
              return;
            }

            if (msg.type === 'outputTranscript' && msg.text) {
              // New model response has started after user finished speaking -> ensure audio plays cleanly
              if (this.suppressStaleTurnAudio && this.userTranscriptAcc.length > 0) {
                this.suppressStaleTurnAudio = false;
                this.clearSuppressTimer();
              }
              this.jarvisTranscriptAcc = `${this.jarvisTranscriptAcc}${msg.text}`.trim();
              this.options?.onJarvisTranscript?.(this.jarvisTranscriptAcc, false);
              return;
            }

            if (msg.type === 'turnComplete') {
              this.suppressStaleTurnAudio = false;
              this.clearSuppressTimer();
              if (this.jarvisTranscriptAcc) {
                this.options?.onJarvisTranscript?.(this.jarvisTranscriptAcc, true);
              }
              this.userTranscriptAcc = '';
              this.jarvisTranscriptAcc = '';
              if (this.activeSources.size === 0 && this.isReady) {
                this.setStatus('listening');
              }
              return;
            }

            if (msg.type === 'error') {
              const errMsg = msg.message || 'Live Jarvis connection error.';
              this.setStatus('error', errMsg);
              finish(false);
              this.options?.onFatalError?.(errMsg);
              return;
            }

            if (msg.type === 'closed') {
              finish(false);
              this.stop();
            }
          } catch {
            // Ignore malformed messages
          }
        };

        ws.onerror = () => {
          finish(false);
        };

        ws.onclose = () => {
          const wasReady = this.isReady;
          finish(false);
          if (wasReady) {
            this.stop();
          }
        };
      });

      if (!connectedOk || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.stop();
        return false;
      }

      // 3. Stream 16kHz PCM microphone audio continuously to Gemini Live
      this.sourceNode = this.inputCtx.createMediaStreamSource(this.micStream);
      this.scriptProcessor = this.inputCtx.createScriptProcessor(2048, 1, 1);
      // Route through a 0-gain node so mic never plays back through speakers
      this.muteGain = this.inputCtx.createGain();
      this.muteGain.gain.value = 0;

      const nativeRate = this.inputCtx.sampleRate;
      this.scriptProcessor.onaudioprocess = (ev) => {
        if (!this.isReadyConnected()) return;
        const inputData = ev.inputBuffer.getChannelData(0);

        // Instant 0ms local barge-in detector over hardware echo-cancelled mic:
        // If user starts speaking while Jarvis is talking, cut Jarvis playback immediately & listen carefully!
        // IMPORTANT: Ignore mic energy while the separated proximity buzzer is sounding so the buzzer NEVER disturbs Jarvis voice!
        if (audioEngine.isBuzzerActive()) {
          this.speechStreakFrames = 0;
        } else if (this.status === 'speaking' || this.activeSources.size > 0) {
          let sumSq = 0;
          for (let i = 0; i < inputData.length; i++) {
            sumSq += inputData[i] * inputData[i];
          }
          const rms = Math.sqrt(sumSq / Math.max(1, inputData.length));
          if (rms > 0.048) {
            this.speechStreakFrames += 1;
            if (this.speechStreakFrames >= 2) {
              this.speechStreakFrames = 0;
              this.triggerLocalBargeIn();
            }
          } else {
            this.speechStreakFrames = Math.max(0, this.speechStreakFrames - 1);
          }
        } else {
          this.speechStreakFrames = 0;
        }

        const base64Pcm = float32ToPcm16kBase64(inputData, nativeRate);
        try {
          this.ws?.send(JSON.stringify({ type: 'audio', data: base64Pcm }));
        } catch {
          // Ignore closing socket
        }
      };

      this.sourceNode.connect(this.scriptProcessor);
      this.scriptProcessor.connect(this.muteGain);
      this.muteGain.connect(this.inputCtx.destination);

      // 4. Stream live camera JPEG frame immediately + every 1000ms (1 FPS) so Jarvis sees everything in real time
      const sendCurrentVideoFrame = () => {
        if (!this.isReadyConnected() || !this.options?.getVideoFrameBase64) return;
        const raw = this.options.getVideoFrameBase64();
        if (!raw) return;
        const stripped = raw.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
        if (!stripped) return;
        try {
          this.ws?.send(JSON.stringify({ type: 'video', data: stripped }));
        } catch {
          // Ignore socket errors
        }
      };

      sendCurrentVideoFrame();
      this.videoTimer = window.setInterval(sendCurrentVideoFrame, 1000);

      // ALWAYS greet the user first with "Welcome sir, I am ready." (never overwritten by early camera scans!)
      if (this.pendingContextMessage) {
        this.queuedAfterSpeech = this.pendingContextMessage;
        this.pendingContextMessage = null;
      }
      this.sendContextUpdate(
        options.customGreeting ||
          'Say warmly and clearly in the current language: "Welcome sir, I am ready."',
        true,
        { interruptIfSpeaking: true }
      );

      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start real-time Jarvis voice.';
      this.stop();
      this.setStatus('error', msg);
      options.onFatalError?.(msg);
      return false;
    }
  }

  public stop() {
    this.isReady = false;
    this.suppressStaleTurnAudio = false;
    this.droppedAudioWhileSuspended = false;
    this.pendingContextMessage = null;
    this.queuedAfterSpeech = null;
    this.speechStreakFrames = 0;
    this.clearSuppressTimer();
    if (this.videoTimer !== null) {
      window.clearInterval(this.videoTimer);
      this.videoTimer = null;
    }
    this.stopPlaybackNow();

    if (this.scriptProcessor) {
      this.scriptProcessor.onaudioprocess = null;
      try {
        this.scriptProcessor.disconnect();
      } catch {
        // Ignore
      }
      this.scriptProcessor = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }
    if (this.muteGain) {
      try {
        this.muteGain.disconnect();
      } catch {
        // Ignore
      }
      this.muteGain = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        try {
          this.ws.close();
        } catch {
          // Ignore
        }
      }
      this.ws = null;
    }

    if (this.status !== 'idle') {
      this.status = 'idle';
      this.options?.onStatusChange?.('idle');
    }
  }
}

export const geminiLiveJarvis = new GeminiLiveJarvisClient();
