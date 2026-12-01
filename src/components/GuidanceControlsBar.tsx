import {
  Compass,
  Focus,
  LifeBuoy,
  Mic,
  MicOff,
  ScanEye,
  Wifi,
  WifiOff,
} from 'lucide-react';

interface GuidanceControlsBarProps {
  isListening: boolean;
  voiceSupported: boolean;
  transcriptPreview: string;
  isScanning: boolean;
  isLensInspecting: boolean;
  offlineMode: boolean;
  isCalibrating: boolean;
  onToggleVoiceCommand: () => void;
  onScanNow: () => void;
  onLensInspect: () => void;
  onRecalibrate: () => void;
  onToggleOfflineMode: () => void;
  onAskForHelp: () => void;
}

export function GuidanceControlsBar({
  isListening,
  voiceSupported,
  transcriptPreview,
  isScanning,
  isLensInspecting,
  offlineMode,
  isCalibrating,
  onToggleVoiceCommand,
  onScanNow,
  onLensInspect,
  onRecalibrate,
  onToggleOfflineMode,
  onAskForHelp,
}: GuidanceControlsBarProps) {
  return (
    <section aria-label="Primary Voice, Lens, and Navigation Controls" className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {/* Voice Command Button */}
        <button
          type="button"
          onClick={onToggleVoiceCommand}
          aria-pressed={isListening}
          aria-label={
            isListening
              ? 'Stop listening for voice command'
              : 'Speak destination, read signs, or ask camera a question'
          }
          className={`flex min-h-[56px] items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer ${
            isListening
              ? 'bg-red-600 text-white hover:bg-red-500'
              : 'bg-amber-400 text-stone-950 hover:bg-amber-300'
          }`}
        >
          {isListening ? (
            <>
              <MicOff className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Stop Listening</span>
            </>
          ) : (
            <>
              <Mic className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{voiceSupported ? 'Say Command' : 'Voice Input'}</span>
            </>
          )}
        </button>

        {/* Scan Surroundings Now */}
        <button
          type="button"
          onClick={onScanNow}
          disabled={isScanning}
          aria-busy={isScanning}
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-bold text-stone-950 hover:bg-stone-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B] transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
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
          aria-label="Lens Inspect live camera view to read signs, labels, and identify landmarks"
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-bold text-stone-950 hover:bg-stone-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B] transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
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
          aria-label="Recalibrate navigation compass and spatial precision"
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-bold text-stone-950 hover:bg-stone-100 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B] transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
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
          className={`flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer ${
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

        {/* Ask for Help Safety Support */}
        <button
          type="button"
          onClick={onAskForHelp}
          aria-label="Ask for help: calm orientation guidance and caregiver location sharing"
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-red-500/50 bg-red-600/10 px-4 py-3 text-sm font-bold text-red-700 hover:bg-red-600/20 dark:border-red-400/50 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25 transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
        >
          <LifeBuoy className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Ask for Help</span>
        </button>
      </div>

      {/* Live Speech Transcript Feedback Strip */}
      {(isListening || transcriptPreview) && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-50 px-4 py-2.5 text-sm text-stone-900 dark:bg-amber-400/10 dark:text-amber-100"
        >
          <p className="truncate font-medium">
            {isListening
              ? transcriptPreview
                ? `Heard: "${transcriptPreview}"`
                : 'Listening... Say "Take me to pharmacy", "Lens read signs", "Route finished", "Recalibrate", or "Help".'
              : `Last voice command: "${transcriptPreview}"`}
          </p>
        </div>
      )}
    </section>
  );
}
