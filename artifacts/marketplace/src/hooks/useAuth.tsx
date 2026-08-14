import React, { createContext, useContext, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useGetMe } from '@workspace/api-client-react';

export type AuthUser = { 
  id: number; 
  phone: string; 
  name?: string | null; 
  email?: string | null; 
  avatarUrl?: string | null; 
  role: string; 
  identityVerifiedAt?: string | null;
  phoneNameMatched?: boolean | null;
  phoneRegisteredName?: string | null;
};

type AuthCtx = { 
  user: AuthUser | null; 
  token?: string | null;
  isLoading: boolean; 
  isAuthenticated: boolean; 
  login: (token: string, user: AuthUser) => void; 
  logout: () => void; 
};

const DEFAULT_AUTH: AuthCtx = {
  user: null,
  isLoading: false,
  isAuthenticated: false,
  login: () => {},
  logout: () => {},
};

const AuthContext = createContext<AuthCtx>(DEFAULT_AUTH);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState(() => localStorage.getItem('automoto_token'));
  const queryClient = useQueryClient();
  const { data: meData, isLoading } = useGetMe({ query: { enabled: !!token, retry: false } as any });
  
  const login = (newToken: string, user: AuthUser) => {
    localStorage.setItem('automoto_token', newToken);
    setToken(newToken);
    queryClient.clear(); // clear all cached data so stale verified-user data never bleeds into a new session
  };
  
  const logout = () => {
    localStorage.removeItem('automoto_token');
    setToken(null);
    queryClient.clear();
  };

  return (
    <AuthContext.Provider value={{ 
      user: (meData as any) ?? null, 
      isLoading: !!token && isLoading, 
      isAuthenticated: !!meData, 
      login, 
      logout 
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
