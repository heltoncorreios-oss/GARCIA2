import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { apiService } from '../../services/api';
import { safeStorage } from '../../utils/safeStorage';
import { CompanyProfile } from '../../types';
import {
  Building2,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowLeft,
  Ticket,
  User,
  UserPlus,
  Sun,
  Moon,
  Database,
  ShieldCheck
} from 'lucide-react';

const REMEMBERED_USERNAME_KEY = 'supermarket_remembered_username';

export const LoginView: React.FC = () => {
  const {
    user,
    session,
    loading: authLoading,
    needsSetup,
    authMode,
    signIn,
    setupInitialAdmin,
    signUpWithInvite
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [username, setUsername] = useState<string>(() => {
    return safeStorage.getItem(REMEMBERED_USERNAME_KEY) || '';
  });
  const [password, setPassword] = useState<string>('');
  const [rememberMe, setRememberMe] = useState<boolean>(() => {
    return Boolean(safeStorage.getItem(REMEMBERED_USERNAME_KEY));
  });
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [inactivityNotice] = useState<boolean>(() => {
    return safeStorage.getItem('session_expired_inactivity') === 'true';
  });

  // First-time Admin Setup State (when database has zero users)
  const [setupName, setSetupName] = useState<string>('Administrador Master');
  const [setupUsername, setSetupUsername] = useState<string>('');
  const [setupPassword, setSetupPassword] = useState<string>('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState<string>('');
  const [setupError, setSetupError] = useState<string | null>(null);

  // Invite Registration Mode State
  const [isRegisterMode, setIsRegisterMode] = useState<boolean>(false);
  const [registerName, setRegisterName] = useState<string>('');
  const [registerUsername, setRegisterUsername] = useState<string>('');
  const [registerPassword, setRegisterPassword] = useState<string>('');
  const [registerConfirmPassword, setRegisterConfirmPassword] = useState<string>('');
  const [registerInviteCode, setRegisterInviteCode] = useState<string>('');
  const [showRegisterPassword, setShowRegisterPassword] = useState<boolean>(false);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registerSuccess, setRegisterSuccess] = useState<string | null>(null);

  // Live Invite Code Validation
  const [isCheckingInvite, setIsCheckingInvite] = useState<boolean>(false);
  const [inviteStatusInfo, setInviteStatusInfo] = useState<{
    valid: boolean;
    role?: string;
    error?: string;
  } | null>(null);

  const [companyProfile, setCompanyProfile] = useState<CompanyProfile | null>(() => {
    try {
      const saved = safeStorage.getItem('supermarket_company_profile');
      if (saved) return JSON.parse(saved);
    } catch {}
    return null;
  });

  useEffect(() => {
    let isMounted = true;
    async function loadCompany() {
      try {
        const res = await apiService.getCompanyProfile();
        if (isMounted && res.profile && res.profile.name) {
          setCompanyProfile(res.profile);
          safeStorage.setItem('supermarket_company_profile', JSON.stringify(res.profile));
        }
      } catch {}
    }
    loadCompany();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const inviteParam = params.get('invite') || params.get('convite') || params.get('code');
    if (inviteParam) {
      setIsRegisterMode(true);
      setRegisterInviteCode(inviteParam.toUpperCase().trim());
    }
  }, [location.search]);

  useEffect(() => {
    const cleanCode = registerInviteCode.trim().toUpperCase();
    if (!cleanCode || cleanCode.length < 5 || !isRegisterMode) {
      setInviteStatusInfo(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsCheckingInvite(true);
        const res = await apiService.verifyInvite(cleanCode);
        if (res.valid && res.invite) {
          setInviteStatusInfo({ valid: true, role: res.invite.role });
        } else {
          setInviteStatusInfo({ valid: false, error: res.error || 'Código inválido ou expirado' });
        }
      } catch (err: any) {
        setInviteStatusInfo({ valid: false, error: err.message || 'Erro ao validar código' });
      } finally {
        setIsCheckingInvite(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [registerInviteCode, isRegisterMode]);

  useEffect(() => {
    if (!authLoading && session && user) {
      const from = (location.state as any)?.from?.pathname || '/dashboard';
      navigate(from, { replace: true });
    }
  }, [authLoading, session, user, navigate, location]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setErrorMessage('Informe seu nome de usuário.');
      return;
    }
    if (!password) {
      setErrorMessage('Digite sua senha.');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await signIn(trimmedUsername, password, rememberMe);
      if (!res.success) {
        setErrorMessage(res.error || 'Usuário ou senha incorretos.');
      } else {
        const from = (location.state as any)?.from?.pathname || '/dashboard';
        navigate(from, { replace: true });
      }
    } catch {
      setErrorMessage('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);

    if (!setupName.trim()) {
      setSetupError('Informe o nome do administrador.');
      return;
    }
    if (setupUsername.trim().length < 3) {
      setSetupError('O usuário deve ter pelo menos 3 caracteres.');
      return;
    }
    if (setupPassword.length < 6) {
      setSetupError('A senha deve possuir no mínimo 6 caracteres.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setSetupError('A confirmação da senha não confere.');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await setupInitialAdmin({
        name: setupName.trim(),
        username: setupUsername.trim(),
        password: setupPassword
      });
      if (!res.success) {
        setSetupError(res.error || 'Erro ao configurar administrador inicial.');
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch {
      setSetupError('Erro de conexão ao salvar administrador inicial.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegisterError(null);
    setRegisterSuccess(null);

    if (!registerName.trim()) {
      setRegisterError('Informe seu nome completo.');
      return;
    }
    if (registerUsername.trim().length < 3) {
      setRegisterError('Informe um nome de usuário válido (mínimo 3 caracteres).');
      return;
    }
    if (registerPassword.length < 6) {
      setRegisterError('A senha deve possuir pelo menos 6 caracteres.');
      return;
    }
    if (registerPassword !== registerConfirmPassword) {
      setRegisterError('A confirmação da senha não confere.');
      return;
    }
    if (!registerInviteCode.trim()) {
      setRegisterError('O código de convite da administração é obrigatório.');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await signUpWithInvite({
        name: registerName.trim(),
        username: registerUsername.trim(),
        password: registerPassword,
        inviteCode: registerInviteCode.trim().toUpperCase()
      });

      if (!res.success) {
        setRegisterError(res.error || 'Não foi possível concluir o cadastro.');
      } else if (res.pending) {
        setRegisterSuccess('Cadastro realizado! Aguarde a aprovação do administrador para acessar.');
      } else {
        setRegisterSuccess('Cadastro realizado com sucesso! Entrando...');
        setTimeout(() => {
          navigate('/dashboard', { replace: true });
        }, 800);
      }
    } catch {
      setRegisterError('Erro de conexão ao registrar usuário. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const showSetup = needsSetup && !isRegisterMode;

  return (
    <div className={`min-h-screen flex flex-col justify-center items-center p-4 sm:p-6 lg:p-8 relative overflow-hidden transition-colors duration-200 ${
      isDark ? 'bg-login-modern' : 'bg-modern-canvas'
    }`}>
      {/* Theme Toggle */}
      <div className="absolute top-4 right-4 z-20">
        <button
          onClick={toggleTheme}
          className={`p-2.5 rounded-2xl flex items-center justify-center transition-all cursor-pointer border shadow-lg backdrop-blur-md ${
            isDark
              ? 'bg-white/10 hover:bg-white/20 text-amber-300 border-white/15'
              : 'bg-white/85 hover:bg-white text-slate-800 border-slate-200'
          }`}
          title={isDark ? 'Mudar para Tema Claro Limpo' : 'Mudar para Tema Escuro Executivo'}
        >
          {isDark ? <Sun className="w-4.5 h-4.5 text-amber-400" /> : <Moon className="w-4.5 h-4.5 text-slate-700" />}
        </button>
      </div>

      {/* Ambient Glows */}
      {isDark ? (
        <>
          <div className="absolute -top-32 -left-32 w-96 h-96 bg-orange-600/20 rounded-full blur-[100px] pointer-events-none" />
          <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-emerald-600/15 rounded-full blur-[100px] pointer-events-none" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-indigo-600/10 rounded-full blur-[120px] pointer-events-none" />
        </>
      ) : (
        <>
          <div className="absolute -top-32 -left-32 w-96 h-96 bg-orange-500/10 rounded-full blur-[90px] pointer-events-none" />
          <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-emerald-500/10 rounded-full blur-[90px] pointer-events-none" />
        </>
      )}

      {/* Central Card */}
      <div className="w-full max-w-md bg-white/95 backdrop-blur-xl border border-white/40 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-black/30 space-y-6 relative z-10">
        {/* Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-orange-600 text-white flex items-center justify-center shadow-md shadow-orange-600/30 border border-orange-700/30 overflow-hidden">
            {companyProfile?.logoUrl ? (
              <img
                src={companyProfile.logoUrl}
                alt={companyProfile.name || 'Estabelecimento'}
                className="w-full h-full object-cover"
              />
            ) : (
              <Building2 className="w-8 h-8" />
            )}
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-zinc-950 tracking-tight">
              {companyProfile?.name || 'Supermercado Central'}
            </h1>
            <p className="text-xs sm:text-sm font-bold text-zinc-700 mt-1">
              {companyProfile?.subtitle || 'Gestão Financeira & Conciliação Bancária'}
            </p>
            {companyProfile?.cnpj && (
              <span className="text-[11px] font-mono text-zinc-500 block mt-0.5">
                CNPJ: {companyProfile.cnpj}
              </span>
            )}
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 border border-orange-300 text-[11px] font-bold text-orange-800 uppercase tracking-wider">
            <span className="w-2 h-2 rounded-full bg-orange-600 animate-pulse" />
            {showSetup ? 'Configuração Inicial' : isRegisterMode ? 'Cadastro com Convite' : 'Acesso Restrito'}
          </div>
        </div>

        {/* 1. First-time Admin Setup (empty database) */}
        {showSetup && (
          <form onSubmit={handleInitialSetup} className="space-y-3.5 pt-1">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Nenhum usuário encontrado no banco de dados ({authMode === 'mysql' ? 'MySQL Hostinger' : 'SQLite'}). Crie o primeiro administrador agora.
              </span>
            </div>

            {setupError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 flex items-start gap-2 text-xs text-rose-800 font-bold">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{setupError}</span>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="setup-name" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                Nome do Administrador
              </label>
              <input
                id="setup-name"
                type="text"
                value={setupName}
                onChange={(e) => setSetupName(e.target.value)}
                required
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 text-sm font-semibold text-zinc-950 bg-slate-50 border border-zinc-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="setup-username" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                Usuário de Acesso (Login)
              </label>
              <input
                id="setup-username"
                type="text"
                value={setupUsername}
                onChange={(e) => setSetupUsername(e.target.value)}
                placeholder="Ex: admin"
                autoComplete="username"
                required
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 text-sm font-semibold text-zinc-950 bg-slate-50 border border-zinc-200 rounded-xl placeholder:text-zinc-400 focus:outline-hidden focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="setup-password" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                Senha (mínimo 6 caracteres)
              </label>
              <input
                id="setup-password"
                type="password"
                value={setupPassword}
                onChange={(e) => setSetupPassword(e.target.value)}
                autoComplete="new-password"
                required
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 text-sm font-semibold text-zinc-950 bg-slate-50 border border-zinc-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="setup-confirm" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                Confirmar Senha
              </label>
              <input
                id="setup-confirm"
                type="password"
                value={setupConfirmPassword}
                onChange={(e) => setSetupConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 text-sm font-semibold text-zinc-950 bg-slate-50 border border-zinc-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 px-4 bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 mt-2"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{isSubmitting ? 'Criando Administrador...' : 'Criar Administrador e Entrar'}</span>
            </button>
          </form>
        )}

        {/* 2. Standard Username + Password Login */}
        {!showSetup && !isRegisterMode && (
          <form onSubmit={handleLogin} className="space-y-4 pt-1">
            {inactivityNotice && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 flex items-start gap-2.5 text-xs text-amber-900 font-bold">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span className="leading-snug">
                  Sua sessão foi encerrada automaticamente por 5 minutos de inatividade. Faça login novamente.
                </span>
              </div>
            )}

            {errorMessage && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 flex items-start gap-2.5 text-xs text-rose-800 font-bold">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="leading-snug">{errorMessage}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="login-username" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                Usuário
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-3.5 pointer-events-none text-zinc-500">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="login-username"
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Digite seu usuário"
                  autoComplete="username"
                  required
                  disabled={isSubmitting}
                  className="w-full pl-10 pr-3.5 py-3 text-sm font-semibold text-zinc-950 bg-slate-50 border border-zinc-200 rounded-xl placeholder:text-zinc-400 focus:outline-hidden focus:ring-2 focus:ring-orange-600 focus:border-orange-600 transition-all disabled:bg-zinc-100"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                Senha
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-3.5 pointer-events-none text-zinc-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  disabled={isSubmitting}
                  className="w-full pl-10 pr-10 py-3 text-sm font-semibold text-zinc-950 bg-slate-50 border border-zinc-200 rounded-xl placeholder:text-zinc-400 focus:outline-hidden focus:ring-2 focus:ring-orange-600 focus:border-orange-600 transition-all disabled:bg-zinc-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 text-zinc-500 hover:text-zinc-950 transition-colors cursor-pointer"
                  tabIndex={-1}
                  title={showPassword ? 'Ocultar senha' : 'Ver senha'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  disabled={isSubmitting}
                  className="w-4 h-4 rounded-md border-zinc-300 text-orange-600 focus:ring-orange-600 cursor-pointer"
                />
                <span className="text-xs font-bold text-zinc-800">Lembrar usuário</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 px-4 bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white font-bold text-sm rounded-xl shadow-md shadow-orange-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed mt-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Validando acesso...</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4 text-white" />
                  <span>Entrar no Sistema</span>
                </>
              )}
            </button>

            <div className="pt-3 border-t border-zinc-200 text-center">
              <p className="text-xs text-zinc-600 font-medium">
                Possui um código de convite da administração?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setIsRegisterMode(true);
                    setRegisterError(null);
                    setRegisterSuccess(null);
                  }}
                  className="font-bold text-orange-700 hover:text-orange-950 underline cursor-pointer"
                >
                  Criar conta
                </button>
              </p>
            </div>
          </form>
        )}

        {/* 3. Controlled Registration Form (Invite + Username + Password) */}
        {isRegisterMode && (
          <form onSubmit={handleRegister} className="space-y-3.5 pt-1">
            <div className="flex items-center gap-2 border-b border-zinc-200 pb-2.5">
              <button
                type="button"
                onClick={() => setIsRegisterMode(false)}
                className="p-1.5 -ml-1 text-zinc-600 hover:text-zinc-950 rounded-lg hover:bg-zinc-100 transition-colors cursor-pointer"
                title="Voltar ao login"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-orange-600" />
                <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wide">
                  Criar Conta com Convite
                </h3>
              </div>
            </div>

            {registerError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 flex items-start gap-2 text-xs text-rose-800 font-bold">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{registerError}</span>
              </div>
            )}

            {registerSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 flex items-start gap-2 text-xs text-emerald-800 font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{registerSuccess}</span>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="reg-name" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                Nome Completo *
              </label>
              <input
                id="reg-name"
                type="text"
                value={registerName}
                onChange={(e) => setRegisterName(e.target.value)}
                placeholder="Ex: Carlos Eduardo Silveira"
                required
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 text-xs font-semibold text-zinc-950 bg-slate-50 border border-zinc-200 rounded-xl placeholder:text-zinc-400 focus:outline-hidden focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="reg-username" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                Usuário de Login *
              </label>
              <input
                id="reg-username"
                type="text"
                value={registerUsername}
                onChange={(e) => setRegisterUsername(e.target.value)}
                placeholder="Ex: carlos.silva"
                autoComplete="username"
                required
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 text-xs font-semibold text-zinc-950 bg-slate-50 border border-zinc-200 rounded-xl placeholder:text-zinc-400 focus:outline-hidden focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="reg-password" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                Senha (mínimo 6 caracteres) *
              </label>
              <div className="relative flex items-center">
                <input
                  id="reg-password"
                  type={showRegisterPassword ? 'text' : 'password'}
                  value={registerPassword}
                  onChange={(e) => setRegisterPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  required
                  disabled={isSubmitting}
                  className="w-full px-3.5 pr-10 py-2.5 text-xs font-semibold text-zinc-950 bg-slate-50 border border-zinc-200 rounded-xl placeholder:text-zinc-400 focus:outline-hidden focus:ring-2 focus:ring-orange-600"
                />
                <button
                  type="button"
                  onClick={() => setShowRegisterPassword(!showRegisterPassword)}
                  className="absolute right-3.5 text-zinc-500 hover:text-zinc-950 cursor-pointer"
                  tabIndex={-1}
                >
                  {showRegisterPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="reg-confirm-password" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                Confirmar Senha *
              </label>
              <input
                id="reg-confirm-password"
                type={showRegisterPassword ? 'text' : 'password'}
                value={registerConfirmPassword}
                onChange={(e) => setRegisterConfirmPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                required
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 text-xs font-semibold text-zinc-950 bg-slate-50 border border-zinc-200 rounded-xl placeholder:text-zinc-400 focus:outline-hidden focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor="reg-invite-code" className="block text-xs font-bold text-zinc-950 uppercase tracking-wider">
                  Código de Convite *
                </label>
                {isCheckingInvite && (
                  <span className="text-[10px] text-zinc-500 flex items-center gap-1 font-semibold">
                    <Loader2 className="w-3 h-3 animate-spin text-orange-600" />
                    Verificando...
                  </span>
                )}
              </div>
              <div className="relative flex items-center">
                <div className="absolute left-3.5 pointer-events-none text-zinc-500">
                  <Ticket className="w-4 h-4 text-orange-600" />
                </div>
                <input
                  id="reg-invite-code"
                  type="text"
                  value={registerInviteCode}
                  onChange={(e) => setRegisterInviteCode(e.target.value.toUpperCase())}
                  placeholder="Ex: FIN-8K4P-X92M"
                  required
                  disabled={isSubmitting}
                  className="w-full pl-10 pr-3.5 py-2.5 text-xs font-mono font-bold tracking-wider text-orange-950 bg-orange-50/50 border border-orange-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-orange-600"
                />
              </div>

              {inviteStatusInfo && (
                <div className={`mt-1.5 p-2 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border ${
                  inviteStatusInfo.valid
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-rose-50 text-rose-900 border-rose-300'
                }`}>
                  {inviteStatusInfo.valid ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Convite válido! Perfil: <strong className="underline">{inviteStatusInfo.role}</strong></span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      <span>{inviteStatusInfo.error || 'Código inválido ou expirado.'}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 px-4 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 mt-3"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <UserPlus className="w-4 h-4 text-white" />}
              <span>{isSubmitting ? 'Criando acesso...' : 'Concluir Cadastro'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsRegisterMode(false)}
              className="w-full py-2 text-xs font-bold text-zinc-600 hover:text-zinc-950 text-center transition-colors cursor-pointer"
            >
              Já possui usuário? Fazer Login
            </button>
          </form>
        )}

        {/* Footer */}
        <div className="pt-2 border-t border-zinc-200 text-center space-y-1">
          <p className="text-[11px] font-bold text-zinc-600 inline-flex items-center justify-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-orange-600" />
            <span>Autenticação via Banco de Dados ({authMode === 'mysql' ? 'MySQL Hostinger' : 'SQLite Local'})</span>
          </p>
          <p className="text-[10px] text-zinc-500 font-medium">
            {companyProfile?.name || 'Supermercado Central'} &bull; Painel Financeiro Protegido
          </p>
        </div>
      </div>
    </div>
  );
};
