import * as React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { Skeleton } from '../../components/ui/skeleton.tsx';
import type { RoleCode } from '../../../shared/types/domain.ts';

function FullScreenLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    </div>
  );
}

export function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: RoleCode[];
}) {
  const { firebaseUser, session, isLoading, sessionError, refreshSession } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <FullScreenLoading />;
  }

  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (sessionError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 text-center space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Error de verificación de sesión
          </h2>
          <p className="text-sm text-slate-600">{sessionError}</p>
          <button
            type="button"
            onClick={() => void refreshSession()}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (!session || session.needsOnboarding || !session.profile) {
    return <Navigate to="/completar-perfil" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(session.profile.roleCode)) {
    return <Navigate to="/app" replace />;
  }

  return <>{children}</>;
}

export function OnboardingGuard({ children }: { children: React.ReactNode }) {
  const { firebaseUser, session, isLoading } = useAuth();

  if (isLoading) {
    return <FullScreenLoading />;
  }

  if (!firebaseUser) {
    return <Navigate to="/login" replace />;
  }

  if (session?.profile) {
    return <Navigate to="/app" replace />;
  }

  return <>{children}</>;
}
