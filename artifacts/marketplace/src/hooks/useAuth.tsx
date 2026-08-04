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
};

type AuthCtx = { 
  user: AuthUser | null; 
  isLoading: boolean; 
  isAuthenticated: boolean; 
  login: (token: string, user: AuthUser) => void; 
  logout: () => void; 
};

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState(() => localStorage.getItem('automoto_token'));
  const queryClient = useQueryClient();
  const { data: meData, isLoading } = useGetMe({ query: { enabled: !!token, retry: false } as any });
  
  const login = (newToken: string, user: AuthUser) => {
    localStorage.setItem('automoto_token', newToken);
    setToken(newToken);
    queryClient.invalidateQueries();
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
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
