import React from 'react';
import {
  X,
  Camera,
  Trash2,
  RotateCcw,
  ChevronDown,
  Users,
  Database,
  ShieldCheck,
  LayoutDashboard,
  Wallet,
  ArrowLeftRight,
  UploadCloud,
  FileBarChart2,
  Settings,
  LogOut
} from 'lucide-react';
import { CompanyProfile, UserRole } from '../../types';

export type ActiveTab =
  | 'dashboard'
  | 'saldo-consolidado'
  | 'movimentacoes'
  | 'importar'
  | 'relatorios'
  | 'usuarios'
  | 'database'
  | 'backup';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  isOpen: boolean;
  onClose: () => void;
  pendingCount?: number;
  duplicateCount?: number;
  companyProfile?: CompanyProfile;
  userRole?: UserRole;
  userName?: string;
  userEmail?: string;
  onOpenCompanySettings?: () => void;
  onResetData?: () => void;
  onRestoreSampleData?: () => void;
  onSignOut?: () => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  ADMINISTRADOR: 'Administrador',
  FINANCEIRO: 'Financeiro',
  OPERADOR: 'Operador',
  CONSULTA: 'Consulta'
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  isOpen,
  onClose,
  pendingCount = 0,
  companyProfile,
  userRole = 'ADMINISTRADOR',
  userName,
  userEmail,
  onOpenCompanySettings,
  onResetData,
  onRestoreSampleData,
  onSignOut
}) => {
  const operationalItems = [
    { id: 'dashboard' as ActiveTab, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'saldo-consolidado' as ActiveTab, label: 'Saldo Consolidado', icon: Wallet },
    {
      id: 'movimentacoes' as ActiveTab,
      label: 'Movimentações',
      icon: ArrowLeftRight,
      count: pendingCount > 0 ? pendingCount : undefined
    },
    {
      id: 'importar' as ActiveTab,
      label: 'Importar Extrato',
      icon: UploadCloud,
      roles: ['ADMINISTRADOR', 'FINANCEIRO'] as UserRole[]
    },
    { id: 'relatorios' as ActiveTab, label: 'Relatórios', icon: FileBarChart2 }
  ].filter((item) => !item.roles || (item.roles as string[]).includes(userRole));

  const adminSubItems = [
    { id: 'usuarios' as ActiveTab, label: 'Usuários e Convites', icon: Users },
    { id: 'database' as ActiveTab, label: 'Banco de Dados', icon: Database },
    { id: 'backup' as ActiveTab, label: 'Backup e Restauração', icon: ShieldCheck }
  ].filter(() => userRole === 'ADMINISTRADOR');

  const isAdminActive = ['usuarios', 'database', 'backup'].includes(activeTab);
  const [isAdminOpen, setIsAdminOpen] = React.useState<boolean>(isAdminActive);

  React.useEffect(() => {
    if (isAdminActive) setIsAdminOpen(true);
  }, [isAdminActive]);

  const userInitial = (userName || userEmail || 'U').trim().charAt(0).toUpperCase();

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px] z-40 lg:hidden transition-opacity duration-200"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-white dark:bg-[#0f141e] text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800/80 flex flex-col transition-transform duration-200 ease-out lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 lg:z-40 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand / Company Switcher */}
        <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
          {companyProfile && (
            <button
              type="button"
              onClick={onOpenCompanySettings}
              className="flex items-center gap-3 py-1.5 px-1.5 -mx-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/60 cursor-pointer group transition-colors min-w-0 flex-1 text-left"
              title="Alterar logotipo e dados da empresa"
            >
              <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-orange-600 text-white flex items-center justify-center overflow-hidden shrink-0">
                {companyProfile.logoUrl ? (
                  <img
                    src={companyProfile.logoUrl}
                    alt={companyProfile.name || 'Logotipo da empresa'}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Camera className="w-4 h-4 opacity-90 group-hover:scale-105 transition-transform" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-tight">
                  {companyProfile.name || 'Supermercado Central'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
                  {companyProfile.subtitle || 'Gestão Financeira'}
                </div>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Fechar menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Primary Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div className="space-y-1">
            <div className="px-2.5 mb-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Menu principal
            </div>
            {operationalItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors duration-150 cursor-pointer ${
                    isActive
                      ? 'bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? 'text-orange-600 dark:text-orange-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                      strokeWidth={isActive ? 2.2 : 1.8}
                    />
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                  </span>

                  {item.count !== undefined && (
                    <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                      {item.count > 99 ? '99+' : item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Administration Group */}
          {adminSubItems.length > 0 && (
            <div className="space-y-1 pt-4 border-t border-slate-200 dark:border-slate-800/80">
              <button
                type="button"
                onClick={() => setIsAdminOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors duration-150 cursor-pointer ${
                  isAdminActive
                    ? 'text-slate-900 dark:text-slate-100 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Settings className="w-4 h-4 shrink-0 text-slate-400 dark:text-slate-500" strokeWidth={1.8} />
                  <span className="truncate whitespace-nowrap">Administração</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 shrink-0 ${
                    isAdminOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isAdminOpen && (
                <div className="pl-3 space-y-0.5 pt-0.5">
                  {adminSubItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectTab(item.id);
                          onClose();
                        }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors duration-150 cursor-pointer ${
                          isActive
                            ? 'bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        <Icon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-orange-600 dark:text-orange-400' : 'text-slate-400 dark:text-slate-500'
                          }`}
                          strokeWidth={1.8}
                        />
                        <span className="truncate whitespace-nowrap">{item.label}</span>
                      </button>
                    );
                  })}

                  {(onResetData || onRestoreSampleData) && (
                    <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800/70 space-y-0.5">
                      {onRestoreSampleData && (
                        <button
                          type="button"
                          onClick={() => {
                            onRestoreSampleData();
                            onClose();
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200 transition-colors cursor-pointer"
                          title="Restaurar movimentações de demonstração"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate whitespace-nowrap">Restaurar dados demo</span>
                        </button>
                      )}
                      {onResetData && (
                        <button
                          type="button"
                          onClick={() => {
                            onResetData();
                            onClose();
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Limpar todas as movimentações para importar extrato real"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate whitespace-nowrap">Zerar sistema</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </nav>

        {/* Footer: User summary & Sign out */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 space-y-1.5 shrink-0">
          {userEmail && (
            <div className="flex items-center gap-2.5 px-2 py-1.5">
              <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center shrink-0">
                {userInitial}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-tight">
                  {userName || userEmail}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
                  {ROLE_LABELS[userRole] || userRole}
                  <span aria-hidden="true" className="mx-1">·</span>
                  <span>{userEmail}</span>
                </div>
              </div>
            </div>
          )}

          {onSignOut && (
            <button
              id="btn-sidebar-signout"
              type="button"
              onClick={() => {
                onSignOut();
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-600 dark:text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-400 transition-colors cursor-pointer"
              title="Encerrar sessão com segurança"
            >
              <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.8} />
              <span className="truncate whitespace-nowrap">Sair do sistema</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
};
