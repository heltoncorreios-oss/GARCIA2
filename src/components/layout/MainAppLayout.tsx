import React, { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Navbar } from './Navbar';
import { Sidebar, ActiveTab } from './Sidebar';
import { MobileBottomNav } from './MobileBottomNav';
import { CompanySettingsModal } from './CompanySettingsModal';
import { DashboardView } from '../dashboard/DashboardView';
import { ConsolidatedBalanceView } from '../consolidated/ConsolidatedBalanceView';
import { ImportView } from '../import/ImportView';
import { TransactionsView } from '../transactions/TransactionsView';
import { ReportsView } from '../reports/ReportsView';
import { DatabaseView } from '../database/DatabaseView';
import { AdminUsersView } from '../admin/AdminUsersView';
import { BackupView } from '../settings/BackupView';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { BankAccount, Category, OperationTypeInfo, CompanyProfile } from '../../types';
import { apiService } from '../../services/api';
import { safeStorage } from '../../utils/safeStorage';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { CheckCircle2, AlertCircle, X, ShieldAlert } from 'lucide-react';

const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  name: 'Supermercado Central',
  subtitle: 'Gestão Financeira',
  logoUrl: null,
  cnpj: '12.345.678/0001-90',
  badge: 'FINANCEIRO'
};

export const MainAppLayout: React.FC = () => {
  const { user, profile, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Map current URL path to ActiveTab
  const getTabFromPath = (pathname: string): ActiveTab => {
    if (pathname.includes('/saldo-consolidado')) return 'saldo-consolidado';
    if (pathname.includes('/movimentacoes') || pathname.includes('/lancamentos')) return 'movimentacoes';
    if (pathname.includes('/importar') || pathname.includes('/importacao')) return 'importar';
    if (pathname.includes('/relatorios')) return 'relatorios';
    if (pathname.includes('/usuarios') || pathname.includes('/admin')) return 'usuarios';
    if (pathname.includes('/database')) return 'database';
    if (pathname.includes('/backup')) return 'backup';
    return 'dashboard';
  };

  const activeTab = getTabFromPath(location.pathname);

  const handleSelectTab = (tab: ActiveTab) => {
    switch (tab) {
      case 'dashboard':
        navigate('/dashboard');
        break;
      case 'saldo-consolidado':
        navigate('/saldo-consolidado');
        break;
      case 'movimentacoes':
        navigate('/movimentacoes');
        break;
      case 'importar':
        navigate('/importar');
        break;
      case 'relatorios':
        navigate('/relatorios');
        break;
      case 'usuarios':
        navigate('/usuarios');
        break;
      case 'database':
        navigate('/database');
        break;
      case 'backup':
        navigate('/backup');
        break;
      default:
        navigate('/dashboard');
    }
  };

  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
  const [isCompanyModalOpen, setIsCompanyModalOpen] = useState<boolean>(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState<boolean>(false);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState<boolean>(false);
  const [isActionLoading, setIsActionLoading] = useState<boolean>(false);
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  // Company Profile & Custom Logo State
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile>(() => {
    try {
      const saved = safeStorage.getItem('supermarket_company_profile');
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.warn('Fallback para perfil padrão da empresa:', e);
    }
    return DEFAULT_COMPANY_PROFILE;
  });

  // Sincroniza dados cadastrais da empresa com o servidor para persistência unificada
  useEffect(() => {
    let isMounted = true;
    async function syncCompanyProfile() {
      try {
        const res = await apiService.getCompanyProfile();
        if (isMounted && res.profile && res.profile.name) {
          setCompanyProfile(res.profile);
          safeStorage.setItem('supermarket_company_profile', JSON.stringify(res.profile));
        }
      } catch (err) {
        console.warn('Fallback ao carregar perfil da empresa:', err);
      }
    }
    syncCompanyProfile();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleSaveCompanyProfile = async (profile: CompanyProfile) => {
    setCompanyProfile(profile);
    try {
      safeStorage.setItem('supermarket_company_profile', JSON.stringify(profile));
      await apiService.updateCompanyProfile(profile);
      showNotification('Identidade e dados cadastrais do estabelecimento salvos com sucesso!', 'success');
    } catch (e) {
      console.warn('Fallback ao salvar perfil da empresa:', e);
    }
  };

  // Core global collections
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [consolidatedBalance, setConsolidatedBalance] = useState<number>(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [operationTypes, setOperationTypes] = useState<OperationTypeInfo[]>([]);
  const [pendingReconciliationCount, setPendingReconciliationCount] = useState<number>(0);

  // Load initial global data ONLY when authenticated
  const loadGlobalData = useCallback(async (retryCount = 0) => {
    try {
      const [accData, catList, opList, txData] = await Promise.all([
        apiService.getAccounts(),
        apiService.getCategories(),
        apiService.getOperationTypes(),
        apiService.getTransactions({ reconciliationStatus: 'PENDENTE' })
      ]);

      setBankAccounts(accData.accounts || []);
      setConsolidatedBalance(accData.consolidatedBalance || 0);
      setCategories(catList || []);
      setOperationTypes(opList || []);
      setPendingReconciliationCount(txData.total || 0);
    } catch (err: any) {
      console.warn('[MainAppLayout] Falha ao carregar dados do sistema:', err.message || err);
      // Se falhou por inicialização do servidor, tenta novamente em 1.2 segundos
      if (retryCount < 3) {
        setTimeout(() => loadGlobalData(retryCount + 1), 1200);
      }
    }
  }, []);

  useEffect(() => {
    loadGlobalData();
  }, [loadGlobalData]);

  // Logout handler complying with requirement 5
  const handleSignOut = async () => {
    try {
      // 1. Limpar coleções em memória para garantir sigilo
      setBankAccounts([]);
      setConsolidatedBalance(0);
      setCategories([]);
      setOperationTypes([]);
      setPendingReconciliationCount(0);

      // 2. Encerrar sessão no banco de dados
      await signOut();

      // 3. Redirecionar com replace: true para impedir retorno pelo botão Voltar
      navigate('/login', { replace: true });
    } catch (err) {
      console.error('Erro ao efetuar logout:', err);
      navigate('/login', { replace: true });
    }
  };

  const handleConfirmReset = async () => {
    try {
      setIsActionLoading(true);
      await apiService.resetToBlank('Administrador');
      await loadGlobalData();
      setIsResetModalOpen(false);
      showNotification('Sistema zerado com sucesso! Pronto para importação.');
      navigate('/importar');
    } catch (err: unknown) {
      showNotification((err as Error).message || 'Erro ao zerar o sistema', 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleConfirmRestore = async () => {
    try {
      setIsActionLoading(true);
      await apiService.restoreSampleData('Administrador');
      await loadGlobalData();
      setIsRestoreModalOpen(false);
      showNotification('Dados de demonstração restaurados com sucesso!');
    } catch (err: unknown) {
      showNotification((err as Error).message || 'Erro ao restaurar dados', 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  const { isDark } = useTheme();

  return (
    <div className={`min-h-screen font-sans flex relative overflow-x-hidden transition-colors duration-200 ${
      isDark
        ? 'bg-login-modern text-slate-100 selection:bg-orange-500/30 selection:text-orange-200'
        : 'bg-modern-canvas text-slate-900 selection:bg-orange-500/20 selection:text-orange-900'
    }`}>
      {/* Sidebar Navigation */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        pendingCount={pendingReconciliationCount}
        companyProfile={companyProfile}
        userRole={profile?.role || 'ADMINISTRADOR'}
        userName={profile?.name}
        userEmail={profile?.username || profile?.email || user?.email}
        onOpenCompanySettings={() => setIsCompanyModalOpen(true)}
        onResetData={() => setIsResetModalOpen(true)}
        onRestoreSampleData={() => setIsRestoreModalOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        {/* Top Navbar */}
        <Navbar
          activeTab={activeTab}
          bankAccounts={bankAccounts}
          consolidatedBalance={consolidatedBalance}
          companyProfile={companyProfile}
          onOpenCompanySettings={() => setIsCompanyModalOpen(true)}
          onOpenImport={() => navigate('/importar')}
          onOpenNewTransaction={() => navigate('/movimentacoes')}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          pendingReconciliationCount={pendingReconciliationCount}
          onResetData={() => setIsResetModalOpen(true)}
          onRestoreSampleData={() => setIsRestoreModalOpen(true)}
          userRole={profile?.role || 'ADMINISTRADOR'}
          userName={profile?.name}
          userEmail={profile?.username || profile?.email || user?.email}
          onSignOut={handleSignOut}
        />

        {/* Dynamic Page Views */}
        <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto pb-24 lg:pb-8 relative z-10">
          {/* RBAC Access Denied Fallbacks */}
          {activeTab === 'usuarios' && profile?.role !== 'ADMINISTRADOR' && (
            <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-800 text-center max-w-md mx-auto space-y-4 my-12">
              <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Acesso restrito ao administrador</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Seu perfil atual é <strong className="text-slate-900 dark:text-slate-200">{profile?.role || 'CONSULTA'}</strong>. Solicite a um administrador o ajuste de permissão.
                </p>
              </div>
              <button
                onClick={() => navigate('/dashboard')}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer transition-colors"
              >
                Voltar ao Dashboard
              </button>
            </div>
          )}

          {activeTab === 'database' && profile?.role !== 'ADMINISTRADOR' && (
            <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-800 text-center max-w-md mx-auto space-y-4 my-12">
              <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Acesso ao banco de dados</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Seu perfil atual é <strong className="text-slate-900 dark:text-slate-200">{profile?.role || 'CONSULTA'}</strong>. Apenas administradores podem acessar este painel.
                </p>
              </div>
              <button
                onClick={() => navigate('/dashboard')}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer transition-colors"
              >
                Voltar ao Dashboard
              </button>
            </div>
          )}

          {activeTab === 'importar' && profile?.role !== 'ADMINISTRADOR' && profile?.role !== 'FINANCEIRO' && (
            <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-800 text-center max-w-md mx-auto space-y-4 my-12">
              <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Permissão insuficiente</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Seu perfil atual (<strong className="text-slate-900 dark:text-slate-200">{profile?.role}</strong>) não possui permissão para importar extratos bancários.
                </p>
              </div>
              <button
                onClick={() => navigate('/dashboard')}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer transition-colors"
              >
                Voltar ao Dashboard
              </button>
            </div>
          )}

          {/* Normal Permitted Views */}
          {activeTab === 'dashboard' && (
            <DashboardView
              bankAccounts={bankAccounts}
              onNavigateToImport={() => navigate('/importar')}
              companyProfile={companyProfile}
              userName={profile?.name || (user?.user_metadata as any)?.name}
              userRole={profile?.role || 'ADMINISTRADOR'}
            />
          )}

          {activeTab === 'saldo-consolidado' && (
            <ConsolidatedBalanceView
              bankAccounts={bankAccounts}
            />
          )}

          {activeTab === 'movimentacoes' && (
            <TransactionsView
              bankAccounts={bankAccounts}
              categories={categories}
              operationTypes={operationTypes}
              onRefreshStats={loadGlobalData}
              onNavigateToImport={() => navigate('/importar')}
            />
          )}

          {activeTab === 'importar' && (profile?.role === 'ADMINISTRADOR' || profile?.role === 'FINANCEIRO') && (
            <ImportView
              bankAccounts={bankAccounts}
              categories={categories}
              operationTypes={operationTypes}
              onImportSuccess={() => {
                loadGlobalData();
                navigate('/movimentacoes');
              }}
            />
          )}

          {activeTab === 'relatorios' && (
            <ReportsView
              bankAccounts={bankAccounts}
              categories={categories}
              operationTypes={operationTypes}
              companyProfile={companyProfile}
            />
          )}

          {activeTab === 'usuarios' && profile?.role === 'ADMINISTRADOR' && (
            <AdminUsersView />
          )}

          {activeTab === 'database' && profile?.role === 'ADMINISTRADOR' && (
            <DatabaseView
              onResetData={() => setIsResetModalOpen(true)}
              onRestoreSampleData={() => setIsRestoreModalOpen(true)}
            />
          )}

          {activeTab === 'backup' && profile?.role === 'ADMINISTRADOR' && (
            <BackupView onRefreshData={loadGlobalData} />
          )}

          {activeTab === 'backup' && profile?.role !== 'ADMINISTRADOR' && (
            <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-800 text-center max-w-md mx-auto space-y-4 my-12">
              <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Acesso restrito ao administrador</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  O módulo de backup e restauração é restrito a administradores.
                </p>
              </div>
              <button
                onClick={() => navigate('/dashboard')}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer transition-colors"
              >
                Voltar ao Dashboard
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Modal to Upload Logo and Customize Establishment Details */}
      <CompanySettingsModal
        isOpen={isCompanyModalOpen}
        onClose={() => setIsCompanyModalOpen(false)}
        companyProfile={companyProfile}
        onSaveProfile={handleSaveCompanyProfile}
      />

      {/* Confirm Reset Dialog */}
      <ConfirmDialog
        isOpen={isResetModalOpen}
        title="Zerar Sistema e Limpar Movimentações"
        description="Esta ação removerá permanentemente todas as movimentações financeiras, extratos importados e zerará os saldos das contas bancárias, deixando o sistema limpo para a importação do seu extrato real."
        details={[
          'Todas as transações cadastradas serão apagadas',
          'Saldos iniciais e atuais das contas bancárias voltarão a R$ 0,00',
          'O sistema redirecionará para a tela de importação'
        ]}
        confirmText="Sim, Zerar Sistema"
        cancelText="Cancelar"
        variant="danger"
        icon="trash"
        isLoading={isActionLoading}
        onConfirm={handleConfirmReset}
        onCancel={() => setIsResetModalOpen(false)}
      />

      {/* Confirm Restore Sample Dialog */}
      <ConfirmDialog
        isOpen={isRestoreModalOpen}
        title="Restaurar Dados Demonstrativos"
        description="Deseja restaurar as movimentações de exemplo e extratos de teste para demonstração das métricas e relatórios?"
        details={[
          'Contas bancárias padrão serão recriadas',
          'Lançamentos de teste de agosto e setembro de 2026 serão carregados'
        ]}
        confirmText="Restaurar Dados Demo"
        cancelText="Cancelar"
        variant="warning"
        icon="restore"
        isLoading={isActionLoading}
        onConfirm={handleConfirmRestore}
        onCancel={() => setIsRestoreModalOpen(false)}
      />

      {/* Notification Toast */}
      {notification && (
        <div className="fixed bottom-20 lg:bottom-6 right-3 sm:right-6 z-50 flex items-center gap-3 px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl shadow-lg">
          {notification.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          )}
          <span className="text-xs font-medium pr-2">{notification.message}</span>
          <button
            onClick={() => setNotification(null)}
            className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        pendingCount={pendingReconciliationCount}
        userRole={profile?.role || 'ADMINISTRADOR'}
      />
    </div>
  );
};
