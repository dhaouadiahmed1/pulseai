import { useEffect, useRef, useState } from 'react';

/**
 * Animated startup splash: the pulse logo draws itself, the name fades
 * in, then a wipe reveals the app. Tap to skip.
 *
 * Jarvis final retest (29 Dec 2026): the splash still covered the page
 * seconds after the feed was present. It now leaves as soon as the
 * first feed data renders (`ready`), or after 800ms at the latest —
 * whichever comes first — with only a brief fade, no minimum display.
 */
export function SplashScreen({ ready = false }: { ready?: boolean }) {
  const [phase, setPhase] = useState<'show' | 'leaving' | 'gone'>('show');
  const leavingRef = useRef(false);
  const mountedAtRef = useRef(Date.now());

  useEffect(() => {
    if (phase !== 'show') return;
    const leave = () => {
      if (leavingRef.current) return;
      leavingRef.current = true;
      setPhase('leaving');
      window.setTimeout(() => setPhase('gone'), 260);
    };
    // First feed on screen: go now (tiny delay so the fade reads as a
    // transition, not a flash). Otherwise hard cap at 800ms.
    const elapsed = Date.now() - mountedAtRef.current;
    const timer = window.setTimeout(
      leave,
      ready ? Math.min(120, Math.max(0, 800 - elapsed)) : Math.max(0, 800 - elapsed)
    );
    return () => window.clearTimeout(timer);
  }, [ready, phase]);

  if (phase === 'gone') return null;

  return (
    <div
      role="presentation"
      aria-hidden="true"
      onClick={() => setPhase('gone')}
      className={`splash-screen ${phase === 'leaving' ? 'splash-leaving' : ''}`}
    >
      <div className="splash-content">
        <svg
          className="splash-logo"
          viewBox="0 0 120 60"
          fill="none"
          aria-hidden="true"
        >
          <path
            className="splash-pulse"
            d="M4 30 H34 L46 10 L62 50 L74 30 H116"
            stroke="currentColor"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="splash-name">
          Pulse<span>AI</span>
        </div>
        <div className="splash-tagline">AI news · Social trends · GitHub</div>
      </div>
    </div>
  );
}
