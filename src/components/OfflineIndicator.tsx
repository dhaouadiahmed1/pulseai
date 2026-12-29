import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+72px)] left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-amber-500/35 bg-[#1B170E]/95 px-4 py-2.5 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md whitespace-nowrap md:bottom-4"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
      <span>You are offline. Showing cached results.</span>
    </div>
  );
}
