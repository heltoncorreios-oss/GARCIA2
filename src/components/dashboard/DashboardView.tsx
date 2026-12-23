import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Scale,
  Wallet,
  QrCode,
  CreditCard,
  Banknote,
  Receipt,
  Percent,
  Calendar,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  UploadCloud,
  Building2,
  FileText,
  Zap,
  ArrowDownLeft,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Search,
  Eye,
  EyeOff,
  PieChart as LucidePieChart
} from 'lucide-react';
import {
  ResponsiveContainer,
  Tooltip,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { BankAccount, DashboardResponse, PeriodFilter, CategoryBreakdownItem, CompanyProfile } from '../../types';
import { apiService } from '../../services/api';
import { formatCurrency, formatDateBR } from '../../utils/formatters';
import { useTheme } from '../../context/ThemeContext';

interface DashboardViewProps {
  bankAccounts: BankAccount[];
  onNavigateToImport: () => void;
  companyProfile?: CompanyProfile;
  userName?: string;
  userRole?: string;
}

const COLORS = ['#10b981', '#0ea5e9', '#6366f1', '#f59e0b', '#ec4899', '#14b8a6', '#f43f5e', '#64748b'];

const renderCategoryIcon = (name: string, type?: string) => {
  const n = name.toLowerCase();
  const baseClass = 'w-4 h-4 shrink-0';
  if (n.includes('boleto recebido') || n.includes('cobrança') || n.includes('cobranca')) {
    return <FileText className={`${baseClass} text-emerald-600 dark:text-emerald-400`} />;
  }
  if (n.includes('cartão') || n.includes('cartao') || n.includes('cielo') || n.includes('voucher') || n.includes('alelo')) {
    return <CreditCard className={`${baseClass} text-indigo-600 dark:text-indigo-400`} />;
  }
  if (n.includes('pix qr') || n.includes('qr code')) {
    return <QrCode className={`${baseClass} text-sky-600 dark:text-sky-400`} />;
  }
  if (n.includes('pix cnpj') || n.includes('cnpj')) {
    return <Building2 className={`${baseClass} text-teal-600 dark:text-teal-400`} />;
  }
  if (n.includes('transferencia') || n.includes('transferência') || n.includes('ted')) {
    return <ArrowDownLeft className={`${baseClass} text-blue-600 dark:text-blue-400`} />;
  }
  if (n.includes('rendimento') || n.includes('aplicação') || n.includes('aplicacao') || n.includes('facilcred')) {
    return <TrendingUp className={`${baseClass} text-violet-600 dark:text-violet-400`} />;
  }
  if (n.includes('pagto de boleto') || n.includes('pagamento boleto') || n.includes('boletos')) {
    return <Receipt className={`${baseClass} text-rose-600 dark:text-rose-400`} />;
  }
  if (n.includes('cheque')) {
    return <Banknote className={`${baseClass} text-amber-600 dark:text-amber-400`} />;
  }
  if (n.includes('débito automático') || n.includes('debito automatico') || n.includes('água') || n.includes('luz') || n.includes('cpfl') || n.includes('sabesp')) {
    return <Zap className={`${baseClass} text-cyan-600 dark:text-cyan-400`} />;
  }
  if (n.includes('taxa') || n.includes('tarifa')) {
    return <Percent className={`${baseClass} text-rose-600 dark:text-rose-400`} />;
  }
  if (type === 'ENTRADA') {
    return <ArrowUpRight className={`${baseClass} text-emerald-600 dark:text-emerald-400`} />;
  }
  return <ArrowDownRight className={`${baseClass} text-rose-600 dark:text-rose-400`} />;
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigateToImport,
  userName
}) => {
  const { isDark } = useTheme();
  const [period, setPeriod] = useState<PeriodFilter>('todos');
  const [selectedAccountId] = useState<string>('');
  const [customStartDate, setCustomStartDate] = useState<string>('2026-08-01');
  const [customEndDate, setCustomEndDate] = useState<string>('2026-09-06');
  const [categoryTab, setCategoryTab] = useState<'ALL' | 'ENTRADA' | 'SAIDA'>('ALL');
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(null);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [activeWindow, setActiveWindow] = useState<'ENTRADAS' | 'SAIDAS' | 'ALL'>('ALL');
  const [dateSortOrder, setDateSortOrder] = useState<'desc' | 'asc'>('desc');
  const [showPeriodTxs, setShowPeriodTxs] = useState<boolean>(false);
  const [txSearch, setTxSearch] = useState<string>('');
  const [txTypeFilter, setTxTypeFilter] = useState<'ALL' | 'ENTRADA' | 'SAIDA'>('ALL');
  const [txPage, setTxPage] = useState<number>(1);
  const TXS_PER_PAGE = 15;

  const [showCharts, setShowCharts] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('conciliacao_show_charts');
      return saved !== null ? saved === 'true' : false;
    } catch {
      return false;
    }
  });

  const handleSelectWindow = (win: 'ENTRADAS' | 'SAIDAS' | 'ALL') => {
    setActiveWindow(win);
    if (win === 'ENTRADAS') {
      setCategoryTab('ENTRADA');
      setTxTypeFilter('ENTRADA');
    } else if (win === 'SAIDAS') {
      setCategoryTab('SAIDA');
      setTxTypeFilter('SAIDA');
    } else {
      setCategoryTab('ALL');
      setTxTypeFilter('ALL');
    }
    setTxPage(1);
  };

  const toggleShowCharts = () => {
    const next = !showCharts;
    setShowCharts(next);
    try {
      localStorage.setItem('conciliacao_show_charts', String(next));
    } catch {}
  };

  const fetchDashboard = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await apiService.getDashboardData({
        period,
        startDate: period === 'personalizado' ? customStartDate : undefined,
        endDate: period === 'personalizado' ? customEndDate : undefined,
        bankAccountId: selectedAccountId || undefined,
        dateSortOrder
      });
      setData(res);
    } catch (err: unknown) {
      console.error(err);
      setError('Não foi possível carregar as informações financeiras.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, [period, selectedAccountId, customStartDate, customEndDate, dateSortOrder]);

  const metrics = data?.metrics;

  const filteredPeriodTxs = (data?.periodTransactions || []).filter((tx) => {
    if (txTypeFilter === 'ENTRADA' && tx.type !== 'ENTRADA') return false;
    if (txTypeFilter === 'SAIDA' && tx.type !== 'SAIDA') return false;
    if (txSearch) {
      const q = txSearch.toLowerCase();
      const matchDesc = (tx.description || '').toLowerCase().includes(q);
      const matchCat = (tx.categoryName || '').toLowerCase().includes(q);
      const matchOp = (tx.operationType || '').toLowerCase().includes(q);
      const matchBank = (tx.bankAccountName || '').toLowerCase().includes(q);
      if (!matchDesc && !matchCat && !matchOp && !matchBank) return false;
    }
    return true;
  });

  const totalPages = Math.ceil(filteredPeriodTxs.length / TXS_PER_PAGE) || 1;
  const paginatedTxs = filteredPeriodTxs.slice((txPage - 1) * TXS_PER_PAGE, txPage * TXS_PER_PAGE);

  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    borderColor: isDark ? '#334155' : '#e2e8f0',
    borderRadius: '10px',
    color: isDark ? '#f1f5f9' : '#0f172a',
    fontSize: '12px',
    boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.4)' : '0 4px 12px rgba(15,23,42,0.08)'
  };

  const cardSurface = 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/90 rounded-xl';

  return (
    <div className="space-y-6">
      {/* Header & Primary Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Visão geral financeira
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {userName ? `Olá, ${userName}` : 'Resumo executivo'}
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span>{dateSortOrder === 'desc' ? 'Mais recentes primeiro' : 'Mais antigos primeiro'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Period Select */}
          <div className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              aria-label="Selecionar período do relatório"
              value={period}
              onChange={(e) => setPeriod(e.target.value as PeriodFilter)}
              className="bg-transparent font-medium focus:outline-none cursor-pointer pr-1"
            >
              <option value="todos" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Todo o período</option>
              <option value="hoje" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Hoje</option>
              <option value="ontem" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Ontem</option>
              <option value="ultimos-7-dias" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Últimos 7 dias</option>
              <option value="ultimos-30-dias" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Últimos 30 dias</option>
              <option value="este-mes" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Este mês</option>
              <option value="mes-anterior" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Mês anterior</option>
              <option value="este-ano" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Este ano</option>
              <option value="personalizado" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Personalizado</option>
            </select>
          </div>

          {period === 'personalizado' && (
            <div className="flex items-center gap-1.5">
              <input
                aria-label="Data inicial"
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="h-9 text-xs px-2.5 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/40"
              />
              <span className="text-xs text-slate-400">até</span>
              <input
                aria-label="Data final"
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="h-9 text-xs px-2.5 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/40"
              />
            </div>
          )}

          {/* Sort Order Toggle */}
          <button
            type="button"
            onClick={() => setDateSortOrder(dateSortOrder === 'desc' ? 'asc' : 'desc')}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer whitespace-nowrap"
            title={dateSortOrder === 'desc' ? 'Alternar para mais antigos primeiro' : 'Alternar para mais recentes primeiro'}
          >
            {dateSortOrder === 'desc' ? (
              <ArrowDownWideNarrow className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            ) : (
              <ArrowUpNarrowWide className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            )}
            <span>{dateSortOrder === 'desc' ? 'Recentes' : 'Antigos'}</span>
          </button>

          {/* Toggle Charts */}
          <button
            type="button"
            onClick={toggleShowCharts}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showCharts
                ? 'bg-orange-50 dark:bg-orange-500/10 border-orange-200 dark:border-orange-500/30 text-orange-700 dark:text-orange-400'
                : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
            }`}
          >
            {showCharts ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>Ocultar gráficos</span>
              </>
            ) : (
              <>
                <LucidePieChart className="w-3.5 h-3.5" />
                <span>Gráficos</span>
              </>
            )}
          </button>

          {/* Refresh */}
          <button
            type="button"
            onClick={fetchDashboard}
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
            title="Atualizar dados"
            aria-label="Atualizar dados"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Blank State Onboarding Banner */}
      {metrics?.totalTransactionsCount === 0 && (
        <div className="bg-orange-50/70 dark:bg-orange-500/10 p-5 sm:p-6 rounded-xl border border-orange-200 dark:border-orange-500/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 bg-orange-600 text-white rounded-lg shrink-0">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                Pronto para importar seu primeiro extrato
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl leading-relaxed">
                Envie seu extrato bancário em OFX, CSV, Excel ou TXT. O sistema realiza a leitura, evita duplicidades automaticamente e pré-classifica receitas e despesas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateToImport}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white text-xs font-semibold rounded-lg transition-colors shrink-0 cursor-pointer whitespace-nowrap"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Importar extrato</span>
          </button>
        </div>
      )}

      {/* Segmented View Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 self-start">
          <button
            type="button"
            onClick={() => handleSelectWindow('ALL')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeWindow === 'ALL'
                ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Consolidado</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectWindow('ENTRADAS')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeWindow === 'ENTRADAS'
                ? 'bg-white dark:bg-[#111827] text-emerald-700 dark:text-emerald-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Entradas</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectWindow('SAIDAS')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeWindow === 'SAIDAS'
                ? 'bg-white dark:bg-[#111827] text-rose-700 dark:text-rose-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <TrendingDown className="w-3.5 h-3.5" />
            <span>Saídas</span>
          </button>
        </div>

        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {metrics?.totalTransactionsCount || 0} lançamentos no período
        </span>
      </div>

      {/* Primary KPI Grid */}
      {activeWindow === 'ENTRADAS' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total de entradas</span>
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400">
              {formatCurrency(metrics?.totalEntradas)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {metrics?.entradasCount || 0} créditos no período
            </div>
          </div>

          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Média diária</span>
              <Calendar className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {formatCurrency(metrics?.mediaDiariaEntradas)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Entrada média por dia
            </div>
          </div>

          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Ticket médio</span>
              <Scale className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {formatCurrency(metrics?.ticketMedioEntradas)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Média por crédito
            </div>
          </div>

          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Maior entrada</span>
              <ArrowUpRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400 truncate">
              {formatCurrency(metrics?.maiorEntrada?.amount)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 truncate" title={metrics?.maiorEntrada?.description}>
              {metrics?.maiorEntrada?.description || 'Nenhum registro'}
            </div>
          </div>
        </div>
      ) : activeWindow === 'SAIDAS' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total de saídas</span>
              <TrendingDown className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-rose-700 dark:text-rose-400">
              {formatCurrency(metrics?.totalSaidas)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {metrics?.saidasCount || 0} débitos no período
            </div>
          </div>

          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Média diária</span>
              <Calendar className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {formatCurrency(metrics?.mediaDiariaSaidas)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Desembolso médio por dia
            </div>
          </div>

          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Ticket médio</span>
              <Scale className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {formatCurrency((metrics?.totalSaidas || 0) / (metrics?.saidasCount || 1))}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Média por débito
            </div>
          </div>

          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Maior saída</span>
              <ArrowDownRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-rose-700 dark:text-rose-400 truncate">
              {formatCurrency(metrics?.maiorSaida?.amount)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 truncate" title={metrics?.maiorSaida?.description}>
              {metrics?.maiorSaida?.description || 'Nenhum registro'}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Saldo atual consolidado</span>
              <Wallet className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {formatCurrency(metrics?.currentBalance)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Caixa e bancos integrados
            </div>
          </div>

          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Entradas</span>
              <ArrowUpRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400">
              {formatCurrency(metrics?.totalEntradas)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {metrics?.entradasCount || 0} lançamentos de receita
            </div>
          </div>

          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Saídas</span>
              <ArrowDownRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight text-rose-700 dark:text-rose-400">
              {formatCurrency(metrics?.totalSaidas)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {metrics?.saidasCount || 0} lançamentos de despesa
            </div>
          </div>

          <div className={`${cardSurface} p-5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Resultado do período</span>
              <Scale className="w-4 h-4 text-slate-400" />
            </div>
            <div
              className={`mt-3 text-2xl font-mono font-semibold tabular-nums tracking-tight ${
                (metrics?.resultadoFinanceiro || 0) >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatCurrency(metrics?.resultadoFinanceiro)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {(metrics?.resultadoFinanceiro || 0) >= 0 ? 'Superávit' : 'Déficit'}
              <span aria-hidden="true" className="mx-1.5">·</span>
              {metrics?.totalTransactionsCount || 0} registros
            </div>
          </div>
        </div>
      )}

      {/* Operational Key Indicators Strip */}
      <div className={`${cardSurface} grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800`}>
        <div className="p-4 sm:px-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Média diária entradas</div>
          <div className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatCurrency(metrics?.mediaDiariaEntradas)}
          </div>
        </div>

        <div className="p-4 sm:px-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Média diária saídas</div>
          <div className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatCurrency(metrics?.mediaDiariaSaidas)}
          </div>
        </div>

        <div className="p-4 sm:px-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Ticket médio entradas</div>
          <div className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatCurrency(metrics?.ticketMedioEntradas)}
          </div>
        </div>

        <div className="p-4 sm:px-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Maiores movimentações</div>
          <div className="mt-1 flex items-center gap-3 text-xs font-mono font-semibold tabular-nums truncate">
            <span className="text-emerald-700 dark:text-emerald-400 truncate" title={metrics?.maiorEntrada?.description}>
              +{formatCurrency(metrics?.maiorEntrada?.amount)}
            </span>
            <span className="text-rose-700 dark:text-rose-400 truncate" title={metrics?.maiorSaida?.description}>
              -{formatCurrency(metrics?.maiorSaida?.amount)}
            </span>
          </div>
        </div>
      </div>

      {/* Category Breakdown */}
      <section className={`${cardSurface} p-5 space-y-5`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
              Recebimentos e operações por categoria
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Demonstrativo consolidado por boleto, cartões, PIX, tarifas e débitos automáticos.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setCategoryTab('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                categoryTab === 'ALL'
                  ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Resumo
            </button>
            <button
              type="button"
              onClick={() => setCategoryTab(categoryTab === 'ENTRADA' ? 'ALL' : 'ENTRADA')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                categoryTab === 'ENTRADA'
                  ? 'bg-white dark:bg-[#111827] text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Entradas
            </button>
            <button
              type="button"
              onClick={() => setCategoryTab(categoryTab === 'SAIDA' ? 'ALL' : 'SAIDA')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                categoryTab === 'SAIDA'
                  ? 'bg-white dark:bg-[#111827] text-rose-700 dark:text-rose-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Saídas
            </button>
          </div>
        </div>

        {(() => {
          const rawCategories = data?.categoriesBreakdown || [];
          const entradaCategories = rawCategories.filter((c) => c.type === 'ENTRADA');
          const saidaCategories = rawCategories.filter((c) => c.type === 'SAIDA');

          const totalEntradasVal = entradaCategories.reduce((sum, c) => sum + c.total, 0);
          const totalEntradasCount = entradaCategories.reduce((sum, c) => sum + c.count, 0);
          const totalSaidasVal = saidaCategories.reduce((sum, c) => sum + c.total, 0);
          const totalSaidasCount = saidaCategories.reduce((sum, c) => sum + c.count, 0);

          const renderCategoryRow = (cat: CategoryBreakdownItem) => {
            const isEntrada = cat.type === 'ENTRADA';
            const isExpanded = expandedCategoryId === cat.id;
            const hasSubs = cat.subcategories && cat.subcategories.length > 0;

            return (
              <div
                key={cat.id}
                className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 flex flex-col justify-between transition-colors hover:border-slate-300 dark:hover:border-slate-600"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {renderCategoryIcon(cat.name, cat.type)}
                      <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate" title={cat.name}>
                        {cat.name}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {cat.percentage}%
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-baseline justify-between gap-2">
                    <span
                      className={`text-base font-mono font-semibold tabular-nums tracking-tight ${
                        isEntrada
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(cat.total)}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {cat.count} {cat.count === 1 ? 'item' : 'itens'}
                    </span>
                  </div>

                  {hasSubs && !isExpanded && (
                    <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {cat.subcategories?.slice(0, 2).map((s) => s.name).join(' · ')}
                      {(cat.subcategories?.length || 0) > 2 ? ` · +${(cat.subcategories?.length || 0) - 2}` : ''}
                    </div>
                  )}
                </div>

                {hasSubs && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/60">
                    <button
                      type="button"
                      onClick={() => setExpandedCategoryId(isExpanded ? null : cat.id)}
                      className="w-full flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <span>{isExpanded ? 'Ocultar subcategorias' : 'Ver subcategorias'}</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>

                    {isExpanded && (
                      <div className="mt-2 space-y-1.5">
                        {cat.subcategories?.map((sub, sIdx) => (
                          <div
                            key={sIdx}
                            className="flex items-center justify-between text-[11px] gap-2"
                          >
                            <span className="text-slate-500 dark:text-slate-400 truncate">{sub.name}</span>
                            <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200 shrink-0">
                              {formatCurrency(sub.total)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          };

          if (rawCategories.length === 0) {
            return (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
                Nenhuma categoria encontrada para o período selecionado.
              </div>
            );
          }

          return (
            <div className="space-y-4">
              {/* Clickable Totals */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setCategoryTab(categoryTab === 'ENTRADA' ? 'ALL' : 'ENTRADA')}
                  className={`p-4 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    categoryTab === 'ENTRADA'
                      ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/40'
                      : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/60 hover:border-emerald-300 dark:hover:border-emerald-500/40'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Recebimentos (Entradas)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {entradaCategories.length} categorias · {totalEntradasCount} lançamentos
                    </div>
                  </div>
                  <div className="text-base font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                    {formatCurrency(totalEntradasVal)}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCategoryTab(categoryTab === 'SAIDA' ? 'ALL' : 'SAIDA')}
                  className={`p-4 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    categoryTab === 'SAIDA'
                      ? 'bg-rose-50/70 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/40'
                      : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/60 hover:border-rose-300 dark:hover:border-rose-500/40'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Operações (Saídas)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {saidaCategories.length} categorias · {totalSaidasCount} lançamentos
                    </div>
                  </div>
                  <div className="text-base font-mono font-semibold tabular-nums text-rose-700 dark:text-rose-400 shrink-0">
                    {formatCurrency(totalSaidasVal)}
                  </div>
                </button>
              </div>

              {categoryTab === 'ALL' && (
                <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                  Clique em Entradas ou Saídas acima para expandir o detalhamento por categoria.
                </p>
              )}

              {categoryTab === 'ENTRADA' && (
                entradaCategories.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Nenhuma categoria de entrada registrada.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {entradaCategories.map(renderCategoryRow)}
                  </div>
                )
              )}

              {categoryTab === 'SAIDA' && (
                saidaCategories.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Nenhuma categoria de saída registrada.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {saidaCategories.map(renderCategoryRow)}
                  </div>
                )
              )}
            </div>
          );
        })()}
      </section>

      {/* Period Transactions Table */}
      <section className={`${cardSurface} overflow-hidden`}>
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
              Lançamentos do período
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {filteredPeriodTxs.length} registros · {dateSortOrder === 'desc' ? 'Mais recentes primeiro' : 'Mais antigos primeiro'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowPeriodTxs((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
          >
            {showPeriodTxs ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>Ocultar tabela</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span>Visualizar ({filteredPeriodTxs.length})</span>
              </>
            )}
          </button>
        </div>

        {showPeriodTxs && (
          <div>
            {/* Filters */}
            <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar histórico, categoria ou banco..."
                  value={txSearch}
                  onChange={(e) => {
                    setTxSearch(e.target.value);
                    setTxPage(1);
                  }}
                  className="w-full h-9 pl-9 pr-3 bg-white dark:bg-[#111827] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 self-start sm:self-auto">
                {(['ALL', 'ENTRADA', 'SAIDA'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTxTypeFilter(t);
                      setTxPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      txTypeFilter === t
                        ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {t === 'ALL' ? 'Todos' : t === 'ENTRADA' ? 'Entradas' : 'Saídas'}
                  </button>
                ))}
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 font-medium border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4">Data</th>
                    <th className="py-2.5 px-4">Descrição</th>
                    <th className="py-2.5 px-4">Categoria</th>
                    <th className="py-2.5 px-4">Operação</th>
                    <th className="py-2.5 px-4">Conta</th>
                    <th className="py-2.5 px-4 text-right">Valor</th>
                    <th className="py-2.5 px-4 text-right">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {paginatedTxs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 px-4 text-center text-slate-500 dark:text-slate-400">
                        Nenhum lançamento encontrado com os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    paginatedTxs.map((tx) => {
                      const isCredit = tx.type === 'ENTRADA';
                      return (
                        <tr
                          key={tx.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {formatDateBR(tx.date)}
                          </td>
                          <td className="py-2.5 px-4 max-w-[280px]">
                            <div className="font-medium text-slate-900 dark:text-slate-100 truncate" title={tx.description}>
                              {tx.description}
                            </div>
                            {tx.documentNumber && (
                              <div className="text-[11px] text-slate-400 font-mono">
                                Doc. {tx.documentNumber}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {tx.categoryName || 'Geral'}
                          </td>
                          <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {tx.operationType || 'Outros'}
                          </td>
                          <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {tx.bankAccountName || '—'}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                              isCredit
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {isCredit ? '+' : '-'}{formatCurrency(tx.amount)}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            {tx.reconciliationStatus === 'DUPLICADO' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="w-3 h-3" />
                                Duplicado
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="tabular-nums">
                  {(txPage - 1) * TXS_PER_PAGE + 1}–{Math.min(txPage * TXS_PER_PAGE, filteredPeriodTxs.length)} de {filteredPeriodTxs.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={txPage <= 1}
                    onClick={() => setTxPage(txPage - 1)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors font-medium cursor-pointer disabled:cursor-not-allowed"
                  >
                    Anterior
                  </button>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {txPage}/{totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={txPage >= totalPages}
                    onClick={() => setTxPage(txPage + 1)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors font-medium cursor-pointer disabled:cursor-not-allowed"
                  >
                    Próxima
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Optional Distribution Charts */}
      {showCharts && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className={`${cardSurface} p-5`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Receitas por tipo de operação
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
              Participação de PIX, cartões e depósitos
            </p>
            <div className="h-64 flex flex-col md:flex-row items-center justify-center gap-4">
              {data?.receiptsByOperation && data.receiptsByOperation.length > 0 ? (
                <>
                  <div className="w-full md:w-1/2 h-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.receiptsByOperation}
                          dataKey="total"
                          nameKey="operationType"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={80}
                          paddingAngle={2}
                          stroke="none"
                        >
                          {data.receiptsByOperation.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(val: number | string | Array<number | string> | undefined) => {
                            const num = typeof val === 'number' ? val : Number(val) || 0;
                            return [formatCurrency(num), 'Total'];
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="w-full md:w-1/2 space-y-2 overflow-y-auto max-h-56 pr-1">
                    {data.receiptsByOperation.map((op, idx) => (
                      <div key={op.operationType} className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                          />
                          <span className="text-slate-700 dark:text-slate-300 truncate">{op.operationType}</span>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatCurrency(op.total)}
                          </span>
                          <span className="text-[11px] text-slate-400 ml-1.5">
                            {op.percentage}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-500 dark:text-slate-400">Nenhuma receita registrada.</div>
              )}
            </div>
          </div>

          <div className={`${cardSurface} p-5`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Despesas por categoria
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
              Fornecedores, folha, energia, tributos e manutenção
            </p>
            <div className="h-64 flex flex-col md:flex-row items-center justify-center gap-4">
              {data?.expensesByCategory && data.expensesByCategory.length > 0 ? (
                <>
                  <div className="w-full md:w-1/2 h-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.expensesByCategory}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={80}
                          paddingAngle={2}
                          stroke="none"
                        >
                          {data.expensesByCategory.map((entry, index) => (
                            <Cell
                              key={`cat-cell-${index}`}
                              fill={entry.color || COLORS[index % COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(val: number | string | Array<number | string> | undefined) => {
                            const num = typeof val === 'number' ? val : Number(val) || 0;
                            return [formatCurrency(num), 'Gasto'];
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="w-full md:w-1/2 space-y-2 overflow-y-auto max-h-56 pr-1">
                    {data.expensesByCategory.map((cat, idx) => (
                      <div key={cat.name} className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color || COLORS[idx % COLORS.length] }}
                          />
                          <span className="text-slate-700 dark:text-slate-300 truncate">{cat.name}</span>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatCurrency(cat.value)}
                          </span>
                          <span className="text-[11px] text-slate-400 ml-1.5">
                            {cat.percentage}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-500 dark:text-slate-400">Nenhuma despesa registrada.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
