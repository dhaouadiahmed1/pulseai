import { Capacitor } from '@capacitor/core';

/**
 * Notification delivery for PulseAI alerts.
 * - Android APK (Capacitor native): @capacitor/local-notifications,
 *   real system notifications with runtime permission (Android 13+).
 * - Web/PWA: Notification API.
 * Permission is requested only when the user enables alerts.
 */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function notificationsSupported(): boolean {
  return isNativeApp() || typeof Notification !== 'undefined';
}

export async function requestNotificationPermission(): Promise<string> {
  if (isNativeApp()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const result = await LocalNotifications.requestPermissions();
      return result.display;
    } catch {
      return 'denied';
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'default') return Notification.requestPermission();
  return Notification.permission;
}

export async function notificationPermission(): Promise<string> {
  if (isNativeApp()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const result = await LocalNotifications.checkPermissions();
      return result.display;
    } catch {
      return 'denied';
    }
  }
  return typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
}

let nextId = Math.floor(Date.now() / 1000) % 1_000_000;

export async function showNotification(title: string, body: string, url?: string): Promise<boolean> {
  if (isNativeApp()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return false;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: nextId++,
            title,
            body,
            extra: { url: url ?? '' },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  try {
    const notification = new Notification(title, { body, tag: url });
    notification.onclick = () => {
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

const DAILY_BRIEFING_ID = 900001;

/**
 * Schedule (or cancel) the daily briefing notification at 08:00 local.
 * Native only: Android delivers it even when PulseAI is closed.
 * Keyword alerts still need the app to check feeds — no background fetch.
 */
export async function syncDailyBriefingSchedule(enabled: boolean): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: [{ id: DAILY_BRIEFING_ID }] });
    if (!enabled) return true;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return false;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: DAILY_BRIEFING_ID,
          title: 'PulseAI daily briefing',
          body: "Today's top AI stories and trending GitHub projects are ready.",
          schedule: { on: { hour: 8, minute: 0 }, allowWhileIdle: true },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}
