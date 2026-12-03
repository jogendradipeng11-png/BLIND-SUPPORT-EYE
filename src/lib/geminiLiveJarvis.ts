export type LiveJarvisStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'listening'
  | 'speaking'
  | 'error';

export interface LiveJarvisStartOptions {
  language: string;
  destination: string;
  liveStreetAddress?: string | null;
  gpsLatitude?: number | null;
  gpsLongitude?: number | null;
  headingDegrees?: number | null;
  getVideoFrameBase64?: () => string | null;
  onStatusChange?: (status: LiveJarvisStatus, detail?: string) => void;
  onUserTranscript?: (text: string) => void;
  onJarvisTranscript?: (text: string, turnComplete?: boolean) => void;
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
  private options: LiveJarvisStartOptions | null = null;

  public isActive(): boolean {
    return this.status === 'connecting' || this.status === 'connected' || this.status === 'listening' || this.status === 'speaking';
  }

  public isReadyConnected(): boolean {
    return this.isReady && this.ws?.readyState === WebSocket.OPEN;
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

  private schedulePcm24kAudio(base64Pcm: string) {
    if (!this.outputCtx) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume();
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
      }
    };

    src.start(scheduledAt);
  }

  public sendContextUpdate(text: string, shouldSpeak = true) {
    if (!this.isReadyConnected() || !text.trim()) return;
    try {
      this.ws?.send(
        JSON.stringify({
          type: 'text',
          text: text.trim(),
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
      await Promise.all([
        this.inputCtx.state === 'suspended' ? this.inputCtx.resume() : Promise.resolve(),
        this.outputCtx.state === 'suspended' ? this.outputCtx.resume() : Promise.resolve(),
      ]);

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
              destination: options.destination,
              liveStreetAddress: options.liveStreetAddress ?? null,
              gpsLatitude: options.gpsLatitude ?? null,
              gpsLongitude: options.gpsLongitude ?? null,
              headingDegrees: options.headingDegrees ?? null,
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
            };

            if (msg.type === 'ready') {
              this.isReady = true;
              this.setStatus('listening', 'Real-time human Jarvis connected');
              finish(true);
              return;
            }

            if (msg.type === 'audio' && msg.data) {
              this.schedulePcm24kAudio(msg.data);
              return;
            }

            if (msg.type === 'interrupted') {
              // Instant 0ms real-time barge-in interruption!
              this.stopPlaybackNow();
              this.jarvisTranscriptAcc = '';
              return;
            }

            if (msg.type === 'inputTranscript' && msg.text) {
              this.userTranscriptAcc = `${this.userTranscriptAcc}${msg.text}`.trim();
              this.options?.onUserTranscript?.(this.userTranscriptAcc);
              return;
            }

            if (msg.type === 'outputTranscript' && msg.text) {
              this.jarvisTranscriptAcc = `${this.jarvisTranscriptAcc}${msg.text}`.trim();
              this.options?.onJarvisTranscript?.(this.jarvisTranscriptAcc, false);
              return;
            }

            if (msg.type === 'turnComplete') {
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

      // Greet immediately so the user hears the real human Jarvis voice right away
      this.sendContextUpdate(
        'Say a very brief 1-sentence warm human Jarvis greeting confirming you can see the live camera and are ready to guide or answer anything right now.'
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
