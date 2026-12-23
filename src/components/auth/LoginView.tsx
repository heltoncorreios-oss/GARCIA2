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

  const [setupName, setSetupName] = useState<string>('Administrador Master');
  const [setupUsername, setSetupUsername] = useState<string>('');
  const [setupPassword, setSetupPassword] = useState<string>('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState<string>('');
  const [setupError, setSetupError] = useState<string | null>(null);

  const [isRegisterMode, setIsRegisterMode] = useState<boolean>(false);
  const [registerName, setRegisterName] = useState<string>('');
  const [registerUsername, setRegisterUsername] = useState<string>('');
  const [registerPassword, setRegisterPassword] = useState<string>('');
  const [registerConfirmPassword, setRegisterConfirmPassword] = useState<string>('');
  const [registerInviteCode, setRegisterInviteCode] = useState<string>('');
  const [showRegisterPassword, setShowRegisterPassword] = useState<boolean>(false);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registerSuccess, setRegisterSuccess] = useState<string | null>(null);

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
  const inputClass =
    'w-full py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 transition-colors disabled:opacity-60';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300';

  return (
    <div
      className={`min-h-screen flex flex-col justify-center items-center p-4 sm:p-6 relative transition-colors duration-200 ${
        isDark ? 'bg-login-modern' : 'bg-modern-canvas'
      }`}
    >
      {/* Theme Toggle */}
      <div className="fixed top-4 right-4 z-20">
        <button
          type="button"
          onClick={toggleTheme}
          className="p-2.5 rounded-lg flex items-center justify-center transition-colors cursor-pointer bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          title={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
          aria-label={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
        </button>
      </div>

      {/* Central Card */}
      <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm dark:shadow-2xl dark:shadow-black/40 space-y-6 relative z-10">
        {/* Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-slate-900 dark:bg-orange-600 text-white flex items-center justify-center overflow-hidden">
            {companyProfile?.logoUrl ? (
              <img
                src={companyProfile.logoUrl}
                alt={companyProfile.name || 'Estabelecimento'}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <Building2 className="w-6 h-6" />
            )}
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              {companyProfile?.name || 'Supermercado Central'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {companyProfile?.subtitle || 'Gestão Financeira e Conciliação Bancária'}
              {companyProfile?.cnpj ? (
                <>
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <span className="font-mono tabular-nums">{companyProfile.cnpj}</span>
                </>
              ) : null}
            </p>
          </div>
          <div className="text-xs font-medium text-orange-700 dark:text-orange-400">
            {showSetup ? 'Configuração inicial do administrador' : isRegisterMode ? 'Cadastro com convite' : 'Acesso ao sistema'}
          </div>
        </div>

        {/* 1. First-time Admin Setup */}
        {showSetup && (
          <form onSubmit={handleInitialSetup} className="space-y-4">
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Nenhum usuário cadastrado no banco ({authMode === 'mysql' ? 'MySQL Hostinger' : 'SQLite local'}). Crie o primeiro administrador.
              </span>
            </div>

            {setupError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{setupError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="setup-name" className={labelClass}>Nome do administrador</label>
              <input
                id="setup-name"
                type="text"
                value={setupName}
                onChange={(e) => setSetupName(e.target.value)}
                required
                disabled={isSubmitting}
                className={`${inputClass} px-3.5`}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="setup-username" className={labelClass}>Usuário de acesso</label>
              <input
                id="setup-username"
                type="text"
                value={setupUsername}
                onChange={(e) => setSetupUsername(e.target.value)}
                placeholder="Ex: admin"
                autoComplete="username"
                required
                disabled={isSubmitting}
                className={`${inputClass} px-3.5`}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="setup-password" className={labelClass}>Senha (mínimo 6 caracteres)</label>
              <input
                id="setup-password"
                type="password"
                value={setupPassword}
                onChange={(e) => setSetupPassword(e.target.value)}
                autoComplete="new-password"
                required
                disabled={isSubmitting}
                className={`${inputClass} px-3.5`}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="setup-confirm" className={labelClass}>Confirmar senha</label>
              <input
                id="setup-confirm"
                type="password"
                value={setupConfirmPassword}
                onChange={(e) => setSetupConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
                disabled={isSubmitting}
                className={`${inputClass} px-3.5`}
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{isSubmitting ? 'Criando...' : 'Criar administrador e entrar'}</span>
            </button>
          </form>
        )}

        {/* 2. Standard Login */}
        {!showSetup && !isRegisterMode && (
          <form onSubmit={handleLogin} className="space-y-4">
            {inactivityNotice && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Sua sessão foi encerrada após 5 minutos de inatividade. Entre novamente.</span>
              </div>
            )}

            {errorMessage && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="login-username" className={labelClass}>Usuário</label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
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
                  className={`${inputClass} pl-9 pr-3.5`}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className={labelClass}>Senha</label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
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
                  className={`${inputClass} pl-9 pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  tabIndex={-1}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer select-none pt-0.5">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                disabled={isSubmitting}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-orange-600 focus:ring-orange-500 cursor-pointer"
              />
              <span className="text-xs text-slate-600 dark:text-slate-400">Lembrar usuário</span>
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Validando...</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Entrar</span>
                </>
              )}
            </button>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Possui um código de convite?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setIsRegisterMode(true);
                    setRegisterError(null);
                    setRegisterSuccess(null);
                  }}
                  className="font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                >
                  Criar conta
                </button>
              </p>
            </div>
          </form>
        )}

        {/* 3. Invite Registration */}
        {isRegisterMode && (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <button
                type="button"
                onClick={() => setIsRegisterMode(false)}
                className="p-1.5 -ml-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Voltar ao login"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Criar conta com convite
              </span>
            </div>

            {registerError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{registerError}</span>
              </div>
            )}

            {registerSuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{registerSuccess}</span>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="reg-name" className={labelClass}>Nome completo</label>
              <input
                id="reg-name"
                type="text"
                value={registerName}
                onChange={(e) => setRegisterName(e.target.value)}
                placeholder="Ex: Carlos Eduardo Silveira"
                required
                disabled={isSubmitting}
                className={`${inputClass} px-3.5 text-xs`}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="reg-username" className={labelClass}>Usuário de login</label>
              <input
                id="reg-username"
                type="text"
                value={registerUsername}
                onChange={(e) => setRegisterUsername(e.target.value)}
                placeholder="Ex: carlos.silva"
                autoComplete="username"
                required
                disabled={isSubmitting}
                className={`${inputClass} px-3.5 text-xs`}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="reg-password" className={labelClass}>Senha (mínimo 6 caracteres)</label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showRegisterPassword ? 'text' : 'password'}
                  value={registerPassword}
                  onChange={(e) => setRegisterPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  required
                  disabled={isSubmitting}
                  className={`${inputClass} pl-3.5 pr-10 text-xs`}
                />
                <button
                  type="button"
                  onClick={() => setShowRegisterPassword(!showRegisterPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  tabIndex={-1}
                >
                  {showRegisterPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="reg-confirm-password" className={labelClass}>Confirmar senha</label>
              <input
                id="reg-confirm-password"
                type={showRegisterPassword ? 'text' : 'password'}
                value={registerConfirmPassword}
                onChange={(e) => setRegisterConfirmPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                required
                disabled={isSubmitting}
                className={`${inputClass} px-3.5 text-xs`}
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor="reg-invite-code" className={labelClass}>Código de convite</label>
                {isCheckingInvite && (
                  <span className="text-[11px] text-slate-500 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin text-orange-600" />
                    Verificando
                  </span>
                )}
              </div>
              <div className="relative">
                <Ticket className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-orange-600 dark:text-orange-400 pointer-events-none" />
                <input
                  id="reg-invite-code"
                  type="text"
                  value={registerInviteCode}
                  onChange={(e) => setRegisterInviteCode(e.target.value.toUpperCase())}
                  placeholder="Ex: FIN-8K4P-X92M"
                  required
                  disabled={isSubmitting}
                  className={`${inputClass} pl-9 pr-3.5 font-mono text-xs tracking-wider`}
                />
              </div>

              {inviteStatusInfo && (
                <div
                  className={`mt-1.5 p-2 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border ${
                    inviteStatusInfo.valid
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                      : 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                  }`}
                >
                  {inviteStatusInfo.valid ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Convite válido · Perfil: {inviteStatusInfo.role}</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{inviteStatusInfo.error || 'Código inválido ou expirado.'}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 mt-1"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
              <span>{isSubmitting ? 'Criando acesso...' : 'Concluir cadastro'}</span>
            </button>
          </form>
        )}

        {/* Quiet Footer */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-center">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center justify-center gap-1.5">
            <Database className="w-3 h-3 text-slate-400" />
            <span>{authMode === 'mysql' ? 'MySQL Hostinger' : 'SQLite local'}</span>
          </p>
        </div>
      </div>
    </div>
  );
};
