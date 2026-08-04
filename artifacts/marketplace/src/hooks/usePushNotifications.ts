import { useEffect, useRef } from 'react';
import { useAuth } from './useAuth';

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string) || '';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from(rawData, (c) => c.charCodeAt(0));
}

async function syncSubscription(sub: globalThis.PushSubscription): Promise<void> {
  const token = localStorage.getItem('automoto_token');
  if (!token) return;
  const json = sub.toJSON();
  const keys = json.keys as Record<string, string> | undefined;
  if (!keys?.p256dh || !keys?.auth) return;

  try {
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ endpoint: json.endpoint, p256dh: keys.p256dh, auth: keys.auth }),
    });
  } catch {
    // non-critical — silently ignore
  }
}

/**
 * Call this hook once at the app root to register the service worker and
 * subscribe to web push notifications when the user is authenticated.
 *
 * Permission is requested lazily — only after the user is logged in and the
 * browser supports the Push API. The prompt never appears for logged-out visitors.
 */
export function usePushNotifications(): void {
  const { isAuthenticated } = useAuth();
  const triedRef = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (triedRef.current) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (!VAPID_PUBLIC_KEY) return;

    triedRef.current = true;

    (async () => {
      try {
        // Register (or get existing) service worker
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        await navigator.serviceWorker.ready;

        // Check for an existing subscription first
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          await syncSubscription(existing);
          return;
        }

        // Ask permission — only if not already granted/denied
        if (Notification.permission === 'denied') return;
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') return;

        // Create subscription
        const subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as unknown as BufferSource,
        });
        await syncSubscription(subscription);
      } catch (err) {
        console.warn('[AutoMoto] Push subscription failed:', err);
      }
    })();
  }, [isAuthenticated]);
}
