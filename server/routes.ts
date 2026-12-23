import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import { db } from './db';
import {
  parseOFX,
  parseCSVWithMapping,
  parseXLSXWithMapping,
  parsePDF,
  parseGenericUnstructuredText,
  getSampleStatement,
  analyzeTabularData,
  splitCsvRow,
  detectDelimiter,
  normalizeStatementLines,
  RawParsedTransaction
} from './importers/bankStatementParsers';
import { ColumnMapping, ImportPreviewItem, StatementFileType } from '../src/types';
import { calculateConsolidatedBalance } from '../src/utils/consolidatedBalance';
import { runFinancialUnitTests } from './financialTests';
import { getSupabaseClient, isSupabaseConfigured, resetSupabaseClient, diagnoseSupabaseConnection } from './supabaseService';
import { getSqliteDatabaseInfo, getSqliteDbPath, saveAppSetting, getAppSetting } from './sqliteService';
import {
  getAuthDbMode,
  needsInitialSetup,
  listDbUsers,
  createDbUser,
  authenticateDbUser,
  createSession,
  validateSession,
  revokeSession,
  updateDbUserStatus,
  updateDbUserRole,
  updateDbUserPassword,
  changeOwnDbUserPassword
} from './localAuth';
import {
  getInvites,
  createInvite,
  verifyInviteCode,
  revokeInvite,
  addAuditLog,
  getAuditLogs
} from './userManagement';

export const apiRouter = Router();

// Configuração pública de autenticação (informa apenas modo e se precisa criar o primeiro admin)
apiRouter.get('/auth/config', async (req: Request, res: Response) => {
  try {
    const setupRequired = await needsInitialSetup();
    res.json({
      authMode: getAuthDbMode(),
      needsSetup: setupRequired
    });
  } catch (err: any) {
    console.error('[Auth] Erro ao verificar configuração:', err);
    res.status(503).json({
      authMode: getAuthDbMode(),
      needsSetup: false,
      error: 'Banco de dados de autenticação indisponível no momento.'
    });
  }
});

// Endpoint público para obter perfil cadastral da empresa (usado na tela de login)
apiRouter.get('/company-profile', (req: Request, res: Response) => {
  try {
    const raw = getAppSetting('company_profile');
    if (raw) {
      return res.json({ profile: JSON.parse(raw) });
    }
  } catch (e) {
    console.warn('Erro ao ler company_profile:', e);
  }
  res.json({ profile: null });
});

function sanitizeSupabaseUrl(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim().replace(/^["']|["']$/g, '').replace(/[\r\n]/g, '').replace(/\/$/, '');
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol === 'https:') {
      return parsed.origin;
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
      process.env.NODE_ENV !== 'production'
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

// Criação do primeiro administrador (funciona apenas enquanto não existir nenhum usuário no banco)
apiRouter.post('/auth/setup', async (req: Request, res: Response) => {
  try {
    const setupAllowed = await needsInitialSetup();
    if (!setupAllowed) {
      return res.status(403).json({
        error: 'A configuração inicial já foi concluída. Utilize seu usuário e senha para entrar.'
      });
    }

    const { username, name, password } = req.body || {};
    const created = await createDbUser({
      username,
      name: name || 'Administrador Master',
      password,
      role: 'ADMINISTRADOR',
      status: 'ATIVO'
    });

    if (!created.success || !created.profile) {
      return res.status(400).json({ error: created.error || 'Não foi possível criar o administrador.' });
    }

    const token = await createSession(created.profile.id);
    await addAuditLog({
      user: created.profile.username || created.profile.email,
      userName: created.profile.name,
      action: 'SETUP_ADMIN_INICIAL',
      description: `Administrador inicial ${created.profile.username} criado no banco (${getAuthDbMode()}).`,
      entityType: 'USER',
      entityId: created.profile.id
    });

    res.status(201).json({
      success: true,
      token,
      profile: created.profile,
      user: { id: created.profile.id, username: created.profile.username, email: created.profile.email, name: created.profile.name }
    });
  } catch (err: unknown) {
    console.error('[Auth] Erro no setup inicial:', err);
    res.status(500).json({ error: 'Erro ao criar administrador inicial no banco de dados.' });
  }
});

// Login com usuário e senha validados no banco de dados (MySQL Hostinger ou SQLite)
apiRouter.post('/auth/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body || {};
    const result = await authenticateDbUser(username, password, req.ip || 'unknown');
    if (!result.success || !result.profile || !result.token) {
      return res.status(result.statusCode || 401).json({ error: result.error || 'Usuário ou senha inválidos.' });
    }

    await addAuditLog({
      user: result.profile.username || result.profile.email,
      userName: result.profile.name,
      action: 'LOGIN',
      description: `${result.profile.name} (${result.profile.username}) entrou no sistema.`,
      entityType: 'USER',
      entityId: result.profile.id
    });

    res.json({
      success: true,
      token: result.token,
      profile: result.profile,
      user: { id: result.profile.id, username: result.profile.username, email: result.profile.email, name: result.profile.name }
    });
  } catch (err: unknown) {
    console.error('[Auth] Erro no login:', err);
    res.status(500).json({ error: 'Erro ao validar login no banco de dados.' });
  }
});

// Encerrar sessão (revoga o token no banco)
apiRouter.post('/auth/logout', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.replace('Bearer ', '').trim();
      await revokeSession(token);
    }
    res.json({ success: true });
  } catch {
    res.json({ success: true });
  }
});

// Validação pública de código de convite para tela de cadastro
apiRouter.post('/auth/verify-invite', async (req: Request, res: Response) => {
  try {
    const { code } = req.body;
    const result = await verifyInviteCode(code);
    if (!result.valid) {
      return res.status(400).json({ valid: false, error: result.error });
    }
    res.json({
      valid: true,
      invite: {
        code: result.invite!.code,
        role: result.invite!.role,
        expiresAt: result.invite!.expiresAt
      }
    });
  } catch (err: unknown) {
    res.status(500).json({ valid: false, error: 'Erro ao validar código de convite.' });
  }
});

// Cadastro controlado por convite (cria login e senha diretamente no banco)
apiRouter.post('/auth/register-profile', async (req: Request, res: Response) => {
  try {
    const { username, name, email, password, inviteCode } = req.body || {};
    const targetUsername = username || email;
    if (!targetUsername || !name || !password || !inviteCode) {
      return res.status(400).json({ error: 'Usuário, nome, senha e código de convite são obrigatórios.' });
    }

    const inviteCheck = await verifyInviteCode(inviteCode);
    if (!inviteCheck.valid || !inviteCheck.invite) {
      return res.status(400).json({ error: inviteCheck.error || 'Código de convite inválido ou expirado.' });
    }

    const invite = inviteCheck.invite;
    const initialStatus = invite.autoActivate === false ? 'PENDENTE' : 'ATIVO';

    const created = await createDbUser({
      username: targetUsername,
      name,
      email: email || targetUsername,
      password,
      role: invite.role || 'CONSULTA',
      status: initialStatus,
      inviteCode: invite.code,
      invitedBy: invite.createdBy
    });

    if (!created.success || !created.profile) {
      return res.status(400).json({ error: created.error || 'Não foi possível concluir o cadastro.' });
    }

    // Marcar convite como utilizado no histórico local
    await revokeInvite(invite.id, created.profile.username || created.profile.email).catch(() => {});

    const token = initialStatus === 'ATIVO' ? await createSession(created.profile.id) : null;

    await addAuditLog({
      user: created.profile.username || created.profile.email,
      userName: created.profile.name,
      action: 'NOVO_CADASTRO',
      description: `Novo usuário ${created.profile.name} (${created.profile.username}) cadastrado via convite ${invite.code}.`,
      entityType: 'USER',
      entityId: created.profile.id
    });

    res.status(201).json({
      success: true,
      token,
      profile: created.profile,
      user: { id: created.profile.id, username: created.profile.username, email: created.profile.email, name: created.profile.name }
    });
  } catch (err: unknown) {
    console.error('[Auth] Erro no cadastro por convite:', err);
    res.status(500).json({ error: 'Erro ao registrar usuário.' });
  }
});

// Middleware to ensure Supabase is loaded and synced before any API request
apiRouter.use(async (req: Request, res: Response, next) => {
  if (
    req.path.startsWith('/auth') ||
    req.path.startsWith('/supabase') ||
    req.path.startsWith('/sqlite') ||
    req.path.startsWith('/health')
  ) {
    return next();
  }
  try {
    await db.ensureSupabaseReady();
  } catch (err) {
    console.error('Supabase middleware error:', err);
  }
  next();
});

// Middleware de Proteção de Autenticação e Controle de Perfis/Permissões (Banco Hostinger MySQL / SQLite)
apiRouter.use(async (req: Request, res: Response, next) => {
  const publicPaths = [
    '/auth/config',
    '/auth/setup',
    '/auth/login',
    '/auth/logout',
    '/auth/verify-invite',
    '/auth/register-profile',
    '/health'
  ];
  if (publicPaths.includes(req.path) || (req.path === '/company-profile' && req.method === 'GET')) {
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Acesso não autorizado. Faça login para acessar os dados financeiros.'
    });
  }

  const token = authHeader.replace('Bearer ', '').trim();

  try {
    const profile = await validateSession(token);
    if (!profile) {
      return res.status(401).json({
        error: 'Sessão expirada ou inválida. Faça login novamente.'
      });
    }

    (req as any).user = {
      id: profile.id,
      username: profile.username,
      email: profile.email,
      name: profile.name
    };
    (req as any).userProfile = profile;

    if (profile.status === 'BLOQUEADO') {
      return res.status(403).json({
        error: 'Acesso bloqueado. Seu usuário foi desativado pelo administrador.',
        code: 'USER_BLOCKED'
      });
    }

    if (profile.status === 'PENDENTE' && req.path !== '/auth/me') {
      return res.status(403).json({
        error: 'Cadastro pendente de aprovação. Aguarde a liberação de acesso pelo administrador.',
        code: 'USER_PENDING'
      });
    }

    const isAdminOnlyPath =
      req.path.startsWith('/admin') ||
      req.path.startsWith('/backup') ||
      req.path === '/reset-data' ||
      req.path === '/restore-sample-data' ||
      req.path === '/sqlite/download' ||
      req.path === '/supabase/configure' ||
      req.path === '/supabase/diagnose' ||
      req.path === '/supabase/sync-now' ||
      (req.path === '/company-profile' && req.method !== 'GET');

    if (isAdminOnlyPath && profile.role !== 'ADMINISTRADOR') {
      return res.status(403).json({
        error: 'Acesso não autorizado. Recurso exclusivo para Administradores.',
        code: 'FORBIDDEN_ROLE'
      });
    }

    if (req.path.startsWith('/import') && profile.role !== 'ADMINISTRADOR' && profile.role !== 'FINANCEIRO') {
      return res.status(403).json({
        error: 'Operação de importação não permitida para o seu perfil de acesso.',
        code: 'FORBIDDEN_ROLE'
      });
    }

    if (profile.role === 'CONSULTA' && ['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
      if (!req.path.startsWith('/auth')) {
        return res.status(403).json({
          error: 'Perfil de Consulta possui acesso somente para leitura.',
          code: 'READ_ONLY_PROFILE'
        });
      }
    }

    next();
  } catch (err) {
    console.error('[Auth] Falha ao validar sessão:', err);
    return res.status(503).json({
      error: 'Falha ao validar sessão no banco de dados.'
    });
  }
});

// ===================== ROTAS PROTEGIDAS DE CONFIGURAÇÃO & ADMIN =====================

// Salvar dados cadastrais da empresa (somente ADMINISTRADOR)
apiRouter.post('/company-profile', (req: Request, res: Response) => {
  try {
    const profile = req.body?.profile || req.body;
    if (profile && typeof profile === 'object') {
      saveAppSetting('company_profile', JSON.stringify(profile));
      return res.json({ success: true, profile });
    }
    res.status(400).json({ success: false, error: 'Perfil inválido' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: 'Erro ao salvar perfil da empresa.' });
  }
});

// Alterar a própria senha (usuário autenticado)
apiRouter.post('/auth/change-password', async (req: Request, res: Response) => {
  try {
    const currentUser = (req as any).userProfile;
    const { currentPassword, newPassword } = req.body || {};
    const result = await changeOwnDbUserPassword(currentUser.id, currentPassword, newPassword);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    res.json({ success: true, message: 'Senha alterada com sucesso.' });
  } catch {
    res.status(500).json({ error: 'Erro ao alterar senha.' });
  }
});

// Diagnóstico completo do Supabase (somente ADMINISTRADOR)
apiRouter.get('/supabase/diagnose', async (req: Request, res: Response) => {
  try {
    const diag = await diagnoseSupabaseConnection();
    res.json(diag);
  } catch (err: any) {
    res.status(500).json({ error: 'Erro ao realizar diagnóstico.' });
  }
});

// Status de conexão com o Supabase (autenticado; detalhes completos apenas para ADMINISTRADOR)
apiRouter.get('/supabase/status', async (req: Request, res: Response) => {
  const isAdmin = (req as any).userProfile?.role === 'ADMINISTRADOR';
  const diag = await diagnoseSupabaseConnection();
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const dbUrl = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL || '';

  res.json({
    configured: diag.urlConfigured && diag.keyConfigured,
    connected: diag.connected,
    tablesReady: diag.transactionsAccessible,
    rlsBlocked: !diag.insertPermitted,
    supabaseUrl: url ? url.replace(/https:\/\/(.*?)\.supabase\.co/, 'https://[PROJECT_ID].supabase.co') : '',
    hasAnonKey: Boolean(anonKey),
    hasServiceRoleKey: Boolean(serviceRoleKey),
    hasDatabaseUrl: Boolean(dbUrl),
    errorCategory: isAdmin ? diag.errorCategory : undefined,
    error: isAdmin ? diag.detailedError : undefined,
    baseDataInitAllowed: diag.baseDataInitAllowed,
    baseDataInitReason: isAdmin ? diag.baseDataInitReason : undefined,
    diagnostic: isAdmin ? diag : undefined
  });
});

// Forçar sincronização imediata do banco local para o Supabase (somente ADMINISTRADOR)
apiRouter.post('/supabase/sync-now', async (req: Request, res: Response) => {
  try {
    if (!isSupabaseConfigured()) {
      return res.status(400).json({ success: false, error: 'Supabase não está configurado com URL e chave.' });
    }
    const success = await db.syncAllToSupabase();
    if (success) {
      res.json({ success: true, message: 'Todos os dados foram sincronizados com sucesso no Supabase!' });
    } else {
      res.status(500).json({
        success: false,
        error: 'Erro na sincronização de dados. Verifique as políticas RLS ou a Service Role Key no Supabase.'
      });
    }
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: 'Erro ao sincronizar dados com o Supabase.' });
  }
});

// Configurar credenciais do Supabase dinamicamente (somente ADMINISTRADOR; persiste no SQLite sem gravar .env em produção)
apiRouter.post('/supabase/configure', async (req: Request, res: Response) => {
  try {
    const { supabaseUrl, supabaseAnonKey, supabaseServiceRoleKey } = req.body || {};
    if (!supabaseUrl || !supabaseAnonKey || typeof supabaseUrl !== 'string' || typeof supabaseAnonKey !== 'string') {
      return res.status(400).json({ error: 'URL e Anon Key do Supabase são obrigatórias.' });
    }

    const cleanUrl = sanitizeSupabaseUrl(supabaseUrl);
    if (!cleanUrl) {
      return res.status(400).json({ error: 'URL do Supabase inválida. Utilize uma URL https:// válida.' });
    }

    const cleanAnon = supabaseAnonKey.trim().replace(/^["']|["']$/g, '').replace(/[\r\n]/g, '');
    const cleanService = typeof supabaseServiceRoleKey === 'string'
      ? supabaseServiceRoleKey.trim().replace(/^["']|["']$/g, '').replace(/[\r\n]/g, '')
      : '';

    if (!cleanAnon || /[\r\n\0]/.test(cleanAnon) || /[\r\n\0]/.test(cleanService)) {
      return res.status(400).json({ error: 'Chaves do Supabase contêm caracteres inválidos.' });
    }

    process.env.SUPABASE_URL = cleanUrl;
    process.env.VITE_SUPABASE_URL = cleanUrl;
    process.env.SUPABASE_ANON_KEY = cleanAnon;
    process.env.VITE_SUPABASE_ANON_KEY = cleanAnon;
    if (cleanService) {
      process.env.SUPABASE_SERVICE_ROLE_KEY = cleanService;
    }

    // Persistir no SQLite local para garantir persistência após reinicialização
    try {
      saveAppSetting('SUPABASE_URL', cleanUrl);
      saveAppSetting('SUPABASE_ANON_KEY', cleanAnon);
      if (cleanService) {
        saveAppSetting('SUPABASE_SERVICE_ROLE_KEY', cleanService);
      }
    } catch (err) {
      console.error('[SQLite] Erro ao salvar configurações no SQLite:', err);
    }

    // Só grava arquivo .env se explicitamente habilitado em ambiente local controlado
    if (process.env.ALLOW_ENV_FILE_WRITE === 'true') {
      const envPath = path.join(process.cwd(), '.env');
      let envContent = '';
      try {
        if (fs.existsSync(envPath)) {
          envContent = fs.readFileSync(envPath, 'utf8');
        }
      } catch {}

      const updateEnvVar = (content: string, key: string, val: string) => {
        const safeVal = JSON.stringify(val);
        const regex = new RegExp(`^${key}=.*`, 'm');
        if (regex.test(content)) {
          return content.replace(regex, `${key}=${safeVal}`);
        }
        return content + `\n${key}=${safeVal}\n`;
      };

      envContent = updateEnvVar(envContent, 'SUPABASE_URL', cleanUrl);
      envContent = updateEnvVar(envContent, 'SUPABASE_ANON_KEY', cleanAnon);
      if (cleanService) {
        envContent = updateEnvVar(envContent, 'SUPABASE_SERVICE_ROLE_KEY', cleanService);
      }
      fs.writeFileSync(envPath, envContent, { encoding: 'utf8', mode: 0o600 });
    }

    resetSupabaseClient();
    const client = getSupabaseClient();
    let connected = false;
    let errorMsg = null;
    if (client) {
      const { error } = await client.from('bank_accounts').select('id').limit(1);
      if (!error || error.code === 'PGRST116' || error.message.includes('relation')) {
        connected = true;
      } else {
        errorMsg = error.message;
      }
    }

    res.json({ success: true, connected, error: errorMsg });
  } catch (err: any) {
    res.status(500).json({ error: 'Erro ao salvar configuração do Supabase.' });
  }
});

// Status do banco SQLite local (autenticado; oculta caminho absoluto para não-administradores)
apiRouter.get('/sqlite/status', (req: Request, res: Response) => {
  try {
    const isAdmin = (req as any).userProfile?.role === 'ADMINISTRADOR';
    const info = getSqliteDatabaseInfo();
    res.json({
      success: true,
      engine: 'SQLite (Node.js native DatabaseSync)',
      status: 'ONLINE',
      sizeBytes: info.sizeBytes,
      sizeFormatted: info.sizeFormatted,
      tables: info.tables,
      path: isAdmin ? path.basename(info.path) : undefined
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: 'Erro ao verificar status do banco de dados.'
    });
  }
});

// Download do arquivo de banco de dados SQLite (exclusivo ADMINISTRADOR)
apiRouter.get('/sqlite/download', (req: Request, res: Response) => {
  try {
    const dbPath = getSqliteDbPath();
    if (!fs.existsSync(dbPath)) {
      return res.status(404).json({ error: 'Arquivo do banco SQLite não encontrado.' });
    }
    const filename = path.basename(dbPath).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/vnd.sqlite3');
    res.setHeader('Cache-Control', 'no-store');
    const stream = fs.createReadStream(dbPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Erro ao ler o arquivo do banco de dados.' });
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  } catch (err: any) {
    res.status(500).json({ error: 'Erro ao exportar banco de dados SQLite.' });
  }
});

// Perfil do usuário autenticado atual
apiRouter.get('/auth/me', (req: Request, res: Response) => {
  res.json({
    user: (req as any).user,
    profile: (req as any).userProfile
  });
});

// ===================== ADMINISTRAÇÃO: USUÁRIOS, CONVITES E AUDITORIA =====================
apiRouter.get('/admin/users', async (req: Request, res: Response) => {
  try {
    const users = await listDbUsers();
    res.json({ users, authMode: getAuthDbMode() });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Erro ao listar usuários do banco de dados.' });
  }
});

apiRouter.post('/admin/users', async (req: Request, res: Response) => {
  try {
    const { username, name, email, password, role } = req.body || {};
    const adminProfile = (req as any).userProfile;
    const created = await createDbUser({
      username,
      name,
      email,
      password,
      role: role || 'CONSULTA',
      status: 'ATIVO',
      invitedBy: adminProfile?.username || adminProfile?.email || 'admin'
    });
    if (!created.success || !created.profile) {
      return res.status(400).json({ error: created.error });
    }
    await addAuditLog({
      user: adminProfile?.username || adminProfile?.email || 'admin',
      userName: adminProfile?.name,
      action: 'USUARIO_CRIADO',
      description: `Administrador criou o usuário ${created.profile.name} (${created.profile.username}) com perfil ${created.profile.role}.`,
      entityType: 'USER',
      entityId: created.profile.id
    });
    res.status(201).json({ success: true, profile: created.profile });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Erro ao criar usuário no banco de dados.' });
  }
});

apiRouter.post('/admin/users/:id/password', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { password } = req.body || {};
    const adminProfile = (req as any).userProfile;
    const result = await updateDbUserPassword(id, password, id !== adminProfile?.id);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    await addAuditLog({
      user: adminProfile?.username || adminProfile?.email || 'admin',
      userName: adminProfile?.name,
      action: 'SENHA_REDEFINIDA',
      description: `Administrador redefiniu a senha do usuário ID ${id}.`,
      entityType: 'USER',
      entityId: id
    });
    res.json({ success: true, message: 'Senha atualizada com sucesso.' });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Erro ao redefinir senha.' });
  }
});

apiRouter.post('/admin/users/:id/status', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const adminUser = (req as any).userProfile?.username || (req as any).userProfile?.email || 'admin';
    const result = await updateDbUserStatus(id, status);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    await addAuditLog({
      user: adminUser,
      action: 'STATUS_ALTERADO',
      description: `Status do usuário ${result.profile?.username || id} alterado para ${status}.`,
      entityType: 'USER',
      entityId: id
    });
    res.json({ success: true, profile: result.profile });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Erro ao atualizar status do usuário.' });
  }
});

apiRouter.post('/admin/users/:id/role', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { role } = req.body;
    const adminUser = (req as any).userProfile?.username || (req as any).userProfile?.email || 'admin';
    const result = await updateDbUserRole(id, role);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    await addAuditLog({
      user: adminUser,
      action: 'PERFIL_ALTERADO',
      description: `Perfil do usuário ${result.profile?.username || id} alterado para ${role}.`,
      entityType: 'USER',
      entityId: id
    });
    res.json({ success: true, profile: result.profile });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Erro ao atualizar perfil do usuário.' });
  }
});

apiRouter.get('/admin/invites', async (req: Request, res: Response) => {
  try {
    const invites = await getInvites();
    res.json({ invites });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/admin/invites', async (req: Request, res: Response) => {
  try {
    const { role, expirationDays, customCode, recipientEmail, autoActivate, notes } = req.body;
    const adminEmail = (req as any).userProfile?.email || (req as any).user?.email || 'admin@supermercado.com';
    const invite = await createInvite(
      adminEmail,
      role || 'CONSULTA',
      Number(expirationDays) || 7,
      customCode,
      recipientEmail,
      autoActivate !== false,
      notes
    );
    res.json({ success: true, invite });
  } catch (err: unknown) {
    console.error('[API] Erro ao gerar convite:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/admin/invites/:id/revoke', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const adminEmail = (req as any).userProfile?.email || 'admin@supermercado.com';
    const result = await revokeInvite(id, adminEmail);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    res.json({ success: true, message: 'Convite revogado com sucesso.' });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get('/admin/audit-logs', async (req: Request, res: Response) => {
  try {
    const limit = Number(req.query.limit) || 100;
    const logs = await getAuditLogs(limit);
    res.json({ logs });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ===================== BANK ACCOUNTS =====================
apiRouter.get('/accounts', (req: Request, res: Response) => {
  const accounts = db.getBankAccounts();
  const consolidatedBalance = accounts
    .filter(a => a.isActive)
    .reduce((sum, a) => sum + (a.currentBalance || 0), 0);
  res.json({ accounts, consolidatedBalance });
});

apiRouter.post('/accounts', (req: Request, res: Response) => {
  try {
    const {
      bankCode,
      bankName,
      accountName,
      agency,
      accountNumber,
      accountType,
      initialBalance,
      initialBalanceDate,
      color,
      userName
    } = req.body;

    if (!bankName || !accountName || !accountNumber) {
      return res.status(400).json({ error: 'Banco, nome da conta e número são obrigatórios.' });
    }

    const account = db.createBankAccount(
      {
        bankCode: bankCode || '000',
        bankName,
        accountName,
        agency: agency || '0001',
        accountNumber,
        accountType: accountType || 'CORRENTE',
        initialBalance: parseFloat(initialBalance) || 0,
        initialBalanceDate: initialBalanceDate || new Date().toISOString().substring(0, 10),
        isActive: true,
        color: color || '#10b981'
      },
      userName || 'Administrador'
    );

    res.status(201).json({ account });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.put('/accounts/:id', (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    const { userName, ...updates } = req.body;
    const updated = db.updateBankAccount(id, updates, userName || 'Administrador');
    if (!updated) return res.status(404).json({ error: 'Conta não encontrada.' });
    res.json({ account: updated });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ===================== CATEGORIES & OPERATIONS =====================
apiRouter.get('/categories', (req: Request, res: Response) => {
  res.json({ categories: db.getCategories() });
});

apiRouter.post('/categories', (req: Request, res: Response) => {
  try {
    const { name, type, subcategories, userName } = req.body;
    if (!name || !type) return res.status(400).json({ error: 'Nome e tipo são obrigatórios.' });
    const cat = db.createCategory(name, type, subcategories || [], userName || 'Administrador');
    res.status(201).json({ category: cat });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get('/operation-types', (req: Request, res: Response) => {
  res.json({ operationTypes: db.getOperationTypes() });
});

// ===================== CLASSIFICATION RULES =====================
apiRouter.get('/rules', (req: Request, res: Response) => {
  res.json({ rules: db.getClassificationRules() });
});

apiRouter.post('/rules/test', (req: Request, res: Response) => {
  const { description, type } = req.body;
  if (!description) return res.status(400).json({ error: 'Descrição é obrigatória' });
  const result = db.classifyDescription(description, (type as 'ENTRADA' | 'SAIDA') || 'ENTRADA');
  res.json({ result });
});

apiRouter.post('/rules', (req: Request, res: Response) => {
  try {
    const { keyword, operationType, categoryId, categoryName, subcategoryId, subcategoryName, confidence, priority, allowMultipleSameDay, userName } = req.body;
    if (!keyword || !operationType) {
      return res.status(400).json({ error: 'Palavra-chave e tipo de operação são obrigatórios.' });
    }
    const rule = db.createClassificationRule(
      {
        keyword,
        operationType,
        categoryId,
        categoryName,
        subcategoryId,
        subcategoryName,
        confidence: confidence || 'ALTA',
        priority: parseInt(priority, 10) || 10,
        allowMultipleSameDay: Boolean(allowMultipleSameDay),
        isActive: true
      },
      userName || 'Administrador'
    );
    res.status(201).json({ rule });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/rules/allow-duplicate', (req: Request, res: Response) => {
  try {
    const { keyword, operationType, categoryId, categoryName, userName } = req.body;
    if (!keyword) {
      return res.status(400).json({ error: 'Palavra-chave é obrigatória.' });
    }
    const rule = db.allowDuplicateForKeyword(
      keyword,
      operationType || 'Boleto pago',
      categoryId,
      categoryName,
      userName || 'Administrador'
    );
    res.status(201).json({ success: true, rule });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/rules/apply-to-existing', (req: Request, res: Response) => {
  try {
    const { userName } = req.body || {};
    const result = db.applyRulesToAllExistingUncategorized(userName || 'Administrador');
    res.json({ success: true, ...result });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.delete('/rules/:id', (req: Request, res: Response) => {
  const success = db.deleteClassificationRule(req.params.id, (req.query.user as string) || 'Administrador');
  if (!success) return res.status(404).json({ error: 'Regra não encontrada.' });
  res.json({ success: true });
});

// ===================== TRANSACTIONS =====================
apiRouter.get('/transactions', (req: Request, res: Response) => {
  const {
    startDate,
    endDate,
    bankAccountId,
    type,
    categoryId,
    operationType,
    reconciliationStatus,
    search
  } = req.query;

  const transactions = db.getTransactions({
    startDate: startDate as string,
    endDate: endDate as string,
    bankAccountId: bankAccountId as string,
    type: type as 'ENTRADA' | 'SAIDA',
    categoryId: categoryId as string,
    operationType: operationType as string,
    reconciliationStatus: reconciliationStatus as string,
    search: search as string
  });

  res.json({ transactions, total: transactions.length });
});

apiRouter.post('/transactions', (req: Request, res: Response) => {
  try {
    const {
      bankAccountId,
      date,
      competenceDate,
      description,
      amount,
      type,
      categoryId,
      categoryName,
      subcategoryId,
      subcategoryName,
      operationType,
      observation,
      userName
    } = req.body;

    if (!bankAccountId || !date || !description || !amount || !type) {
      return res.status(400).json({ error: 'Conta, data, descrição, valor e tipo são obrigatórios.' });
    }

    const userProfile = (req as any).userProfile;
    const authorName = userProfile?.name || userName || 'Financeiro';

    const tx = db.createTransaction(
      {
        bankAccountId,
        date,
        competenceDate: competenceDate || date,
        description,
        amount: Math.abs(parseFloat(amount)),
        type,
        categoryId,
        categoryName,
        subcategoryId,
        subcategoryName,
        operationType: operationType || 'OUTRAS',
        observation,
        origin: 'MANUAL',
        reconciliationStatus: 'CONCILIADO',
        responsibleUser: authorName
      },
      authorName
    );

    addAuditLog({
      user: userProfile?.email || 'sistema',
      userName: authorName,
      action: 'CRIAR_LANCAMENTO',
      description: `${authorName} criou um lançamento de R$ ${tx.amount.toFixed(2)} (${tx.description}).`,
      entityType: 'TRANSACTION',
      entityId: tx.id
    });

    res.status(201).json({ transaction: tx });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.put('/transactions/:id', (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    const { userName, ...updates } = req.body;
    const userProfile = (req as any).userProfile;
    const authorName = userProfile?.name || userName || 'Financeiro';
    const updated = db.updateTransaction(id, updates, authorName);
    if (!updated) return res.status(404).json({ error: 'Transação não encontrada.' });

    addAuditLog({
      user: userProfile?.email || 'sistema',
      userName: authorName,
      action: 'EDITAR_LANCAMENTO',
      description: `${authorName} editou o lançamento ${updated.description}.`,
      entityType: 'TRANSACTION',
      entityId: updated.id
    });

    res.json({ transaction: updated });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/transactions/batch-categorize', (req: Request, res: Response) => {
  try {
    const {
      transactionIds,
      categoryId,
      categoryName,
      subcategoryId,
      subcategoryName,
      operationType,
      createRule,
      ruleKeyword,
      applyToAllSimilar,
      allowMultipleSameDay,
      userName
    } = req.body || {};

    if (!Array.isArray(transactionIds) || transactionIds.length === 0) {
      return res.status(400).json({ error: 'Nenhum ID de transação fornecido.' });
    }
    if (!operationType && !categoryId) {
      return res.status(400).json({ error: 'Informe a categoria ou o tipo de operação.' });
    }

    const result = db.batchCategorizeTransactions(
      transactionIds,
      {
        categoryId,
        categoryName,
        subcategoryId,
        subcategoryName,
        operationType,
        createRule,
        ruleKeyword,
        applyToAllSimilar,
        allowMultipleSameDay
      },
      userName || 'Financeiro'
    );

    res.json({ success: true, ...result });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/transactions/batch-reconcile', (req: Request, res: Response) => {
  try {
    const { transactionIds, reconciliationStatus, userName } = req.body || {};
    if (!Array.isArray(transactionIds) || transactionIds.length === 0) {
      return res.status(400).json({ error: 'Nenhum ID de transação fornecido.' });
    }
    const updatedCount = db.batchUpdateReconciliationStatus(
      transactionIds,
      reconciliationStatus || 'CONCILIADO',
      userName || 'Financeiro'
    );
    res.json({ success: true, updatedCount });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.delete('/transactions/:id', (req: Request, res: Response) => {
  const userProfile = (req as any).userProfile;
  const authorName = userProfile?.name || (req.query.user as string) || 'Financeiro';
  const success = db.deleteTransaction(req.params.id, authorName);
  if (!success) return res.status(404).json({ error: 'Transação não encontrada.' });

  addAuditLog({
    user: userProfile?.email || 'sistema',
    userName: authorName,
    action: 'EXCLUIR_LANCAMENTO',
    description: `${authorName} excluiu o lançamento ID ${req.params.id}.`,
    entityType: 'TRANSACTION',
    entityId: req.params.id
  });

  res.json({ success: true });
});

// ===================== IMPORT & CONCILIAÇÃO =====================

// 1. Analyze File Structure (Automatic Detection & Column Mapping Suggestion)
apiRouter.post('/import/analyze', async (req: Request, res: Response) => {
  try {
    const { fileContent, fileBase64, fileName, fileType, bankAccountId } = req.body || {};

    const detectedType = ((fileType || 'OFX') as string).toUpperCase() as StatementFileType;
    const account = bankAccountId ? db.getBankAccountById(bankAccountId) : undefined;
    const templates = db.getMappingTemplates() || [];

    const textContent = fileContent || (fileBase64 ? Buffer.from(fileBase64, 'base64').toString('utf-8') : '');

    // Find saved template matching bank code or name
    let matchingTemplate = templates.find(t => {
      if (!account || !t || !t.bankNameOrCode) return false;
      const tCodeLower = String(t.bankNameOrCode).toLowerCase();
      const bankCodeMatch = account.bankCode && account.bankCode === t.bankNameOrCode;
      const bankIdMatch = account.id === t.bankNameOrCode;
      const bankNameMatch = account.bankName && account.bankName.toLowerCase().includes(tCodeLower);
      const isBankMatch = Boolean(bankCodeMatch || bankIdMatch || bankNameMatch);
      return isBankMatch && (t.fileType === detectedType || detectedType === 'TXT' || detectedType === 'CSV');
    });

    if (detectedType === 'OFX') {
      const parsedRows = parseOFX(textContent || '');
      return res.json({
        fileType: 'OFX',
        canDirectPreview: true,
        totalLinesDetected: parsedRows.length,
        message: 'Formato OFX detectado com sucesso. Estrutura padronizada dispensando mapeamento de colunas.'
      });
    }

    if (detectedType === 'PDF') {
      if (!fileBase64) {
        return res.status(400).json({ error: 'Conteúdo binário do PDF não fornecido.' });
      }
      const buffer = Buffer.from(fileBase64, 'base64');
      const pdfResult = await parsePDF(buffer);

      return res.json({
        fileType: 'PDF',
        canDirectPreview: pdfResult.success,
        totalLinesDetected: pdfResult.transactions.length,
        extractedTextPreview: pdfResult.textPreview,
        warning: pdfResult.warning,
        message: pdfResult.success
          ? `${pdfResult.transactions.length} lançamentos encontrados no arquivo PDF.`
          : pdfResult.warning
      });
    }

    if (detectedType === 'XLSX') {
      let stringRows: string[][] = [];
      if (fileBase64) {
        if (typeof fileBase64 !== 'string' || fileBase64.length > 8 * 1024 * 1024) {
          return res.status(413).json({ error: 'Arquivo XLSX excede o limite máximo permitido (6 MB).' });
        }
        const buffer = Buffer.from(fileBase64, 'base64');
        const workbook = XLSX.read(buffer, { type: 'buffer', sheetRows: 20000 });
        const firstSheetName = workbook.SheetNames && workbook.SheetNames.length > 0 ? workbook.SheetNames[0] : null;
        if (firstSheetName && workbook.Sheets[firstSheetName]) {
          const worksheet = workbook.Sheets[firstSheetName];
          const rawRows: unknown[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false, defval: '' });
          stringRows = rawRows.map(r => (r || []).map(c => String(c || '').trim()));
        }
      } else if (textContent) {
        const rawLines = normalizeStatementLines(textContent);
        const delimiter = detectDelimiter(rawLines);
        stringRows = rawLines.map((l: string) => splitCsvRow(l, delimiter));
      }

      const analysis = analyzeTabularData(stringRows, 'XLSX', ';');
      return res.json({
        fileType: 'XLSX',
        canDirectPreview: analysis.autoConfidence === 'ALTA' && !matchingTemplate,
        analysis,
        matchingSavedTemplate: matchingTemplate
      });
    }

    // CSV or TXT
    const rawLines = normalizeStatementLines(textContent);
    const delimiter = detectDelimiter(rawLines);
    const allRows = rawLines.map((l: string) => splitCsvRow(l, delimiter));
    const analysis = analyzeTabularData(allRows, detectedType === 'TXT' ? 'TXT' : 'CSV', delimiter);

    return res.json({
      fileType: detectedType === 'TXT' ? 'TXT' : 'CSV',
      canDirectPreview: analysis.autoConfidence === 'ALTA' && !matchingTemplate,
      analysis,
      matchingSavedTemplate: matchingTemplate
    });
  } catch (err: unknown) {
    console.error('Error analyzing import:', err);
    res.status(500).json({ error: (err as Error).message || 'Erro ao analisar extrato.' });
  }
});

// 2. Generate Import Preview (with Classification, Reconciliation, Duplication Alerts)
apiRouter.post('/import/preview', async (req: Request, res: Response) => {
  try {
    const { fileContent, fileBase64, fileName, fileType, bankAccountId, customMapping } = req.body;

    let finalBankAccountId = bankAccountId;
    if (!finalBankAccountId) {
      const accounts = db.getBankAccounts();
      if (accounts.length > 0) {
        finalBankAccountId = accounts[0].id;
      } else {
        const newAcc = db.createBankAccount({
          accountName: 'Conta Principal',
          bankName: 'Banco Genérico',
          bankCode: '000',
          agency: '',
          accountNumber: '',
          accountType: 'CORRENTE',
          initialBalance: 0,
          initialBalanceDate: new Date().toISOString().substring(0, 10),
          isActive: true
        }, 'Sistema');
        finalBankAccountId = newAcc.id;
      }
    }

    let parsedRows: RawParsedTransaction[] = [];
    let extractedBalance: any = {};
    const typeUpper = ((fileType || 'OFX') as string).toUpperCase() as StatementFileType;

    if (typeUpper === 'OFX') {
      const ofxRes = parseOFX(fileContent || '');
      parsedRows = ofxRes;
      extractedBalance = ofxRes.extractedBalance || {};
    } else if (typeUpper === 'CSV' || typeUpper === 'TXT') {
      const parsed = parseCSVWithMapping(fileContent || '', customMapping as ColumnMapping | undefined);
      parsedRows = parsed.transactions;
      extractedBalance = parsed.extractedBalance || {};
    } else if (typeUpper === 'XLSX') {
      if (fileBase64) {
        const buffer = Buffer.from(fileBase64, 'base64');
        const parsed = parseXLSXWithMapping(buffer, customMapping as ColumnMapping | undefined);
        parsedRows = parsed.transactions;
        extractedBalance = parsed.extractedBalance || {};
      } else if (fileContent) {
        const parsed = parseCSVWithMapping(fileContent, customMapping as ColumnMapping | undefined);
        parsedRows = parsed.transactions;
        extractedBalance = parsed.extractedBalance || {};
      }
    } else if (typeUpper === 'PDF') {
      if (!fileBase64) {
        return res.status(400).json({ error: 'Arquivo PDF não fornecido.' });
      }
      const buffer = Buffer.from(fileBase64, 'base64');
      const pdfResult = await parsePDF(buffer);
      if (pdfResult.transactions.length > 0) {
        parsedRows = pdfResult.transactions;
        extractedBalance = pdfResult.extractedBalance || {};
      } else if (!pdfResult.success) {
        return res.status(422).json({
          error: pdfResult.warning || 'Não foi possível extrair lançamentos estruturados deste arquivo PDF com segurança técnica.',
          textPreview: pdfResult.textPreview,
          isPdfError: true
        });
      }
    }

    // MULTI-STAGE SMART FALLBACK PARSING ENGINE
    // If primary parser returned 0 rows, run fallback passes sequentially
    if (parsedRows.length === 0 && fileContent && (fileContent.includes('<OFX') || fileContent.includes('<STMTTRN'))) {
      const ofxRes = parseOFX(fileContent);
      if (ofxRes.length > 0) {
        parsedRows = ofxRes;
        extractedBalance = ofxRes.extractedBalance || extractedBalance;
      }
    }

    if (parsedRows.length === 0 && fileContent && fileContent.trim().length > 0) {
      const csvRes = parseCSVWithMapping(fileContent);
      if (csvRes.transactions.length > 0) {
        parsedRows = csvRes.transactions;
        extractedBalance = csvRes.extractedBalance || extractedBalance;
      }
    }

    if (parsedRows.length === 0 && fileBase64) {
      try {
        const buffer = Buffer.from(fileBase64, 'base64');
        const parsed = parseXLSXWithMapping(buffer);
        if (parsed.transactions.length > 0) {
          parsedRows = parsed.transactions;
          extractedBalance = parsed.extractedBalance || extractedBalance;
        }
      } catch {
        // ignore
      }
    }

    if (parsedRows.length === 0 && fileContent && fileContent.trim().length > 0) {
      const genericRes = parseGenericUnstructuredText(fileContent);
      if (genericRes.transactions.length > 0) {
        parsedRows = genericRes.transactions;
        extractedBalance = genericRes.extractedBalance || extractedBalance;
      }
    }

    if (parsedRows.length === 0) {
      return res.status(400).json({
        error: 'Nenhum lançamento válido foi identificado no arquivo. Verifique se o formato do extrato corresponde a OFX, CSV, XLSX, TXT ou PDF legível, ou utilize o mapeamento manual de colunas.'
      });
    }

    const preview = db.processImportPreview(parsedRows, finalBankAccountId, extractedBalance, fileName);
    res.json({ preview, fileName, fileType: typeUpper, extractedBalance: preview.extractedBalance, assignedBankAccountId: finalBankAccountId });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// 3. Confirm Import
apiRouter.post('/import/confirm', (req: Request, res: Response) => {
  try {
    const { items, bankAccountId, fileName, fileType, userName, fileSize, extractedBalance } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Nenhum item selecionado para importação.' });
    }

    let finalBankAccountId = bankAccountId;
    if (!finalBankAccountId) {
      const accounts = db.getBankAccounts();
      if (accounts.length > 0) {
        finalBankAccountId = accounts[0].id;
      } else {
        const newAcc = db.createBankAccount({
          accountName: 'Conta Principal',
          bankName: 'Banco Genérico',
          bankCode: '000',
          agency: '',
          accountNumber: '',
          accountType: 'CORRENTE',
          initialBalance: 0,
          initialBalanceDate: new Date().toISOString().substring(0, 10),
          isActive: true
        }, 'Sistema');
        finalBankAccountId = newAcc.id;
      }
    }

    const userProfile = (req as any).userProfile;
    const authorName = userProfile?.name || userName || 'Financeiro Supermercado';

    const result = db.confirmImport(
      items as ImportPreviewItem[],
      finalBankAccountId,
      fileName || 'extrato_importado.ofx',
      (fileType || 'OFX') as StatementFileType,
      authorName,
      fileSize,
      extractedBalance
    );

    addAuditLog({
      user: userProfile?.email || 'sistema',
      userName: authorName,
      action: 'IMPORTAR_EXTRATO',
      description: `${authorName} importou o extrato ${fileName || 'extrato'} com ${result.count} lançamentos conciliados.`,
      entityType: 'BANK_STATEMENT',
      entityId: result.statementId
    });

    res.json({
      success: true,
      importedCount: result.count,
      statementId: result.statementId,
      message: `${result.count} lançamentos foram importados e integrados com sucesso!`
    });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ===================== BANK MAPPING TEMPLATES =====================
apiRouter.get('/mapping-templates', (req: Request, res: Response) => {
  res.json({ templates: db.getMappingTemplates() });
});

apiRouter.post('/mapping-templates', (req: Request, res: Response) => {
  try {
    const { bankNameOrCode, templateName, fileType, mapping } = req.body;
    if (!bankNameOrCode || !templateName || !mapping) {
      return res.status(400).json({ error: 'Campos de modelo de mapeamento incompletos.' });
    }
    const template = db.saveMappingTemplate(
      { bankNameOrCode, templateName, fileType: fileType || 'CSV', mapping },
      (req.query.user as string) || 'Financeiro'
    );
    res.json({ template });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.delete('/mapping-templates/:id', (req: Request, res: Response) => {
  const success = db.deleteMappingTemplate(req.params.id);
  res.json({ success });
});

// ===================== BANK STATEMENTS HISTORY & REVERSION =====================
apiRouter.get('/statements', (req: Request, res: Response) => {
  res.json({ statements: db.getBankStatements() });
});

apiRouter.get('/statements/:id', (req: Request, res: Response) => {
  const statementData = db.getBankStatementById(req.params.id);
  if (!statementData) {
    return res.status(404).json({ error: 'Extrato não encontrado.' });
  }
  res.json(statementData);
});

apiRouter.delete('/statements/:id', (req: Request, res: Response) => {
  const success = db.deleteBankStatement(req.params.id, (req.query.user as string) || 'Financeiro');
  if (!success) {
    return res.status(404).json({ error: 'Extrato não encontrado para exclusão.' });
  }
  res.json({ success, message: 'Extrato e todos os seus lançamentos importados foram revertidos com sucesso.' });
});

// Reconcile batch
apiRouter.post('/reconciliation/batch', (req: Request, res: Response) => {
  try {
    const { transactionIds, action, reconciliationStatus, userName } = req.body || {};
    if (!Array.isArray(transactionIds) || transactionIds.length === 0) {
      return res.status(400).json({ error: 'Nenhum ID de transação fornecido.' });
    }

    let status = 'PENDENTE';
    if (action === 'CONCILIAR' || action === 'CONCILIADO' || reconciliationStatus === 'CONCILIADO') {
      status = 'CONCILIADO';
    } else if (action === 'SUSPEITO' || reconciliationStatus === 'SUSPEITO') {
      status = 'SUSPEITO';
    }

    const updatedCount = db.batchUpdateReconciliationStatus(transactionIds, status, userName || 'Financeiro');
    res.json({ success: true, updatedCount });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ===================== DASHBOARD & DAILY MOVEMENT =====================
apiRouter.get('/dashboard', (req: Request, res: Response) => {
  const { period, startDate, endDate, bankAccountId, dateSortOrder } = req.query;
  const data = db.getDashboardData(
    period as string,
    startDate as string,
    endDate as string,
    bankAccountId as string,
    (dateSortOrder === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc'
  );
  res.json(data);
});

apiRouter.get('/daily-movement', (req: Request, res: Response) => {
  const { date, bankAccountId } = req.query;
  const targetDate = (date as string) || new Date().toISOString().substring(0, 10);
  const data = db.getDailyMovement(targetDate, bankAccountId as string);
  res.json(data);
});

apiRouter.get('/consolidated-balance', (req: Request, res: Response) => {
  const { startDate, endDate, bankAccountId } = req.query;
  const allTxs = db.getTransactions({});
  const result = calculateConsolidatedBalance(allTxs, {
    startDate: startDate as string,
    endDate: endDate as string,
    bankAccountId: bankAccountId as string
  });
  res.json(result);
});

// ===================== SAMPLE FILES FOR ONE-CLICK TESTING =====================
apiRouter.get('/sample-file', (req: Request, res: Response) => {
  const format = ((req.query.format as string) || 'OFX').toUpperCase() as StatementFileType;
  const sample = getSampleStatement(format === 'TXT' ? 'TXT' : (format === 'XLSX' ? 'XLSX' : (format === 'CSV' ? 'CSV' : 'OFX')));

  if (format === 'XLSX') {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${sample.fileName}"`);
    return res.send(sample.content);
  }

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${sample.fileName}"`);
  res.send(sample.content);
});

// Quick load sample text into JSON response
apiRouter.get('/sample-data', (req: Request, res: Response) => {
  const format = ((req.query.format as string) || 'OFX').toUpperCase() as StatementFileType;
  const sample = getSampleStatement(format === 'TXT' ? 'TXT' : (format === 'XLSX' ? 'XLSX' : (format === 'CSV' ? 'CSV' : 'OFX')));
  if (format === 'XLSX') {
    return res.json({
      fileName: sample.fileName,
      fileType: format,
      fileBase64: (sample.content as Buffer).toString('base64')
    });
  }
  res.json({
    fileName: sample.fileName,
    fileType: format,
    fileContent: sample.content as string
  });
});

// ===================== DATABASE RESET & RESTORE =====================
apiRouter.post('/reset-data', (req: Request, res: Response) => {
  try {
    const { userName } = req.body;
    const userProfile = (req as any).userProfile;
    const authorName = userProfile?.name || userName || 'Administrador';
    db.resetToBlank(authorName);

    addAuditLog({
      user: userProfile?.email || 'admin@supermercado.com',
      userName: authorName,
      action: 'ZERAR_SISTEMA',
      description: `${authorName} zerou todos os lançamentos e movimentações do sistema.`
    });

    res.json({
      success: true,
      message: 'Sistema zerado com sucesso! Todas as movimentações foram removidas e o sistema está limpo para importação de extrato real.'
    });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/restore-sample-data', (req: Request, res: Response) => {
  try {
    const { userName } = req.body;
    const userProfile = (req as any).userProfile;
    const authorName = userProfile?.name || userName || 'Administrador';
    db.restoreSampleData(authorName);

    addAuditLog({
      user: userProfile?.email || 'admin@supermercado.com',
      userName: authorName,
      action: 'RESTAURAR_DADOS',
      description: `${authorName} restaurou os dados demonstrativos do sistema.`
    });

    res.json({
      success: true,
      message: 'Dados de demonstração restaurados com sucesso!'
    });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ===================== DATABASE SCHEMA =====================
apiRouter.get('/database/schema-sql', (req: Request, res: Response) => {
  try {
    const schemaPath = path.join(process.cwd(), 'database', 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      const sql = fs.readFileSync(schemaPath, 'utf-8');
      res.json({ sql });
    } else {
      res.status(404).json({ error: 'Arquivo schema.sql não encontrado.' });
    }
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get('/financial-tests', (req: Request, res: Response) => {
  try {
    const testResults = runFinancialUnitTests();
    res.json(testResults);
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get('/financial-audit', (req: Request, res: Response) => {
  try {
    const { period, startDate, endDate, bankAccountId } = req.query;
    const dashboard = db.getDashboardData(
      period as string || 'este-mes',
      startDate as string,
      endDate as string,
      bankAccountId as string
    );
    res.json({
      success: true,
      audit: dashboard
    });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ===================== ENTERPRISE BACKUP & RECOVERY =====================
apiRouter.get('/backup/export', (req: Request, res: Response) => {
  try {
    const backupPackage = db.exportBackupPackage();
    res.json(backupPackage);
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/backup/restore', (req: Request, res: Response) => {
  try {
    const { backupPackage, userName } = req.body;
    const result = db.restoreBackupPackage(backupPackage, userName);
    res.json(result);
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get('/backup/logs', (req: Request, res: Response) => {
  try {
    const logs = db.getBackupLogs();
    res.json({ logs });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});
