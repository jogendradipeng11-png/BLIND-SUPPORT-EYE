import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onAnnounce?: (msg: string) => void;
}

export function PWAInstallButton({ onAnnounce }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Suppress button when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        onAnnounce?.('ClearWay app installed on your device for offline mobile and desktop access.');
      }
      return;
    }
    setShowGuide(true);
    onAnnounce?.(
      isIOS
        ? 'To install ClearWay on iPhone or iPad, tap Share in Safari and choose Add to Home Screen.'
        : 'To install ClearWay, open your browser menu and select Install ClearWay or Add to Home Screen.'
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        aria-label={isIOS ? 'Install ClearWay on iOS' : 'Install ClearWay App for Mobile and Desktop'}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-400/25 dark:text-amber-300 dark:hover:bg-amber-400/20 whitespace-nowrap transition-colors cursor-pointer"
      >
        {isIOS ? (
          <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span>{isInstallable ? 'Install App' : isIOS ? 'Install on iOS' : 'Install PWA'}</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 text-stone-950 shadow-2xl dark:border-white/15 dark:bg-[#11151B] dark:text-stone-50">
            <div className="flex items-start justify-between gap-3">
              <h2 id="pwa-install-guide-title" className="font-display text-lg font-bold">
                {isIOS ? 'Install ClearWay on iPhone / iPad' : 'Install ClearWay App'}
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close installation instructions"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-stone-700 dark:text-stone-300 list-decimal pl-5">
                <li>
                  Tap the <strong>Share</strong> button in your Safari toolbar.
                </li>
                <li>
                  Scroll down and select <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> to launch ClearWay full-screen with offline access.
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-stone-700 dark:text-stone-300 list-decimal pl-5">
                <li>
                  Open this app in Chrome, Edge, or Android browser (outside an embedded preview frame if needed).
                </li>
                <li>
                  Click the <strong>Install icon</strong> in the address bar, or open the browser menu and select <strong>Install ClearWay</strong> / <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Once installed, ClearWay runs standalone on both mobile and desktop with full Offline Mode and downloaded map regions.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 min-h-[48px] w-full rounded-xl bg-amber-400 text-sm font-bold text-stone-950 hover:bg-amber-300 cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
