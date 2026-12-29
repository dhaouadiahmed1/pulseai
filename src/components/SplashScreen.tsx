import { useEffect, useState } from 'react';

/**
 * Animated startup splash, like the Duet login video AHMED sent:
 * the pulse logo draws itself, the name fades in, then a diagonal
 * wipe reveals the app. Tap to skip. Hidden after ~1.4s (shortened, Jarvis audit Lot 2).
 */
export function SplashScreen() {
  const [phase, setPhase] = useState<'show' | 'leaving' | 'gone'>('show');

  useEffect(() => {
    const leave = window.setTimeout(() => setPhase('leaving'), 900);
    const gone = window.setTimeout(() => setPhase('gone'), 1400);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(gone);
    };
  }, []);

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
