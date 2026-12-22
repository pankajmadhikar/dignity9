import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/services/api';
import type { ClinicInfo, StaffUser } from '@/types';

type AuthState = {
  user: StaffUser | null;
  clinic: ClinicInfo | null;
  ready: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  endSession: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const sessionIdentity = useRef<string | null>(null);
  const refreshVersion = useRef(0);
  const [user, setUser] = useState<StaffUser | null>(null);
  const [clinic, setClinic] = useState<ClinicInfo | null>(null);
  const [ready, setReady] = useState(false);

  const endSession = useCallback(() => {
    refreshVersion.current += 1;
    if (sessionIdentity.current) queryClient.clear();
    sessionIdentity.current = null;
    setUser(null);
    setClinic(null);
    setReady(true);
  }, [queryClient]);

  const refresh = useCallback(async () => {
    const version = ++refreshVersion.current;
    try {
      const data = await api<{ user: StaffUser; clinic: ClinicInfo | null }>('/api/auth/me');
      if (version !== refreshVersion.current) return;
      const identity = `${data.user.clinicId}:${data.user.id}:${data.user.role}`;
      if (sessionIdentity.current && sessionIdentity.current !== identity) queryClient.clear();
      sessionIdentity.current = identity;
      setUser(data.user);
      setClinic(data.clinic);
    } catch (error) {
      if (version !== refreshVersion.current) return;
      if (error instanceof ApiError && error.status === 401) {
        endSession();
      } else {
        throw error;
      }
    } finally {
      if (version === refreshVersion.current) setReady(true);
    }
  }, [endSession, queryClient]);

  useEffect(() => {
    void refresh().catch(() => undefined);
  }, [refresh]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      clinic,
      ready,
      refresh,
      endSession,
      logout: async () => {
        try {
          await api('/api/auth/logout', { method: 'POST' });
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 401)) throw error;
        }
        endSession();
      },
    }),
    [user, clinic, ready, refresh, endSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is missing');
  return value;
}
