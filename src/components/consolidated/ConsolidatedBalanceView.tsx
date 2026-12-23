import React, { useState, useEffect } from 'react';
import {
  Landmark,
  Wallet,
  TrendingUp,
  TrendingDown,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Download,
  Filter,
  RefreshCw,
  Search,
  Scale,
  Building2,
  Info,
  Moon,
  Sun,
  Sparkles
} from 'lucide-react';
import { BankAccount, Transaction } from '../../types';
import { apiService } from '../../services/api';
import { useTheme } from '../../context/ThemeContext';
import {
  calculateConsolidatedBalance,
  ConsolidatedBalanceResult,
  ConsolidatedBalanceDay
} from '../../utils/consolidatedBalance';
import { DivergenceAuditModal } from './DivergenceAuditModal';

interface ConsolidatedBalanceViewProps {
  bankAccounts: BankAccount[];
}

export const ConsolidatedBalanceView: React.FC<ConsolidatedBalanceViewProps> = ({ bankAccounts }) => {
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('');
  const [period, setPeriod] = useState<string>('todos');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [calcResult, setCalcResult] = useState<ConsolidatedBalanceResult | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Audit Modal State
  const [auditingDay, setAuditingDay] = useState<ConsolidatedBalanceDay | null>(null);

  // Global Theme Integration (Dark Executive by default, with global toggle)
  const { isDark, toggleTheme } = useTheme();

  // Formatar valores monetários BRL
  const formatCurrency = (val?: number) => {
    if (val === undefined || val === null || isNaN(val)) return 'R$ 0,00';
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(val);
  };

  // Carregar lançamentos do sistema
  const loadTransactions = async (retryCount = 0) => {
    try {
      setLoading(true);
      const res = await apiService.getTransactions({ limit: '10000' });
      setAllTransactions(res.transactions || []);
    } catch (err: any) {
      console.warn('[ConsolidatedBalanceView] Falha ao carregar lançamentos:', err.message || err);
      // Se falhou por inicialização do servidor, tenta novamente em 1.2 segundos
      if (retryCount < 3) {
        setTimeout(() => loadTransactions(retryCount + 1), 1200);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTransactions();
  }, []);

  // Recalcular saldo consolidado dinamicamente usando o motor central
  useEffect(() => {
    if (!allTransactions) return;

    let startFilter = startDate;
    let endFilter = endDate;

    if (period === 'mes-atual') {
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      startFilter = `${year}-${month}-01`;
      endFilter = `${year}-${month}-31`;
    } else if (period === 'mes-anterior') {
      const now = new Date();
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const year = prev.getFullYear();
      const month = String(prev.getMonth() + 1).padStart(2, '0');
      startFilter = `${year}-${month}-01`;
      endFilter = `${year}-${month}-31`;
    } else if (period === 'este-ano') {
      const now = new Date();
      startFilter = `${now.getFullYear()}-01-01`;
      endFilter = `${now.getFullYear()}-12-31`;
    } else if (period === 'todos') {
      startFilter = '';
      endFilter = '';
    }

    const result = calculateConsolidatedBalance(allTransactions, {
      startDate: startFilter || undefined,
      endDate: endFilter || undefined,
      bankAccountId: selectedBankAccountId || undefined
    });

    setCalcResult(result);
  }, [allTransactions, period, startDate, endDate, selectedBankAccountId]);

  // Filtragem por busca na tabela
  const displayedDays = (calcResult?.days || []).filter(day => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      day.formattedDate.toLowerCase().includes(query) ||
      day.date.toLowerCase().includes(query) ||
      formatCurrency(day.saldoAnterior).toLowerCase().includes(query) ||
      formatCurrency(day.saldoConsolidado).toLowerCase().includes(query)
    );
  });

  // Exportar dados da tabela em CSV
  const handleExportCSV = () => {
    if (!calcResult || calcResult.days.length === 0) return;

    const headers = ['Data', 'Saldo Inicial / Anterior', 'Créditos (R$)', 'Débitos (R$)', 'Saldo Consolidado (R$)', 'Auditoria Extrato'];
    const rows = calcResult.days.map(d => [
      d.formattedDate,
      d.saldoAnterior.toFixed(2),
      d.creditos.toFixed(2),
      d.debitos.toFixed(2),
      d.saldoConsolidado.toFixed(2),
      d.hasDivergence ? 'Divergência Encontrada' : (d.saldoExtratoInformado !== undefined ? 'Confirmado' : 'Sem Saldo no Extrato')
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `saldo_consolidado_${new Date().toISOString().substring(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Modern Filter Bar */}
      <div className={`p-4 rounded-2xl border shadow-xl flex flex-wrap items-center justify-between gap-4 transition-all duration-200 ${
        isDark
          ? 'bg-[#0c1017]/90 backdrop-blur-xl border-white/10 text-white shadow-black/40'
          : 'bg-white border-zinc-200/90 text-zinc-950 shadow-sm'
      }`}>
        <div className="flex flex-wrap items-center gap-3">
          {/* Bank Account Selector */}
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-colors ${
            isDark ? 'bg-white/[0.06] border-white/10 text-white' : 'bg-slate-50 border-zinc-200 text-zinc-950'
          }`}>
            <Building2 className="w-4 h-4 text-orange-500 shrink-0" />
            <select
              value={selectedBankAccountId}
              onChange={(e) => setSelectedBankAccountId(e.target.value)}
              className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
            >
              <option key="all-accounts" value="" className="bg-[#0f1422] text-white">Todas as Contas Bancárias</option>
              {bankAccounts.filter(Boolean).map((acc, index) => (
                <option
                  key={acc.id ? `acc-${acc.id}` : `acc-idx-${index}`}
                  value={acc.id || ''}
                  className="bg-[#0f1422] text-white"
                >
                  {(acc.bankName || acc.accountName || 'Conta')} - {acc.accountNumber || 'S/N'}
                </option>
              ))}
            </select>
          </div>

          {/* Period Selector */}
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-colors ${
            isDark ? 'bg-white/[0.06] border-white/10 text-white' : 'bg-slate-50 border-zinc-200 text-zinc-950'
          }`}>
            <Calendar className="w-4 h-4 text-orange-500 shrink-0" />
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
            >
              <option key="period-todos" value="todos" className="bg-[#0f1422] text-white">Todos os Períodos</option>
              <option key="period-mes-atual" value="mes-atual" className="bg-[#0f1422] text-white">Mês Atual</option>
              <option key="period-mes-anterior" value="mes-anterior" className="bg-[#0f1422] text-white">Mês Anterior</option>
              <option key="period-este-ano" value="este-ano" className="bg-[#0f1422] text-white">Este Ano</option>
              <option key="period-personalizado" value="personalizado" className="bg-[#0f1422] text-white">Personalizado</option>
            </select>
          </div>

          {/* Custom Date Pickers */}
          {period === 'personalizado' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={`text-xs font-medium px-3 py-1.5 rounded-xl border focus:outline-none focus:border-orange-500 ${
                  isDark ? 'bg-white/[0.06] border-white/10 text-white' : 'bg-slate-50 border-zinc-200 text-zinc-950'
                }`}
              />
              <span className={`text-xs font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>até</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={`text-xs font-medium px-3 py-1.5 rounded-xl border focus:outline-none focus:border-orange-500 ${
                  isDark ? 'bg-white/[0.06] border-white/10 text-white' : 'bg-slate-50 border-zinc-200 text-zinc-950'
                }`}
              />
            </div>
          )}
        </div>

        {/* Search & Actions */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className={`w-4 h-4 absolute left-3 top-2.5 ${isDark ? 'text-zinc-400' : 'text-zinc-400'}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por data ou valor..."
              className={`w-full pl-9 pr-3 py-1.5 rounded-xl border text-xs font-medium focus:outline-none focus:border-orange-500 ${
                isDark
                  ? 'bg-white/[0.06] border-white/10 text-white placeholder-zinc-500'
                  : 'bg-slate-50 border-zinc-200 text-zinc-950 placeholder-zinc-400'
              }`}
            />
          </div>

          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            className={`p-2 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 border shadow-xs ${
              isDark
                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
            }`}
            title={isDark ? 'Mudar para Tema Claro Limpo' : 'Mudar para Tema Escuro Executivo'}
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>

          <button
            onClick={loadTransactions}
            className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 shadow-2xs border ${
              isDark
                ? 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10'
                : 'bg-slate-100 hover:bg-slate-200 text-zinc-700 border-zinc-200'
            }`}
            title="Recarregar Dados"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-orange-500' : ''}`} />
          </button>

          <button
            onClick={handleExportCSV}
            className="px-3.5 py-2 bg-orange-600 hover:bg-orange-500 text-white font-semibold text-xs rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-md shadow-orange-600/30 shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Saldo Inicial do Período */}
        <div className={`p-4.5 rounded-2xl border shadow-lg transition-all ${
          isDark
            ? 'bg-gradient-to-br from-[#0c1017] to-amber-950/25 border-amber-500/25 text-white'
            : 'bg-gradient-to-br from-amber-50/80 to-white border-amber-200/90 text-amber-950'
        }`}>
          <div className="flex items-center justify-between font-semibold text-[11px] uppercase tracking-wider text-amber-400">
            <span>Saldo Inicial / Anterior</span>
            <Wallet className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl font-bold font-mono mt-2 text-amber-300">
            {formatCurrency(calcResult?.initialBalanceOfPeriod)}
          </div>
          <div className={`text-[10px] font-medium mt-0.5 ${isDark ? 'text-zinc-400' : 'text-amber-800/80'}`}>
            Herdado do acumulado anterior
          </div>
        </div>

        {/* Total Créditos */}
        <div className={`p-4.5 rounded-2xl border shadow-lg transition-all ${
          isDark
            ? 'bg-gradient-to-br from-[#0c1017] to-emerald-950/30 border-emerald-500/25 text-white'
            : 'bg-gradient-to-br from-emerald-50/80 to-white border-emerald-200/90 text-emerald-950'
        }`}>
          <div className="flex items-center justify-between font-semibold text-[11px] uppercase tracking-wider text-emerald-400">
            <span>Total Créditos (+)</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold font-mono mt-2 text-emerald-400">
            + {formatCurrency(calcResult?.totalCreditosPeriod)}
          </div>
          <div className={`text-[10px] font-medium mt-0.5 ${isDark ? 'text-zinc-400' : 'text-emerald-800/80'}`}>
            Entradas no período
          </div>
        </div>

        {/* Total Débitos */}
        <div className={`p-4.5 rounded-2xl border shadow-lg transition-all ${
          isDark
            ? 'bg-gradient-to-br from-[#0c1017] to-rose-950/30 border-rose-500/25 text-white'
            : 'bg-gradient-to-br from-rose-50/80 to-white border-rose-200/90 text-rose-950'
        }`}>
          <div className="flex items-center justify-between font-semibold text-[11px] uppercase tracking-wider text-rose-400">
            <span>Total Débitos (-)</span>
            <TrendingDown className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-xl font-bold font-mono mt-2 text-rose-400">
            - {formatCurrency(calcResult?.totalDebitosPeriod)}
          </div>
          <div className={`text-[10px] font-medium mt-0.5 ${isDark ? 'text-zinc-400' : 'text-rose-800/80'}`}>
            Saídas no período
          </div>
        </div>

        {/* Saldo Consolidado Final */}
        <div className={`p-4.5 rounded-2xl border shadow-xl transition-all ${
          (calcResult?.finalBalanceOfPeriod ?? 0) >= 0
            ? isDark
              ? 'bg-gradient-to-br from-[#0c1017] via-emerald-950/40 to-[#071811] border-emerald-400/40 text-white shadow-emerald-950/30'
              : 'bg-gradient-to-br from-emerald-50 to-teal-50 border-emerald-300 text-emerald-950'
            : isDark
              ? 'bg-gradient-to-br from-[#0c1017] via-rose-950/40 to-[#180709] border-rose-400/40 text-white shadow-rose-950/30'
              : 'bg-gradient-to-br from-rose-50 to-amber-50 border-rose-300 text-rose-950'
        }`}>
          <div className="flex items-center justify-between font-semibold text-[11px] uppercase tracking-wider">
            <span className={(calcResult?.finalBalanceOfPeriod ?? 0) >= 0 ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
              Saldo Consolidado Final
            </span>
            <Scale className={`w-4 h-4 ${
              (calcResult?.finalBalanceOfPeriod ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`} />
          </div>
          <div className={`text-xl font-black font-mono mt-2 ${
            (calcResult?.finalBalanceOfPeriod ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'
          }`}>
            {formatCurrency(calcResult?.finalBalanceOfPeriod)}
          </div>
          <div className={`text-[10px] font-medium mt-0.5 ${
            (calcResult?.finalBalanceOfPeriod ?? 0) >= 0 ? 'text-emerald-400/90' : 'text-rose-400/90'
          }`}>
            {(calcResult?.finalBalanceOfPeriod ?? 0) >= 0 ? '🟢 Caixa Saudável (Positivo)' : '🔴 Caixa em Atenção (Negativo)'}
          </div>
        </div>

        {/* Status de Auditoria */}
        <div className={`p-4.5 rounded-2xl border shadow-lg transition-all ${
          (calcResult?.divergencesCount || 0) > 0
            ? isDark
              ? 'bg-gradient-to-br from-[#0c1017] to-rose-950/30 border-rose-500/30 text-white'
              : 'bg-rose-50 border-rose-200 text-rose-950'
            : isDark
              ? 'bg-gradient-to-br from-[#0c1017] to-emerald-950/25 border-emerald-500/25 text-white'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
        }`}>
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider">
            <span className={(calcResult?.divergencesCount || 0) > 0 ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
              Auditoria Bancária
            </span>
            {(calcResult?.divergencesCount || 0) > 0 ? (
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <div className={`text-xl font-bold mt-2 ${
            (calcResult?.divergencesCount || 0) > 0 ? 'text-rose-300' : 'text-emerald-300'
          }`}>
            {(calcResult?.divergencesCount || 0) > 0 ? `${calcResult?.divergencesCount} Divergência(s)` : '100% Auditado'}
          </div>
          <div className={`text-[10px] font-medium mt-0.5 ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
            {(calcResult?.divergencesCount || 0) > 0 ? 'Atenção: verifique os dias sinalizados' : 'Saldos do extrato batendo com o cálculo'}
          </div>
        </div>
      </div>

      {/* Primary Audit Table: DATA | SALDO INICIAL/ANTERIOR | CRÉDITOS | DÉBITOS | SALDO CONSOLIDADO */}
      <div className={`rounded-2xl border shadow-2xl overflow-hidden transition-all duration-200 ${
        isDark
          ? 'bg-[#0c1017]/95 backdrop-blur-2xl border-white/10 shadow-black/50'
          : 'bg-white border-zinc-200/90 shadow-sm'
      }`}>
        <div className={`p-4.5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isDark
            ? 'bg-white/[0.02] border-white/10 text-white'
            : 'bg-zinc-50/90 border-zinc-200 text-zinc-900'
        }`}>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <h3 className={`text-sm font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-zinc-900'}`}>
                Demonstrativo do Saldo Consolidado por Dia
              </h3>
              <p className={`text-[11px] font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
                Auditoria diária cronológica calculada e cruzada com extratos oficiais
              </p>
            </div>
          </div>
          <span className={`text-xs font-mono px-3.5 py-1.5 rounded-xl border ${
            isDark
              ? 'bg-white/[0.05] border-white/10 text-zinc-300'
              : 'bg-white border-zinc-200 text-zinc-700'
          }`}>
            Total de Dias no Extrato: <strong className="text-orange-500 font-bold">{displayedDays.length}</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className={`font-bold uppercase text-[11px] tracking-wider border-b ${
              isDark
                ? 'bg-[#070a10] text-zinc-400 border-white/10'
                : 'bg-slate-100 text-zinc-700 border-zinc-300'
            }`}>
              <tr>
                <th className={`py-3.5 px-4 font-bold border-r ${isDark ? 'border-white/10 text-zinc-300' : 'border-zinc-200'}`}>Data</th>
                <th className={`py-3.5 px-4 font-bold text-right border-r ${isDark ? 'border-white/10 text-zinc-300' : 'border-zinc-200'}`}>Saldo Inicial / Anterior</th>
                <th className={`py-3.5 px-4 font-bold text-right border-r ${isDark ? 'border-white/10 text-emerald-400' : 'border-zinc-200 text-emerald-800'}`}>Créditos (Entradas)</th>
                <th className={`py-3.5 px-4 font-bold text-right border-r ${isDark ? 'border-white/10 text-rose-400' : 'border-zinc-200 text-rose-800'}`}>Débitos (Saídas)</th>
                <th className={`py-3.5 px-4 font-bold text-right border-r ${
                  isDark
                    ? 'border-white/10 text-white bg-white/[0.05] font-black'
                    : 'border-zinc-200 text-zinc-950 bg-slate-50 font-black'
                }`}>Saldo Consolidado</th>
                <th className="py-3.5 px-4 font-bold text-center">Auditoria Extrato</th>
              </tr>
            </thead>
            <tbody className={`divide-y font-medium ${
              isDark ? 'divide-white/5 text-zinc-200' : 'divide-zinc-200 text-zinc-900'
            }`}>
              {displayedDays.length === 0 ? (
                <tr>
                  <td colSpan={6} className={`p-8 text-center text-xs ${isDark ? 'text-zinc-500' : 'text-zinc-600'}`}>
                    Nenhuma movimentação ou extrato encontrado no período selecionado.
                  </td>
                </tr>
              ) : (
                displayedDays.map((day, idx) => (
                  <tr
                    key={day.date}
                    className={`transition-colors ${
                      day.hasDivergence
                        ? isDark
                          ? 'bg-rose-950/30 hover:bg-rose-950/45 border-l-4 border-l-rose-500'
                          : 'bg-rose-50/90 hover:bg-rose-100/70 border-l-4 border-l-rose-500'
                        : idx % 2 === 0
                        ? isDark
                          ? 'bg-transparent hover:bg-white/[0.04]'
                          : 'bg-white hover:bg-orange-50/30'
                        : isDark
                          ? 'bg-white/[0.015] hover:bg-white/[0.04]'
                          : 'bg-slate-50/60 hover:bg-orange-50/30'
                    }`}
                  >
                    {/* DATA */}
                    <td className={`py-3.5 px-4 font-mono font-bold border-r whitespace-nowrap ${
                      isDark ? 'text-zinc-200 border-white/10' : 'text-zinc-900 border-zinc-200/80'
                    }`}>
                      {day.formattedDate}
                    </td>

                    {/* SALDO INICIAL / ANTERIOR */}
                    <td className={`py-3.5 px-4 text-right font-mono border-r tabular-nums ${
                      isDark ? 'text-zinc-300 border-white/10' : 'text-zinc-800 border-zinc-200/80'
                    }`}>
                      {formatCurrency(day.saldoAnterior)}
                    </td>

                    {/* CRÉDITOS */}
                    <td className={`py-3.5 px-4 text-right font-mono font-bold border-r tabular-nums ${
                      isDark ? 'text-emerald-400 border-white/10' : 'text-emerald-700 border-zinc-200/80'
                    }`}>
                      {day.creditos > 0 ? `+ ${formatCurrency(day.creditos)}` : 'R$ 0,00'}
                    </td>

                    {/* DÉBITOS */}
                    <td className={`py-3.5 px-4 text-right font-mono font-bold border-r tabular-nums ${
                      isDark ? 'text-rose-400 border-white/10' : 'text-rose-700 border-zinc-200/80'
                    }`}>
                      {day.debitos > 0 ? `- ${formatCurrency(day.debitos)}` : 'R$ 0,00'}
                    </td>

                    {/* SALDO CONSOLIDADO */}
                    <td className={`py-3.5 px-4 text-right font-mono font-black border-r tabular-nums text-sm ${
                      isDark
                        ? day.saldoConsolidado >= 0
                          ? 'text-white bg-white/[0.04] border-white/10'
                          : 'text-rose-400 bg-rose-950/30 border-white/10'
                        : day.saldoConsolidado >= 0
                          ? 'text-zinc-950 bg-slate-50 border-zinc-200/80'
                          : 'text-rose-700 bg-rose-50 border-zinc-200/80'
                    }`}>
                      {formatCurrency(day.saldoConsolidado)}
                    </td>

                    {/* AUDITORIA BANCÁRIA */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      {day.hasDivergence ? (
                        <button
                          onClick={() => setAuditingDay(day)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold border transition-all cursor-pointer shadow-xs ${
                            isDark
                              ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-500/40 shadow-rose-950/40'
                              : 'bg-rose-100 hover:bg-rose-200 text-rose-800 border-rose-300'
                          }`}
                          title="Clique para auditar e verificar a origem desta divergência"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 animate-pulse" />
                          <span>Divergência ({formatCurrency(day.divergenceAmount)})</span>
                        </button>
                      ) : day.saldoExtratoInformado !== undefined ? (
                        <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold border ${
                          isDark
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        }`} title={`Saldo do Extrato: ${formatCurrency(day.saldoExtratoInformado)}`}>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>Confirmado no Extrato</span>
                        </div>
                      ) : (
                        <span className={`text-[10px] italic ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                          Saldo Contínuo Calculado
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Information Box on Calculation Rules */}
      <div className={`p-5 rounded-2xl flex items-start gap-3.5 text-xs shadow-xl border transition-all ${
        isDark
          ? 'bg-[#0c1017]/90 border-white/10 text-zinc-300 shadow-black/40'
          : 'bg-slate-50 border-zinc-200 text-zinc-600 shadow-sm'
      }`}>
        <Info className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
        <div className="space-y-1.5">
          <strong className={`block font-bold text-sm ${isDark ? 'text-white' : 'text-zinc-950'}`}>
            Entenda a Regra de Cálculo do Saldo Consolidado:
          </strong>
          <p>
            • <strong>Identificação Automática:</strong> O sistema localiza a primeira linha válida com valor informado na coluna "Saldo (R$)" do extrato como <strong>Saldo Inicial</strong>.
          </p>
          <p>
            • <strong>Cálculo Cronológico Contínuo:</strong> A cada dia, o saldo é calculado como <code className={`px-1.5 py-0.5 rounded font-mono text-[11px] ${isDark ? 'bg-white/10 text-orange-400' : 'bg-slate-200 text-zinc-900'}`}>Saldo Anterior + Créditos do Dia - Débitos do Dia</code>. O saldo não reinicia a cada dia.
          </p>
          <p>
            • <strong>Uso estrito de colunas financeiras:</strong> Apenas os valores de <em>Crédito (R$)</em> e <em>Débito (R$)</em> são processados financeiramente. A coluna <em>Dcto. Valor (R$)</em> é tratada unicamente como identificador numérico de documento.
          </p>
          <p>
            • <strong>Preservação no Filtro de Período:</strong> Ao filtrar um período específico (ex: 25/08 a 30/08), o sistema consulta o saldo acumulado de 24/08 como saldo inicial em vez de zerar o valor.
          </p>
        </div>
      </div>

      {/* DIVERGENCE AUDIT MODAL */}
      <DivergenceAuditModal
        isOpen={Boolean(auditingDay)}
        onClose={() => setAuditingDay(null)}
        day={auditingDay}
        transactions={allTransactions}
      />
    </div>
  );
};
