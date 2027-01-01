import { Bell, BellOff, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { AlertPrefs } from '../services/alerts';
import { isNativeApp, notificationsSupported, requestNotificationPermission } from '../services/notify';

interface AlertsPanelProps {
  prefs: AlertPrefs;
  onChange: (prefs: AlertPrefs) => void;
}

/**
 * Smart notifications settings (Lot 5). Opt-in only: the browser
 * permission prompt fires only when the user turns alerts on here.
 * Web/PWA uses the Notification API; the Android APK uses the
 * Capacitor local-notifications plugin for real system notifications.
 */
export function AlertsPanel({ prefs, onChange }: AlertsPanelProps) {
  const [open, setOpen] = useState(false);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [permission, setPermission] = useState<string>('default');
  const supported = notificationsSupported();
  const native = isNativeApp();

  const setEnabled = async (enabled: boolean) => {
    if (enabled && supported) {
      const result = await requestNotificationPermission();
      setPermission(result);
      if (result !== 'granted') {
        onChange({ ...prefs, enabled: false });
        return;
      }
    }
    onChange({ ...prefs, enabled });
  };

  const addKeyword = () => {
    const keyword = keywordDraft.trim().toLowerCase();
    if (!keyword || prefs.keywords.includes(keyword)) return;
    onChange({ ...prefs, keywords: [...prefs.keywords, keyword].slice(0, 20) });
    setKeywordDraft('');
  };

  const hourOptions = Array.from({ length: 24 }, (_, h) => h);
  const selectClass =
    'h-10 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2 text-[13px] font-semibold text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';

  return (
    <section
      aria-label="Alerts"
      className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
          {prefs.enabled ? (
            <Bell className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          ) : (
            <BellOff className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          )}
          <span className="truncate">
            Alerts
            <span className="font-normal text-[var(--text-2)]">
              {prefs.enabled
                ? ` · on (${prefs.frequency === 'daily' ? 'daily top story' : 'instant matches'})`
                : ' · off — tap to set up'}
            </span>
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--text-2)] transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="space-y-4 border-t border-[var(--border)]/70 px-4 py-3">
          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3">
            <span className="text-sm font-semibold text-[var(--text)]">
              Notify me
              <span className="block text-[12.5px] font-normal text-[var(--text-2)]">
                {supported
                  ? permission === 'denied'
                    ? native
                      ? 'Notifications are blocked for PulseAI — allow them in Android Settings > Apps > PulseAI > Notifications.'
                      : 'Notifications are blocked in your browser settings — allow them there first.'
                    : native
                      ? 'Real Android system notifications from the PulseAI app.'
                      : 'While PulseAI is open or in the background (web/PWA).'
                  : 'This browser does not support notifications.'}
              </span>
            </span>
            <input
              type="checkbox"
              checked={prefs.enabled}
              disabled={!supported}
              onChange={(e) => void setEnabled(e.target.checked)}
              className="h-5 w-5 shrink-0 accent-[var(--accent)]"
            />
          </label>

          <div>
            <p className="text-[13px] font-semibold text-[var(--text)]">Keywords (optional)</p>
            <p className="mt-0.5 text-[12.5px] text-[var(--text-2)]">
              Only notify when a story matches. Empty = top stories.
            </p>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={keywordDraft}
                onChange={(e) => setKeywordDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addKeyword();
                  }
                }}
                placeholder="e.g. android, gemini, security"
                aria-label="Add alert keyword"
                className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={addKeyword}
                className="inline-flex min-h-[40px] shrink-0 items-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-[13px] font-semibold text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                Add
              </button>
            </div>
            {prefs.keywords.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {prefs.keywords.map((keyword) => (
                  <button
                    key={keyword}
                    type="button"
                    aria-label={`Remove keyword ${keyword}`}
                    onClick={() =>
                      onChange({ ...prefs, keywords: prefs.keywords.filter((k) => k !== keyword) })
                    }
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-2xl border border-[var(--accent)]/60 bg-[var(--accent)]/14 px-3 text-[13px] font-semibold text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  >
                    {keyword} ×
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <label className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text)]">
              Frequency
              <select
                value={prefs.frequency}
                onChange={(e) =>
                  onChange({ ...prefs, frequency: e.target.value === 'instant' ? 'instant' : 'daily' })
                }
                className={selectClass}
              >
                <option value="daily">Daily top story</option>
                <option value="instant">Instant matches</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text)]">
              Quiet from
              <select
                value={prefs.quietStart}
                onChange={(e) => onChange({ ...prefs, quietStart: Number(e.target.value) })}
                className={selectClass}
              >
                {hourOptions.map((h) => (
                  <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text)]">
              to
              <select
                value={prefs.quietEnd}
                onChange={(e) => onChange({ ...prefs, quietEnd: Number(e.target.value) })}
                className={selectClass}
              >
                {hourOptions.map((h) => (
                  <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
                ))}
              </select>
            </label>
          </div>

          <p className="text-[12.5px] leading-snug text-[var(--text-2)]">
            {native
              ? 'Android app: notifications fire as real system notifications when new matching stories arrive while PulseAI checks feeds.'
              : 'Web/PWA: notifications fire while PulseAI is open or in the background. The Android app uses real system notifications.'}
          </p>
        </div>
      )}
    </section>
  );
}
