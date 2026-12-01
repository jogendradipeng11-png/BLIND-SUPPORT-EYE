import { Compass, Mic, MicOff, ScanEye, Wifi, WifiOff } from 'lucide-react';

interface GuidanceControlsBarProps {
  isListening: boolean;
  voiceSupported: boolean;
  transcriptPreview: string;
  isScanning: boolean;
  offlineMode: boolean;
  isCalibrating: boolean;
  onToggleVoiceCommand: () => void;
  onScanNow: () => void;
  onRecalibrate: () => void;
  onToggleOfflineMode: () => void;
}

export function GuidanceControlsBar({
  isListening,
  voiceSupported,
  transcriptPreview,
  isScanning,
  offlineMode,
  isCalibrating,
  onToggleVoiceCommand,
  onScanNow,
  onRecalibrate,
  onToggleOfflineMode,
}: GuidanceControlsBarProps) {
  return (
    <section aria-label="Primary Voice and Navigation Controls" className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Voice Command Button */}
        <button
          type="button"
          onClick={onToggleVoiceCommand}
          aria-pressed={isListening}
          aria-label={
            isListening
              ? 'Stop listening for voice command'
              : 'Speak destination or ask camera a question'
          }
          className={`flex min-h-[58px] items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-bold transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer ${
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
          className="flex min-h-[58px] items-center justify-center gap-2.5 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-bold text-stone-950 hover:bg-stone-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B] transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
        >
          <ScanEye className={`h-5 w-5 shrink-0 text-amber-500 dark:text-amber-400 ${isScanning ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isScanning ? 'Scanning...' : 'Scan Scene'}</span>
        </button>

        {/* Accessible 1-Tap Recalibrate (Complementing Double-Tap on Camera) */}
        <button
          type="button"
          onClick={onRecalibrate}
          aria-busy={isCalibrating}
          aria-label="Recalibrate navigation compass and spatial precision"
          className="flex min-h-[58px] items-center justify-center gap-2.5 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-bold text-stone-950 hover:bg-stone-100 dark:border-white/15 dark:bg-[#13171E] dark:text-stone-50 dark:hover:bg-[#1B212B] transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
        >
          <Compass className={`h-5 w-5 shrink-0 text-amber-500 dark:text-amber-400 ${isCalibrating ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isCalibrating ? 'Locking...' : 'Recalibrate'}</span>
        </button>

        {/* Offline Mode Switch */}
        <button
          type="button"
          role="switch"
          aria-checked={offlineMode}
          onClick={onToggleOfflineMode}
          className={`flex min-h-[58px] items-center justify-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-bold transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer ${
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
                : 'Listening... Say a destination like "Take me to the pharmacy", ask "What is ahead?", or say "Recalibrate".'
              : `Last voice command: "${transcriptPreview}"`}
          </p>
        </div>
      )}
    </section>
  );
}
