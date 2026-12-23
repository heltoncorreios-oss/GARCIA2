import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { ShieldCheck, ShieldAlert, Clock, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { safeStorage } from '../../utils/safeStorage';

interface AuthGuardProps {
  children: React.ReactNode;
}

export const AuthGuard: React.FC<AuthGuardProps> = ({ children }) => {
  const { session, user, profile, loading, signOut, refreshProfile } = useAuth();
  const { isDark } = useTheme();
  const location = useLocation();
  const [isRefreshing, setIsRefreshing] = React.useState(false);

  const savedProfile = React.useMemo(() => {
    try {
      const raw = safeStorage.getItem('supermarket_company_profile');
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }, []);

  const shellClass = `min-h-screen flex flex-col items-center justify-center p-6 transition-colors duration-200 ${
    isDark ? 'bg-login-modern text-slate-100' : 'bg-modern-canvas text-slate-900'
  }`;

  const cardClass =
    'w-full max-w-md p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-sm dark:shadow-2xl dark:shadow-black/40 flex flex-col items-center text-center space-y-5';

  if (loading) {
    return (
      <div className={shellClass}>
        <div className="w-full max-w-sm p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-sm flex flex-col items-center text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-slate-900 dark:bg-orange-600 text-white flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              {savedProfile?.name || 'Supermercado Central'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {savedProfile?.subtitle || 'Gestão Financeira e Conciliação Bancária'}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-medium pt-1">
            <Loader2 className="w-4 h-4 text-orange-600 dark:text-orange-400 animate-spin" />
            <span>Validando sessão...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!session || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (profile && profile.status === 'BLOQUEADO') {
    return (
      <div className={shellClass}>
        <div className={cardClass}>
          <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center border border-rose-200 dark:border-rose-500/30">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-rose-700 dark:text-rose-400">Acesso desativado</div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              Conta bloqueada
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
              Seu usuário foi desativado por um administrador. Entre em contato com a gerência para regularizar seu acesso.
            </p>
          </div>

          <div className="w-full p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-left space-y-1 text-xs">
            <div className="text-slate-500 dark:text-slate-400">Usuário</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {profile.username || profile.email}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">{profile.name}</div>
          </div>

          <button
            type="button"
            onClick={() => signOut()}
            className="w-full py-2.5 px-4 bg-slate-900 dark:bg-slate-100 hover:bg-black dark:hover:bg-white text-white dark:text-slate-900 font-semibold text-xs rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair do sistema</span>
          </button>
        </div>
      </div>
    );
  }

  if (profile && profile.status === 'PENDENTE') {
    const handleCheckStatus = async () => {
      try {
        setIsRefreshing(true);
        await refreshProfile();
      } finally {
        setIsRefreshing(false);
      }
    };

    return (
      <div className={shellClass}>
        <div className={cardClass}>
          <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-500/30">
            <Clock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-amber-700 dark:text-amber-400">Aguardando liberação</div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              Cadastro pendente
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
              Seu cadastro foi recebido. Um administrador precisa aprovar sua conta antes de liberar o acesso.
            </p>
          </div>

          <div className="w-full p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-left space-y-2 text-xs">
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400">Nome</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{profile.name}</span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400">Usuário</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                {profile.username || profile.email}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400">Perfil</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">{profile.role}</span>
            </div>
            {profile.inviteCode && (
              <div className="flex justify-between items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                <span className="text-slate-500 dark:text-slate-400">Convite</span>
                <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">{profile.inviteCode}</span>
              </div>
            )}
          </div>

          <div className="w-full space-y-2 pt-1">
            <button
              type="button"
              onClick={handleCheckStatus}
              disabled={isRefreshing}
              className="w-full py-2.5 px-4 bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white font-semibold text-xs rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'Verificando...' : 'Verificar aprovação'}</span>
            </button>

            <button
              type="button"
              onClick={() => signOut()}
              className="w-full py-2 px-4 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 font-medium text-xs transition-colors cursor-pointer"
            >
              Sair da conta
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
