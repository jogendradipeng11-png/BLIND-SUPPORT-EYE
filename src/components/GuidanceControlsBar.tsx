import {
  AudioLines,
  Compass,
  Focus,
  HelpCircle,
  LifeBuoy,
  Map,
  Mic,
  MicOff,
  ScanEye,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';

import type { LiveJarvisStatus } from '../lib/geminiLiveJarvis';

interface GuidanceControlsBarProps {
  isListening: boolean;
  handsFreeVoice: boolean;
  liveJarvisStatus?: LiveJarvisStatus;
  liveJarvisReply?: string;
  blindSafeTapMode: boolean;
  isVoiceOrchestrating: boolean;
  isAssistantSpeaking: boolean;
  lastAiActionLabel: string | null;
  voiceSupported: boolean;
  transcriptPreview: string;
  isScanning: boolean;
  isLensInspecting: boolean;
  offlineMode: boolean;
  isCalibrating: boolean;
  onToggleHandsFreeVoice: () => void;
  onToggleBlindSafeTap: () => void;
  onToggleVoiceCommand: () => void;
  onExplainAllButtons: () => void;
  onOpenCloseUpMap: () => void;
  onScanNow: () => void;
  onLensInspect: () => void;
  onRecalibrate: () => void;
  onToggleOfflineMode: () => void;
  onAskForHelp: () => void;
}

export function GuidanceControlsBar({
  isListening,
  handsFreeVoice,
  liveJarvisStatus = 'idle',
  liveJarvisReply = '',
  blindSafeTapMode,
  isVoiceOrchestrating,
  isAssistantSpeaking,
  lastAiActionLabel,
  voiceSupported,
  transcriptPreview,
  isScanning,
  isLensInspecting,
  offlineMode,
  isCalibrating,
  onToggleHandsFreeVoice,
  onToggleBlindSafeTap,
  onToggleVoiceCommand,
  onExplainAllButtons,
  onOpenCloseUpMap,
  onScanNow,
  onLensInspect,
  onRecalibrate,
  onToggleOfflineMode,
  onAskForHelp,
}: GuidanceControlsBarProps) {
  return (
    <section aria-label="Primary Voice, AI Assistant, Lens, and Navigation Controls" className="space-y-3">
      {/* Top Hero Voice Bar: Hands-Free Gemini-Style Voice + 1-Tap Say Command */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          data-instant-action="true"
          onClick={onToggleHandsFreeVoice}
          aria-pressed={handsFreeVoice}
          aria-label={
            handsFreeVoice
              ? 'Turn off Hands-Free AI Voice Assistant. Currently listening continuously like Gemini Voice.'
              : 'Turn on Hands-Free AI Voice Assistant. Speak naturally anytime to control every button, check the camera, and hear instructions automatically.'
          }
          className={`flex min-h-[60px] items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-extrabold transition-all active:scale-[0.98] cursor-pointer ${
            handsFreeVoice
              ? 'bg-emerald-500 text-stone-950 shadow-[0_0_24px_rgba(16,185,129,0.35)] hover:bg-emerald-400'
              : 'bg-amber-400 text-stone-950 hover:bg-amber-300'
          }`}
        >
          <AudioLines
            className={`h-5 w-5 shrink-0 ${handsFreeVoice && isListening ? 'animate-pulse' : ''}`}
            aria-hidden="true"
          />
          <span className="truncate">
            {liveJarvisStatus === 'connecting'
              ? 'Connecting Real-Time Jarvis...'
              : liveJarvisStatus === 'speaking'
                ? 'Live Jarvis Speaking (Interrupt Anytime)'
                : liveJarvisStatus === 'listening' || liveJarvisStatus === 'connected'
                  ? 'Live Human Jarvis: ON (Watching Camera)'
                  : handsFreeVoice
                    ? isAssistantSpeaking
                      ? 'Jarvis Speaking...'
                      : isVoiceOrchestrating
                        ? 'Jarvis Checking...'
                        : 'Hands-Free Jarvis: ON'
                    : 'Start Live Human Jarvis Voice'}
          </span>
        </button>

        <button
          type="button"
          data-instant-action="true"
          onClick={onToggleVoiceCommand}
          aria-pressed={isListening}
          aria-label={
            isListening
              ? 'Stop listening right now'
              : 'Tap to speak one voice command, ask about the camera, or press any button by voice'
          }
          className={`flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer ${
            isListening
              ? 'border-red-500 bg-red-600 text-white hover:bg-red-500'
              : 'border-stone-300 bg-white text-stone-950 hover:bg-stone-100 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B]'
          }`}
        >
          {isListening ? (
            <>
              <MicOff className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Stop Listening</span>
            </>
          ) : (
            <>
              <Mic className="h-5 w-5 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
              <span>{voiceSupported ? 'Tap & Speak Now' : 'Voice Input'}</span>
            </>
          )}
        </button>
      </div>

      {/* Blind-Friendly vs Sighted Quick Accessibility Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          role="switch"
          data-instant-action="true"
          aria-checked={blindSafeTapMode}
          onClick={onToggleBlindSafeTap}
          aria-label={
            blindSafeTapMode
              ? 'Blind Safe-Tap Mode is ON: first tap on any button speaks what it does and suggests how to use it; second tap activates it. Tap to switch to Standard 1-Tap for sighted users.'
              : 'Standard 1-Tap Mode for visible users is active. Tap to turn on Blind Safe-Tap Mode where first tap reads any button aloud before running.'
          }
          className={`flex min-h-[46px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
            blindSafeTapMode
              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-950 dark:text-emerald-200'
              : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-200 dark:hover:bg-[#1B212B]'
          }`}
        >
          <span className="inline-flex items-center gap-2 truncate">
            <ShieldCheck
              className={`h-4 w-4 shrink-0 ${
                blindSafeTapMode ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500 dark:text-amber-400'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">
              {blindSafeTapMode
                ? 'Blind Safe-Tap: ON (Tap 1x Hear, 2x Run)'
                : 'Visible 1-Tap Mode (Tap for Blind Safe-Tap)'}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenCloseUpMap}
          aria-label="Open Close-Up Street Map to zoom into streets, view live GPS location, and save walking routes on the map"
          className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-amber-400/55 bg-amber-400/10 px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-400/20 dark:text-amber-300 transition-colors cursor-pointer"
        >
          <Map className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>10ft Satellite Map &amp; Save Route</span>
        </button>
      </div>

      {/* Live Speech Transcript & Real-Time Human Jarvis Caption Strip */}
      {(isListening ||
        handsFreeVoice ||
        liveJarvisStatus !== 'idle' ||
        isVoiceOrchestrating ||
        transcriptPreview ||
        liveJarvisReply ||
        lastAiActionLabel) && (
        <div
          role="status"
          aria-live="polite"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs sm:text-sm ${
            handsFreeVoice || liveJarvisStatus !== 'idle'
              ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100'
              : 'border-amber-400/45 bg-amber-50 text-stone-900 dark:bg-amber-400/10 dark:text-amber-100'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Sparkles
              className={`h-4 w-4 shrink-0 ${
                handsFreeVoice || liveJarvisStatus !== 'idle'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-500 dark:text-amber-400'
              } ${isVoiceOrchestrating || liveJarvisStatus === 'connecting' ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <p className="truncate font-medium">
              {liveJarvisReply
                ? `Jarvis: "${liveJarvisReply}"`
                : isVoiceOrchestrating
                  ? `Jarvis checking: "${transcriptPreview}"...`
                  : isListening
                    ? transcriptPreview
                      ? `Hearing: "${transcriptPreview}"`
                      : 'Live Human Jarvis listening & watching camera — ask anything or interrupt anytime.'
                    : transcriptPreview
                      ? `You said: "${transcriptPreview}"`
                      : 'Real-Time Human Jarvis ready — speak anytime to ask anything or guide your walk.'}
            </p>
          </div>
          {lastAiActionLabel && (
            <span className="shrink-0 font-mono text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              {lastAiActionLabel}
            </span>
          )}
        </div>
      )}

      {/* Tactile Quick Action Buttons (Every button can also be triggered by speaking!) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {/* Scan Surroundings Now */}
        <button
          type="button"
          onClick={onScanNow}
          disabled={isScanning}
          aria-busy={isScanning}
          aria-label="Scan Path: check obstacles left, ahead, and right and speak safe direction"
          className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white px-3.5 py-3 text-sm font-bold text-stone-950 hover:bg-stone-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B] transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
        >
          <ScanEye
            className={`h-5 w-5 shrink-0 text-amber-500 dark:text-amber-400 ${isScanning ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{isScanning ? 'Scanning...' : 'Scan Path'}</span>
        </button>

        {/* Google Lens-Style Live Visual & Text Reader */}
        <button
          type="button"
          onClick={onLensInspect}
          disabled={isLensInspecting}
          aria-busy={isLensInspecting}
          aria-label="Lens Inspect: read signs, labels, text, and landmarks in front of camera"
          className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white px-3.5 py-3 text-sm font-bold text-stone-950 hover:bg-stone-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B] transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
        >
          <Focus
            className={`h-5 w-5 shrink-0 text-amber-500 dark:text-amber-400 ${isLensInspecting ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{isLensInspecting ? 'Reading...' : 'Lens Inspect'}</span>
        </button>

        {/* Accessible 1-Tap Recalibrate */}
        <button
          type="button"
          onClick={onRecalibrate}
          aria-busy={isCalibrating}
          aria-label="Recalibrate: lock compass direction and spatial precision"
          className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white px-3.5 py-3 text-sm font-bold text-stone-950 hover:bg-stone-100 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B] transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
        >
          <Compass
            className={`h-5 w-5 shrink-0 text-amber-500 dark:text-amber-400 ${isCalibrating ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{isCalibrating ? 'Locking...' : 'Recalibrate'}</span>
        </button>

        {/* Offline Mode Switch */}
        <button
          type="button"
          role="switch"
          aria-checked={offlineMode}
          onClick={onToggleOfflineMode}
          aria-label={
            offlineMode
              ? 'Offline Mode is on. Tap to switch back to Online AI Mode.'
              : 'Online Mode is active. Tap to switch to Offline Local Model Mode.'
          }
          className={`flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border px-3.5 py-3 text-sm font-bold transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer ${
            offlineMode
              ? 'border-amber-400 bg-amber-400/15 text-amber-900 dark:text-amber-300'
              : 'border-stone-300 bg-white text-stone-950 hover:bg-stone-100 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B]'
          }`}
        >
          {offlineMode ? (
            <>
              <WifiOff className="h-5 w-5 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
              <span>Offline On</span>
            </>
          ) : (
            <>
              <Wifi className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>Online Mode</span>
            </>
          )}
        </button>

        {/* Speak All Button Instructions */}
        <button
          type="button"
          data-instant-action="true"
          onClick={onExplainAllButtons}
          aria-label="Explain All Buttons: hear a fast voice guide for every button and voice command"
          className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white px-3.5 py-3 text-sm font-bold text-stone-950 hover:bg-stone-100 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B] transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
        >
          <HelpCircle className="h-5 w-5 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
          <span>Guide Buttons</span>
        </button>

        {/* Ask for Help Safety Support */}
        <button
          type="button"
          data-instant-action="true"
          onClick={onAskForHelp}
          aria-label="Ask for Help: calm orientation guidance and caregiver location sharing"
          className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-red-500/50 bg-red-600/10 px-3.5 py-3 text-sm font-bold text-red-700 hover:bg-red-600/20 dark:border-red-400/50 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25 transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
        >
          <LifeBuoy className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Ask for Help</span>
        </button>
      </div>
    </section>
  );
}
