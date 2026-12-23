import React from 'react';
import {
  LayoutDashboard,
  Wallet,
  ArrowLeftRight,
  UploadCloud,
  FileBarChart2,
  Menu
} from 'lucide-react';
import { ActiveTab } from './Sidebar';
import { UserRole } from '../../types';

interface MobileBottomNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onToggleSidebar: () => void;
  pendingCount?: number;
  userRole?: UserRole;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  onToggleSidebar,
  pendingCount = 0,
  userRole = 'ADMINISTRADOR'
}) => {
  const canImport = userRole === 'ADMINISTRADOR' || userRole === 'FINANCEIRO';

  const items: Array<{ id: ActiveTab; label: string; icon: React.ElementType; count?: number }> = [
    { id: 'dashboard', label: 'Início', icon: LayoutDashboard },
    { id: 'saldo-consolidado', label: 'Saldos', icon: Wallet },
    { id: 'movimentacoes', label: 'Extrato', icon: ArrowLeftRight, count: pendingCount > 0 ? pendingCount : undefined },
    canImport
      ? { id: 'importar', label: 'Importar', icon: UploadCloud }
      : { id: 'relatorios', label: 'Relatórios', icon: FileBarChart2 }
  ];

  return (
    <nav
      aria-label="Navegação móvel"
      className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0f141e]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800/80 lg:hidden pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="grid grid-cols-5 h-15 max-w-lg mx-auto items-center px-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 h-full w-full transition-colors cursor-pointer relative ${
                isActive
                  ? 'text-orange-600 dark:text-orange-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.2 : 1.7} />
                {item.count !== undefined && (
                  <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[16px] h-4 bg-amber-500 text-slate-950 font-mono font-semibold text-[9px] rounded-full flex items-center justify-center tabular-nums">
                    {item.count > 99 ? '99+' : item.count}
                  </span>
                )}
              </div>
              <span className="text-[10px] leading-none whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onToggleSidebar}
          className="flex flex-col items-center justify-center gap-1 h-full w-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium transition-colors cursor-pointer"
        >
          <Menu className="w-5 h-5" strokeWidth={1.7} />
          <span className="text-[10px] leading-none whitespace-nowrap">Menu</span>
        </button>
      </div>
    </nav>
  );
};
