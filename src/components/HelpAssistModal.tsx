import { useState } from 'react';
import { Check, Copy, LifeBuoy, PhoneCall, Volume2, X } from 'lucide-react';
import type { CalibrationState, HelpAssistResult } from '../types/navigation';

interface HelpAssistModalProps {
  isOpen: boolean;
  isLoading: boolean;
  helpResult: HelpAssistResult | null;
  calibration: CalibrationState;
  destination: string;
  trustedHelperPhone: string;
  onClose: () => void;
  onRefreshHelp: () => void;
  onSpeakText: (text: string, urgent?: boolean) => void;
}

export function HelpAssistModal({
  isOpen,
  isLoading,
  helpResult,
  calibration,
  destination,
  trustedHelperPhone,
  onClose,
  onRefreshHelp,
  onSpeakText,
}: HelpAssistModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const coordLine =
    calibration.gpsLatitude !== null && calibration.gpsLongitude !== null
      ? `GPS: ${calibration.gpsLatitude.toFixed(5)}, ${calibration.gpsLongitude.toFixed(5)} (https://maps.google.com/?q=${calibration.gpsLatitude.toFixed(5)},${calibration.gpsLongitude.toFixed(5)})`
      : `Compass Heading: ${calibration.compassHeading ?? calibration.referenceBearing}°`;

  const shareSummary = [
    'ClearWay Navigation Help Request:',
    helpResult?.locationDescriptionForCaregiver || 'I need orientation assistance at my current spot.',
    destination ? `Intended destination: ${destination}.` : '',
    coordLine,
  ]
    .filter(Boolean)
    .join(' ');

  const handleCopyLocation = async () => {
    try {
      await navigator.clipboard.writeText(shareSummary);
      setCopied(true);
      onSpeakText('Location and visual landmark summary copied to clipboard.', true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      onSpeakText('Unable to copy automatically. You can read your location aloud using the Speak button.', true);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-assist-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl border border-amber-400/50 bg-white p-6 text-stone-950 shadow-2xl dark:bg-[#11151B] dark:text-stone-50">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <LifeBuoy className="h-6 w-6 text-amber-500 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <div>
              <h2 id="help-assist-title" className="font-display text-lg font-extrabold">
                Orientation &amp; Safety Help
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Calm voice orientation from your live camera and GPS location.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help assistant"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {isLoading ? (
            <div role="status" aria-live="assertive" className="py-6 text-center space-y-2">
              <p className="font-display text-base font-bold text-amber-600 dark:text-amber-400">
                Checking your surroundings and nearest safe landmarks...
              </p>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                Please pause where you are while ClearWay inspects the live camera view.
              </p>
            </div>
          ) : helpResult ? (
            <>
              <div className="rounded-xl border border-amber-400/40 bg-amber-50 p-4 dark:bg-amber-400/10">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-300">
                  Immediate Safe Action
                </p>
                <p className="mt-1 font-display text-base font-bold text-stone-950 dark:text-white">
                  {helpResult.immediateSafetyAction}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-stone-800 dark:text-stone-200">
                  {helpResult.reassuranceSpoken}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-stone-600 dark:text-stone-400">
                  Visual Location Summary for Caregiver or Bystander
                </p>
                <p className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-stone-800 dark:border-white/10 dark:bg-[#090B0E] dark:text-stone-200">
                  {shareSummary}
                </p>
              </div>
            </>
          ) : (
            <p className="text-sm text-stone-700 dark:text-stone-300">
              Tap Re-Check Surroundings to analyze your live camera and speak calm step-by-step orientation.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() =>
                onSpeakText(
                  helpResult
                    ? `${helpResult.immediateSafetyAction}. ${helpResult.reassuranceSpoken}`
                    : shareSummary,
                  true
                )
              }
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-bold text-stone-950 hover:bg-amber-300 cursor-pointer"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>Speak Guidance Aloud</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyLocation()}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 text-sm font-bold text-stone-950 hover:bg-stone-100 dark:border-white/15 dark:text-stone-50 dark:hover:bg-white/10 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                  <span>Location Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Copy Location Info</span>
                </>
              )}
            </button>

            {trustedHelperPhone.trim() ? (
              <a
                href={`tel:${trustedHelperPhone.replace(/[^+\d]/g, '')}`}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-500"
              >
                <PhoneCall className="h-4 w-4" aria-hidden="true" />
                <span>Call Helper ({trustedHelperPhone})</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={onRefreshHelp}
                disabled={isLoading}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 text-sm font-bold text-stone-950 hover:bg-stone-100 dark:border-white/15 dark:text-stone-50 dark:hover:bg-white/10 cursor-pointer"
              >
                <span>Re-Check Camera Now</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-stone-300 px-4 text-sm font-bold text-stone-700 hover:bg-stone-100 dark:border-white/15 dark:text-stone-300 dark:hover:bg-white/10 cursor-pointer"
            >
              Return to Navigation
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
