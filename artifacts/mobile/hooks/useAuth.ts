import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const TOKEN_KEY = 'automoto_token';

function getApiBase(): string {
  const domain = process.env.EXPO_PUBLIC_DOMAIN;
  return domain ? `https://${domain}` : 'http://localhost:3000';
}

export interface AuthUser {
  id: number;
  phone?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
}

export function useAuth() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const t = await AsyncStorage.getItem(TOKEN_KEY);
        if (t) {
          setToken(t);
          // Fetch current user
          const res = await fetch(`${getApiBase()}/api/auth/me`, {
            headers: { Authorization: `Bearer ${t}` },
          });
          if (res.ok) setUser(await res.json());
          else {
            await AsyncStorage.removeItem(TOKEN_KEY);
            setToken(null);
          }
        }
      } catch { /* ignore */ } finally {
        setLoading(false);
      }
    })();
  }, []);

  const requestOtp = useCallback(async (phone: string) => {
    const res = await fetch(`${getApiBase()}/api/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.error ?? "Erreur lors de l'envoi du code");
    }
  }, []);

  const verifyOtp = useCallback(async (phone: string, otp: string) => {
    const res = await fetch(`${getApiBase()}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, otp }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.error ?? 'Code incorrect');
    }
    const data = await res.json();
    await AsyncStorage.setItem(TOKEN_KEY, data.token);
    setToken(data.token);
    setUser(data.user ?? null);
    return data;
  }, []);

  const logout = useCallback(async () => {
    await AsyncStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
  }, []);

  return {
    token,
    user,
    loading,
    isAuthenticated: !!token,
    requestOtp,
    verifyOtp,
    logout,
    apiBase: getApiBase(),
  };
}
