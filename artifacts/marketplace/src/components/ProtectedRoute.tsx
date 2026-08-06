import React from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Redirect } from 'wouter';

interface Props {
  children: React.ReactNode;
  /** When true, also require user.role === 'admin'. Non-admins are redirected to home. */
  requireAdmin?: boolean;
}

export default function ProtectedRoute({ children, requireAdmin }: Props) {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Redirect to="/login" />;
  }

  if (requireAdmin && user?.role !== 'admin') {
    return <Redirect to="/" />;
  }

  return <>{children}</>;
}
