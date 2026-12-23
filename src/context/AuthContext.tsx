import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { setApiAuthToken, apiService } from '../services/api';
import { safeStorage } from '../utils/safeStorage';
import { UserProfile } from '../types';

export interface AuthUser {
  id: string;
  username?: string;
  email: string;
  name?: string;
  user_metadata?: { name?: string };
}

export interface AuthSession {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

interface AuthContextType {
  user: AuthUser | null;
  profile: UserProfile | null;
  session: AuthSession | null;
  loading: boolean;
  needsSetup: boolean;
  authMode: 'mysql' | 'sqlite';
  signIn: (username: string, password: string, rememberMe?: boolean) => Promise<{ success: boolean; error?: string }>;
  setupInitialAdmin: (data: {
    username: string;
    name: string;
    password: string;
  }) => Promise<{ success: boolean; error?: string }>;
  signUpWithInvite: (data: {
    username: string;
    name: string;
    password: string;
    inviteCode: string;
  }) => Promise<{ success: boolean; error?: string; pending?: boolean }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshAuthConfig: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_TOKEN_KEY = 'supermarket_auth_token';
const REMEMBERED_USERNAME_KEY = 'supermarket_remembered_username';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [needsSetup, setNeedsSetup] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<'mysql' | 'sqlite'>('sqlite');

  const clearSessionState = useCallback(() => {
    safeStorage.removeItem(AUTH_TOKEN_KEY);
    safeStorage.removeItem('preview_session_active');
    setApiAuthToken(null);
    setSession(null);
    setUser(null);
    setProfile(null);
  }, []);

  const applyAuthenticatedSession = useCallback((token: string, nextProfile: UserProfile) => {
    const authUser: AuthUser = {
      id: nextProfile.id,
      username: nextProfile.username || nextProfile.email,
      email: nextProfile.email || nextProfile.username || '',
      name: nextProfile.name,
      user_metadata: { name: nextProfile.name }
    };
    const authSession: AuthSession = {
      access_token: token,
      token_type: 'bearer',
      user: authUser
    };
    safeStorage.setItem(AUTH_TOKEN_KEY, token);
    safeStorage.removeItem('session_expired_inactivity');
    setApiAuthToken(token);
    setSession(authSession);
    setUser(authUser);
    setProfile(nextProfile);
    setNeedsSetup(false);
  }, []);

  const refreshAuthConfig = useCallback(async () => {
    try {
      const cfg = await apiService.getAuthConfig();
      if (cfg.authMode) setAuthMode(cfg.authMode);
      setNeedsSetup(Boolean(cfg.needsSetup));
    } catch {
      // Mantém estado atual caso o servidor esteja inicializando
    }
  }, []);

  const loadUserProfile = useCallback(async () => {
    try {
      const me = await apiService.getAuthMe();
      if (me?.profile) {
        setProfile(me.profile);
        setUser({
          id: me.profile.id,
          username: me.profile.username || me.profile.email,
          email: me.profile.email || me.profile.username || '',
          name: me.profile.name,
          user_metadata: { name: me.profile.name }
        });
      }
    } catch {
      clearSessionState();
    }
  }, [clearSessionState]);

  const refreshProfile = async (): Promise<void> => {
    await loadUserProfile();
  };

  useEffect(() => {
    let isMounted = true;

    async function initSession() {
      try {
        // Consultar modo do banco (MySQL Hostinger ou SQLite) e se requer primeiro cadastro
        try {
          const cfg = await apiService.getAuthConfig();
          if (isMounted) {
            if (cfg.authMode) setAuthMode(cfg.authMode);
            setNeedsSetup(Boolean(cfg.needsSetup));
          }
        } catch {}

        // Validar token salvo contra o servidor (sessão real no banco)
        const storedToken = safeStorage.getItem(AUTH_TOKEN_KEY);
        if (storedToken) {
          setApiAuthToken(storedToken);
          try {
            const me = await apiService.getAuthMe();
            if (isMounted && me?.profile) {
              applyAuthenticatedSession(storedToken, me.profile);
            } else if (isMounted) {
              clearSessionState();
            }
          } catch {
            if (isMounted) {
              clearSessionState();
            }
          }
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    initSession();
    return () => {
      isMounted = false;
    };
  }, [applyAuthenticatedSession, clearSessionState]);

  const signOut = useCallback(async (): Promise<void> => {
    try {
      await apiService.logout();
    } finally {
      clearSessionState();
    }
  }, [clearSessionState]);

  // Monitoramento de inatividade de 5 minutos (300.000 ms)
  useEffect(() => {
    if (!user && !session) return;

    const INACTIVITY_LIMIT_MS = 5 * 60 * 1000;
    let lastActivityTime = Date.now();

    const updateActivity = () => {
      lastActivityTime = Date.now();
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach((evt) => window.addEventListener(evt, updateActivity, { passive: true }));

    const timer = setInterval(() => {
      if (Date.now() - lastActivityTime >= INACTIVITY_LIMIT_MS) {
        safeStorage.setItem('session_expired_inactivity', 'true');
        signOut();
      }
    }, 10000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, updateActivity));
      clearInterval(timer);
    };
  }, [user, session, signOut]);

  const signIn = async (
    username: string,
    password: string,
    rememberMe = false
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const cleanUsername = username.trim().toLowerCase();
      const res = await apiService.login(cleanUsername, password);
      if (!res.success || !res.token || !res.profile) {
        return { success: false, error: res.error || 'Usuário ou senha inválidos.' };
      }

      if (rememberMe) {
        safeStorage.setItem(REMEMBERED_USERNAME_KEY, cleanUsername);
      } else {
        safeStorage.removeItem(REMEMBERED_USERNAME_KEY);
      }

      applyAuthenticatedSession(res.token, res.profile);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Usuário ou senha inválidos.' };
    }
  };

  const setupInitialAdmin = async (data: {
    username: string;
    name: string;
    password: string;
  }): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await apiService.setupInitialAdmin({
        username: data.username.trim().toLowerCase(),
        name: data.name.trim(),
        password: data.password
      });
      if (!res.success || !res.token || !res.profile) {
        return { success: false, error: res.error || 'Erro ao criar administrador inicial.' };
      }
      applyAuthenticatedSession(res.token, res.profile);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Erro ao criar administrador inicial.' };
    }
  };

  const signUpWithInvite = async (data: {
    username: string;
    name: string;
    password: string;
    inviteCode: string;
  }): Promise<{ success: boolean; error?: string; pending?: boolean }> => {
    try {
      const res = await apiService.registerProfile({
        username: data.username.trim().toLowerCase(),
        name: data.name.trim(),
        password: data.password,
        inviteCode: data.inviteCode.trim().toUpperCase()
      });

      if (!res.success || !res.profile) {
        return { success: false, error: res.error || 'Não foi possível concluir o cadastro com o convite.' };
      }

      if (res.token && res.profile.status === 'ATIVO') {
        applyAuthenticatedSession(res.token, res.profile);
        return { success: true };
      }

      return { success: true, pending: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Erro ao processar cadastro com convite.' };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session,
        loading,
        needsSetup,
        authMode,
        signIn,
        setupInitialAdmin,
        signUpWithInvite,
        signOut,
        refreshProfile,
        refreshAuthConfig
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser utilizado dentro de um AuthProvider');
  }
  return context;
}
