import * as React from 'react';
import {
  type User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { apiRequest } from '../lib/api-client.ts';
import type { RoleCode } from '../../shared/types/domain.ts';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  documentType: string;
  documentNumber: string | null;
  phone: string | null;
  department: string | null;
  city: string | null;
  roleCode: RoleCode;
  roleName: string;
  isActive: boolean;
  acceptedDataPolicyAt: string | null;
  company: {
    id: number;
    nit: string;
    businessName: string;
    tradeName: string;
    companyType: string;
    status: string;
    isVerified: boolean;
    city: string;
    department: string;
  } | null;
  stores: Array<{ id: number; code: string; name: string; city: string }>;
  serviceCenters: Array<{ id: number; code: string; name: string; city: string }>;
}

export interface SessionState {
  authenticated: boolean;
  uid: string;
  email: string;
  displayName: string;
  needsOnboarding: boolean;
  canClaimInitialAdmin: boolean;
  profile: UserProfile | null;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  session: SessionState | null;
  isLoading: boolean;
  sessionError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<SessionState | null>;
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [firebaseUser, setFirebaseUser] = React.useState<FirebaseUser | null>(null);
  const [session, setSession] = React.useState<SessionState | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [sessionError, setSessionError] = React.useState<string | null>(null);

  const loadBackendSession = React.useCallback(
    async (user: FirebaseUser | null): Promise<SessionState | null> => {
      if (!user) {
        setSession(null);
        setSessionError(null);
        return null;
      }

      try {
        setSessionError(null);
        const data = await apiRequest<SessionState>('/auth/session');
        setSession(data);
        return data;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'No se pudo validar tu sesión con el servidor.';
        setSessionError(message);
        setSession(null);
        return null;
      }
    },
    []
  );

  React.useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setIsLoading(true);
      setFirebaseUser(user);
      await loadBackendSession(user);
      setIsLoading(false);
    });
    return () => unsubscribe();
  }, [loadBackendSession]);

  const signInWithGoogle = React.useCallback(async () => {
    await signInWithPopup(auth, googleAuthProvider);
  }, []);

  const signOut = React.useCallback(async () => {
    await firebaseSignOut(auth);
    setSession(null);
    setSessionError(null);
    queryClient.clear();
  }, [queryClient]);

  const refreshSession = React.useCallback(async () => {
    return loadBackendSession(auth.currentUser);
  }, [loadBackendSession]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        session,
        isLoading,
        sessionError,
        signInWithGoogle,
        signOut,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  }
  return ctx;
}
