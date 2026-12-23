import React from 'react';
import {
  Plus,
  Menu,
  LogOut,
  Sun,
  Moon
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { BankAccount, CompanyProfile, UserRole } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { ActiveTab } from './Sidebar';

interface NavbarProps {
  activeTab?: ActiveTab;
  bankAccounts: BankAccount[];
  consolidatedBalance: number;
  companyProfile: CompanyProfile;
  onOpenCompanySettings: () => void;
  onOpenImport: () => void;
  onOpenNewTransaction: () => void;
  onToggleSidebar: () => void;
  pendingReconciliationCount: number;
  onResetData?: () => void;
  onRestoreSampleData?: () => void;
  userRole?: UserRole;
  userName?: string;
  userEmail?: string;
  onSignOut?: () => void;
}

const TAB_TITLES: Record<ActiveTab, string> = {
  dashboard: 'Dashboard',
  'saldo-consolidado': 'Saldo Consolidado',
  movimentacoes: 'Movimentações',
  importar: 'Importar Extrato',
  relatorios: 'Relatórios',
  usuarios: 'Usuários e Convites',
  database: 'Banco de Dados',
  backup: 'Backup e Restauração'
};

export const Navbar: React.FC<NavbarProps> = ({
  activeTab = 'dashboard',
  consolidatedBalance,
  onOpenNewTransaction,
  onToggleSidebar,
  pendingReconciliationCount,
  userRole = 'ADMINISTRADOR',
  onSignOut
}) => {
  const { isDark, toggleTheme } = useTheme();
  const isPositive = consolidatedBalance >= 0;

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/90 dark:bg-[#0f141e]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80 transition-colors duration-200">
      <div className="h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        {/* Left: Mobile toggle + current section title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Abrir menu lateral"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <h1 className="text-[15px] sm:text-base font-semibold text-slate-900 dark:text-slate-100 tracking-tight truncate whitespace-nowrap">
              {TAB_TITLES[activeTab] || 'Dashboard'}
            </h1>
          </div>
        </div>

        {/* Right: Calm balance readout + theme toggle + primary CTA + sign out */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Quiet inline balance & pending summary */}
          <div className="hidden md:flex items-center gap-3 pr-3 border-r border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Saldo</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  isPositive
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatCurrency(consolidatedBalance)}
              </span>
            </div>

            {pendingReconciliationCount > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span className="text-amber-700 dark:text-amber-400 font-medium whitespace-nowrap tabular-nums">
                  {pendingReconciliationCount} {pendingReconciliationCount === 1 ? 'pendente' : 'pendentes'}
                </span>
              </>
            )}
          </div>

          {/* Mobile compact balance */}
          <div className="md:hidden text-right whitespace-nowrap pr-1">
            <span
              className={`text-xs font-mono tabular-nums font-semibold ${
                isPositive
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatCurrency(consolidatedBalance)}
            </span>
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            id="btn-global-theme-toggle"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 transition-colors cursor-pointer shrink-0"
            title={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
            aria-label={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>

          {/* Primary Action */}
          {userRole !== 'CONSULTA' && (
            <button
              type="button"
              onClick={onOpenNewTransaction}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Novo lançamento manual"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
              <span className="hidden sm:inline">Novo Lançamento</span>
            </button>
          )}

          {/* Sign Out */}
          {onSignOut && (
            <button
              type="button"
              id="btn-navbar-signout"
              onClick={onSignOut}
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
              title="Encerrar sessão"
              aria-label="Sair"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
