// Supabase Auth context — replaces Clerk. Admin accounts are provisioned by
// the maintainer; the login page maps a login ID to the synthetic email
// `${id}@scale.dics.kr` and calls signInWithPassword.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';

import { computerLoginId } from '../../supabase/functions/_shared/computer-account';
import type { DisciplineScope, Role } from './api';
import { supabase } from './supabase';

export interface AdminProfile {
  id: number;
  userId: string;
  displayName: string;
  role: Role;
  roleLabel: string;
  disciplineScope: DisciplineScope | null;
  isLead: boolean;
  isActive: boolean;
  loginId: string;
  mustChangePassword: boolean;
  lastPasswordChangedAt: string | null;
}

interface AdminRow {
  id: number;
  user_id: string;
  display_name: string;
  role: Role;
  discipline_scope: DisciplineScope | null;
  is_lead: boolean;
  is_active: boolean;
  login_id: string;
  must_change_password: boolean;
  last_password_changed_at: string | null;
}

export function roleLabel(role: Role): string {
  return { SEONDO: '선도부', SASAENG: '사생회', COMPUTER: '컴감' }[role];
}

interface AuthContextValue {
  session: Session | null;
  admin: AdminProfile | null;
  loading: boolean;
  adminError: Error | null;
  signOut: () => Promise<void>;
  refreshAdmin: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  admin: null,
  loading: true,
  adminError: null,
  signOut: async () => undefined,
  refreshAdmin: async () => undefined,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [lookup, setLookup] = useState<{
    userId: string;
    admin: AdminProfile | null;
    error: Error | null;
  } | null>(null);
  const adminRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    let receivedAuthEvent = false;
    supabase.auth.getSession().then(({ data }) => {
      if (!active || receivedAuthEvent) return;
      setSession(data.session);
      setSessionLoaded(true);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      receivedAuthEvent = true;
      setSession(nextSession);
      setSessionLoaded(true);
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;

  const loadAdmin = useCallback(async (currentUserId: string) => {
    adminRequest.current?.abort();
    const controller = new AbortController();
    adminRequest.current = controller;
    setLookup(null);

    let { data, error } = await supabase
      .from('admins')
      .select('*')
      .eq('user_id', currentUserId)
      .abortSignal(controller.signal)
      .maybeSingle();

    if (controller.signal.aborted) return;
    if (!error && !data) {
      const supervisor = await supabase.from('computer_supervisors')
        .select('id,user_id,is_active,must_change_password,last_password_changed_at')
        .eq('user_id', currentUserId).abortSignal(controller.signal).maybeSingle();
      if (controller.signal.aborted) return;
      if (supervisor.error?.code !== 'PGRST205' && supervisor.error?.code !== '42P01') {
        error = supervisor.error;
      }
      if (supervisor.data) {
        data = { ...supervisor.data, role: 'COMPUTER', display_name: '컴감',
          discipline_scope: null, is_lead: false, login_id: computerLoginId };
      }
    }
    const row = data as AdminRow | null;
    const admin = row ? {
      id: row.id,
      userId: row.user_id,
      displayName: row.display_name,
      role: row.role,
      roleLabel: roleLabel(row.role),
      disciplineScope: row.discipline_scope,
      isLead: row.is_lead,
      isActive: row.is_active,
      loginId: row.login_id,
      mustChangePassword: row.must_change_password,
      lastPasswordChangedAt: row.last_password_changed_at,
    } : null;
    setLookup({ userId: currentUserId, admin, error: error ? new Error(error.message) : null });
  }, []);

  useEffect(() => {
    if (userId) void loadAdmin(userId);
    else setLookup(null);
    return () => adminRequest.current?.abort();
  }, [userId, loadAdmin]);

  const refreshAdmin = useCallback(async () => {
    if (userId) await loadAdmin(userId);
  }, [loadAdmin, userId]);

  const currentLookup = lookup?.userId === userId ? lookup : null;
  const admin = currentLookup?.admin ?? null;
  const adminError = currentLookup?.error ?? null;
  const loading = !sessionLoaded || (userId !== null && currentLookup === null);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ session, admin, loading, adminError, signOut, refreshAdmin }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
