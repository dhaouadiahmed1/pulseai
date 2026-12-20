import { Download, Share, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Install PulseAI app"
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#2DD4BF]/35 bg-[#2DD4BF]/12 px-3 text-xs font-semibold text-[#2DD4BF] whitespace-nowrap shrink-0 transition-colors hover:bg-[#2DD4BF]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Install PulseAI on iPhone or iPad"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#1E2836] bg-[#121821] px-2.5 text-xs font-medium text-[#CBD5E1] whitespace-nowrap shrink-0 transition-colors hover:border-[#2DD4BF]/40 hover:text-[#EDF2F7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-[#2DD4BF]" aria-hidden="true" />
          <span className="hidden sm:inline">Add app</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-[#1E2836] bg-[#121821] p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <h2 id="ios-install-title" className="text-base font-semibold text-[#EDF2F7]">
                  Add PulseAI to Home Screen
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="-m-1 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] transition-colors hover:bg-[#1E2836] hover:text-[#EDF2F7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-[#CBD5E1]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#2DD4BF] mt-0.5">1.</span>
                  <span>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#EDF2F7]">
                      <Share className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                      Share
                    </span>{' '}
                    button in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#2DD4BF] mt-0.5">2.</span>
                  <span>
                    Scroll down and select{' '}
                    <span className="font-semibold text-[#EDF2F7]">Add to Home Screen</span>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#2DD4BF] mt-0.5">3.</span>
                  <span>
                    Tap <span className="font-semibold text-[#EDF2F7]">Add</span> to launch PulseAI
                    full-screen.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[44px] w-full rounded-xl bg-[#2DD4BF] px-4 text-sm font-semibold text-[#0B0F14] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#121821]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
