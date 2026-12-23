import crypto from 'crypto';
import mysql, { Pool, RowDataPacket } from 'mysql2/promise';
import { getSqliteDb } from './sqliteService';
import { UserProfile, UserRole, UserStatus } from '../src/types';

export type AuthDbMode = 'mysql' | 'sqlite';

interface DbUserRow {
  id: string;
  username: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  status: UserStatus;
  invite_code: string | null;
  invited_by: string | null;
  created_at: string;
  last_sign_in_at: string | null;
}

const USERNAME_REGEX = /^[a-z0-9._@-]{3,60}$/;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;

const failedAttempts = new Map<string, { count: number; resetAt: number }>();

let mysqlPool: Pool | null = null;
let authReadyPromise: Promise<void> | null = null;
let activeMode: AuthDbMode = 'sqlite';

export function isMysqlAuthConfigured(): boolean {
  return Boolean(
    process.env.MYSQL_URL ||
      (process.env.DB_HOST && process.env.DB_NAME && process.env.DB_USER)
  );
}

export function getAuthDbMode(): AuthDbMode {
  return isMysqlAuthConfigured() ? 'mysql' : 'sqlite';
}

export function normalizeUsername(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function validateUsername(raw: string): { valid: boolean; username: string; error?: string } {
  const username = normalizeUsername(raw);
  if (!username || !USERNAME_REGEX.test(username)) {
    return {
      valid: false,
      username,
      error: 'O usuário deve ter entre 3 e 60 caracteres (letras, números, ponto, underline ou hífen).'
    };
  }
  return { valid: true, username };
}

export function validatePassword(raw: string): { valid: boolean; error?: string } {
  if (typeof raw !== 'string' || raw.length < 6) {
    return { valid: false, error: 'A senha deve possuir no mínimo 6 caracteres.' };
  }
  if (raw.length > 128) {
    return { valid: false, error: 'A senha excede o tamanho máximo permitido (128 caracteres).' };
  }
  return { valid: true };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actualBuf = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getSessionTtlMs(): number {
  const hours = Number(process.env.SESSION_TTL_HOURS || '24');
  const safeHours = Number.isFinite(hours) && hours >= 1 && hours <= 720 ? hours : 24;
  return safeHours * 60 * 60 * 1000;
}

function toUserProfile(row: DbUserRow): UserProfile {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    email: row.email || row.username,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    lastSignInAt: row.last_sign_in_at,
    inviteCode: row.invite_code,
    invitedBy: row.invited_by
  };
}

function checkRateLimit(key: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry) return { allowed: true };
  if (now > entry.resetAt) {
    failedAttempts.delete(key);
    return { allowed: true };
  }
  if (entry.count >= LOGIN_MAX_FAILURES) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  if (failedAttempts.size > 500) {
    for (const [k, v] of failedAttempts.entries()) {
      if (now > v.resetAt) failedAttempts.delete(k);
    }
  }
  const entry = failedAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    failedAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(key: string): void {
  failedAttempts.delete(key);
}

function getMysqlPool(): Pool {
  if (mysqlPool) return mysqlPool;

  const sslEnabled = process.env.DB_SSL === 'true';
  const ssl = sslEnabled
    ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' }
    : undefined;

  if (process.env.MYSQL_URL) {
    mysqlPool = mysql.createPool({
      uri: process.env.MYSQL_URL,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      ssl
    });
  } else {
    mysqlPool = mysql.createPool({
      host: process.env.DB_HOST || '127.0.0.1',
      port: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 3306,
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD || '',
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      ssl
    });
  }

  return mysqlPool;
}

function ensureSqliteAuthTables(): void {
  const db = getSqliteDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      invite_code TEXT,
      invited_by TEXT,
      created_at TEXT NOT NULL,
      last_sign_in_at TEXT
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);
  `);
}

async function ensureMysqlAuthTables(): Promise<void> {
  const pool = getMysqlPool();
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS app_users (
      id VARCHAR(100) PRIMARY KEY,
      username VARCHAR(100) NOT NULL UNIQUE,
      name VARCHAR(150) NOT NULL,
      email VARCHAR(150) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(30) NOT NULL DEFAULT 'CONSULTA',
      status VARCHAR(30) NOT NULL DEFAULT 'ATIVO',
      invite_code VARCHAR(60) NULL,
      invited_by VARCHAR(100) NULL,
      created_at VARCHAR(40) NOT NULL,
      last_sign_in_at VARCHAR(40) NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash CHAR(64) PRIMARY KEY,
      user_id VARCHAR(100) NOT NULL,
      expires_at VARCHAR(40) NOT NULL,
      created_at VARCHAR(40) NOT NULL,
      INDEX idx_user_sessions_user (user_id),
      INDEX idx_user_sessions_expires (expires_at),
      CONSTRAINT fk_user_sessions_user
        FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
}

async function bootstrapAdminFromEnv(): Promise<void> {
  const envUser = process.env.ADMIN_USERNAME;
  const envPass = process.env.ADMIN_PASSWORD;
  if (!envUser || !envPass) return;

  const uCheck = validateUsername(envUser);
  const pCheck = validatePassword(envPass);
  if (!uCheck.valid || !pCheck.valid) {
    console.warn('[Auth] ADMIN_USERNAME ou ADMIN_PASSWORD inválido nas variáveis de ambiente. Bootstrap ignorado.');
    return;
  }

  const existing = await getDbUserRowByUsername(uCheck.username);
  if (!existing) {
    await createDbUser({
      username: uCheck.username,
      name: process.env.ADMIN_NAME?.trim() || 'Administrador Master',
      email: uCheck.username,
      password: envPass,
      role: 'ADMINISTRADOR',
      status: 'ATIVO'
    });
    console.log(`[Auth] Administrador inicial "${uCheck.username}" criado a partir das variáveis de ambiente.`);
  }
}

export async function ensureAuthReady(): Promise<void> {
  if (authReadyPromise) return authReadyPromise;

  authReadyPromise = (async () => {
    activeMode = getAuthDbMode();
    if (activeMode === 'mysql') {
      try {
        await ensureMysqlAuthTables();
        console.log('[Auth] Autenticação conectada ao banco MySQL/MariaDB da Hostinger.');
      } catch (err) {
        authReadyPromise = null;
        throw new Error(
          `Falha ao conectar no MySQL da Hostinger: ${(err as Error).message}`
        );
      }
    } else {
      ensureSqliteAuthTables();
      console.log('[Auth] Autenticação usando banco SQLite local (app_users).');
    }

    await bootstrapAdminFromEnv();
    await cleanupExpiredSessions().catch(() => {});
  })();

  return authReadyPromise;
}

async function getDbUserRowByUsername(username: string): Promise<DbUserRow | null> {
  const clean = normalizeUsername(username);
  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    const [rows] = await pool.execute<RowDataPacket[]>(
      'SELECT * FROM app_users WHERE username = ? LIMIT 1',
      [clean]
    );
    return (rows[0] as unknown as DbUserRow) || null;
  }
  const db = getSqliteDb();
  const row = db.prepare('SELECT * FROM app_users WHERE username = ? LIMIT 1').get(clean) as unknown as DbUserRow | undefined;
  return row || null;
}

async function getDbUserRowById(id: string): Promise<DbUserRow | null> {
  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    const [rows] = await pool.execute<RowDataPacket[]>(
      'SELECT * FROM app_users WHERE id = ? LIMIT 1',
      [id]
    );
    return (rows[0] as unknown as DbUserRow) || null;
  }
  const db = getSqliteDb();
  const row = db.prepare('SELECT * FROM app_users WHERE id = ? LIMIT 1').get(id) as unknown as DbUserRow | undefined;
  return row || null;
}

export async function countDbUsers(): Promise<number> {
  await ensureAuthReady();
  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    const [rows] = await pool.execute<RowDataPacket[]>('SELECT COUNT(*) as total FROM app_users');
    return Number((rows[0] as any)?.total || 0);
  }
  const db = getSqliteDb();
  const row = db.prepare('SELECT COUNT(*) as total FROM app_users').get() as { total: number } | undefined;
  return Number(row?.total || 0);
}

export async function needsInitialSetup(): Promise<boolean> {
  return (await countDbUsers()) === 0;
}

export async function listDbUsers(): Promise<UserProfile[]> {
  await ensureAuthReady();
  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    const [rows] = await pool.execute<RowDataPacket[]>(
      'SELECT * FROM app_users ORDER BY created_at DESC'
    );
    return (rows as unknown as DbUserRow[]).map(toUserProfile);
  }
  const db = getSqliteDb();
  const rows = db.prepare('SELECT * FROM app_users ORDER BY created_at DESC').all() as unknown as DbUserRow[];
  return rows.map(toUserProfile);
}

export async function getDbUserProfileById(id: string): Promise<UserProfile | null> {
  await ensureAuthReady();
  const row = await getDbUserRowById(id);
  return row ? toUserProfile(row) : null;
}

export async function getDbUserProfileByUsername(username: string): Promise<UserProfile | null> {
  await ensureAuthReady();
  const row = await getDbUserRowByUsername(username);
  return row ? toUserProfile(row) : null;
}

export async function createDbUser(input: {
  username: string;
  name: string;
  email?: string;
  password: string;
  role: UserRole;
  status?: UserStatus;
  inviteCode?: string | null;
  invitedBy?: string | null;
}): Promise<{ success: boolean; profile?: UserProfile; error?: string }> {
  await ensureAuthReady();

  const uCheck = validateUsername(input.username);
  if (!uCheck.valid) {
    return { success: false, error: uCheck.error };
  }

  const pCheck = validatePassword(input.password);
  if (!pCheck.valid) {
    return { success: false, error: pCheck.error };
  }

  const cleanName = String(input.name || '').trim();
  if (!cleanName) {
    return { success: false, error: 'O nome completo é obrigatório.' };
  }

  const existing = await getDbUserRowByUsername(uCheck.username);
  if (existing) {
    return { success: false, error: 'Este nome de usuário já está cadastrado.' };
  }

  const validRoles: UserRole[] = ['ADMINISTRADOR', 'FINANCEIRO', 'OPERADOR', 'CONSULTA'];
  const role: UserRole = validRoles.includes(input.role) ? input.role : 'CONSULTA';
  const status: UserStatus = input.status || 'ATIVO';
  const id = 'usr_' + crypto.randomUUID();
  const now = new Date().toISOString();
  const email = (input.email || '').trim().toLowerCase() || uCheck.username;
  const passwordHash = hashPassword(input.password);

  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    await pool.execute(
      `INSERT INTO app_users (id, username, name, email, password_hash, role, status, invite_code, invited_by, created_at, last_sign_in_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [id, uCheck.username, cleanName, email, passwordHash, role, status, input.inviteCode || null, input.invitedBy || null, now]
    );
  } else {
    const db = getSqliteDb();
    db.prepare(
      `INSERT INTO app_users (id, username, name, email, password_hash, role, status, invite_code, invited_by, created_at, last_sign_in_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
    ).run(id, uCheck.username, cleanName, email, passwordHash, role, status, input.inviteCode || null, input.invitedBy || null, now);
  }

  const created = await getDbUserRowById(id);
  return { success: true, profile: created ? toUserProfile(created) : undefined };
}

export async function authenticateDbUser(
  rawUsername: string,
  password: string,
  clientIp: string
): Promise<{ success: boolean; profile?: UserProfile; token?: string; error?: string; statusCode?: number }> {
  await ensureAuthReady();

  const username = normalizeUsername(rawUsername);
  const rateKey = `${clientIp || 'unknown'}:${username}`;
  const limit = checkRateLimit(rateKey);
  if (!limit.allowed) {
    return {
      success: false,
      statusCode: 429,
      error: `Muitas tentativas de login. Aguarde ${Math.ceil((limit.retryAfterSec || 60) / 60)} minuto(s) e tente novamente.`
    };
  }

  if (!username || !password) {
    return { success: false, statusCode: 400, error: 'Informe usuário e senha.' };
  }

  const row = await getDbUserRowByUsername(username);
  if (!row || !verifyPassword(password, row.password_hash)) {
    recordLoginFailure(rateKey);
    return { success: false, statusCode: 401, error: 'Usuário ou senha inválidos.' };
  }

  if (row.status === 'BLOQUEADO') {
    return {
      success: false,
      statusCode: 403,
      error: 'Acesso bloqueado. Seu usuário foi desativado pelo administrador.'
    };
  }

  if (row.status === 'PENDENTE') {
    return {
      success: false,
      statusCode: 403,
      error: 'Cadastro pendente de aprovação pelo administrador.'
    };
  }

  clearLoginFailures(rateKey);

  const now = new Date().toISOString();
  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    await pool.execute('UPDATE app_users SET last_sign_in_at = ? WHERE id = ?', [now, row.id]);
  } else {
    const db = getSqliteDb();
    db.prepare('UPDATE app_users SET last_sign_in_at = ? WHERE id = ?').run(now, row.id);
  }

  row.last_sign_in_at = now;
  const token = await createSession(row.id);

  return {
    success: true,
    profile: toUserProfile(row),
    token
  };
}

export async function createSession(userId: string): Promise<string> {
  await ensureAuthReady();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + getSessionTtlMs()).toISOString();
  const createdAt = now.toISOString();

  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    await pool.execute(
      'INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
      [tokenHash, userId, expiresAt, createdAt]
    );
  } else {
    const db = getSqliteDb();
    db.prepare(
      'INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    ).run(tokenHash, userId, expiresAt, createdAt);
  }

  return token;
}

export async function validateSession(token: string): Promise<UserProfile | null> {
  if (!token || token.length < 32) return null;
  await ensureAuthReady();
  const tokenHash = hashSessionToken(token);
  const nowIso = new Date().toISOString();

  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT u.* FROM user_sessions s
       INNER JOIN app_users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?
       LIMIT 1`,
      [tokenHash, nowIso]
    );
    const row = rows[0] as unknown as DbUserRow | undefined;
    return row ? toUserProfile(row) : null;
  }

  const db = getSqliteDb();
  const row = db
    .prepare(
      `SELECT u.* FROM user_sessions s
       INNER JOIN app_users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?
       LIMIT 1`
    )
    .get(tokenHash, nowIso) as unknown as DbUserRow | undefined;
  return row ? toUserProfile(row) : null;
}

export async function revokeSession(token: string): Promise<void> {
  if (!token) return;
  await ensureAuthReady();
  const tokenHash = hashSessionToken(token);
  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    await pool.execute('DELETE FROM user_sessions WHERE token_hash = ?', [tokenHash]);
  } else {
    const db = getSqliteDb();
    db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(tokenHash);
  }
}

export async function revokeUserSessions(userId: string): Promise<void> {
  await ensureAuthReady();
  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    await pool.execute('DELETE FROM user_sessions WHERE user_id = ?', [userId]);
  } else {
    const db = getSqliteDb();
    db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(userId);
  }
}

export async function cleanupExpiredSessions(): Promise<void> {
  const nowIso = new Date().toISOString();
  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    await pool.execute('DELETE FROM user_sessions WHERE expires_at <= ?', [nowIso]);
  } else {
    const db = getSqliteDb();
    db.prepare('DELETE FROM user_sessions WHERE expires_at <= ?').run(nowIso);
  }
}

export async function updateDbUserStatus(
  userId: string,
  newStatus: UserStatus
): Promise<{ success: boolean; profile?: UserProfile; error?: string }> {
  await ensureAuthReady();
  const target = await getDbUserRowById(userId);
  if (!target) return { success: false, error: 'Usuário não encontrado.' };

  if (target.role === 'ADMINISTRADOR' && newStatus !== 'ATIVO') {
    const all = await listDbUsers();
    const activeAdmins = all.filter((u) => u.role === 'ADMINISTRADOR' && u.status === 'ATIVO' && u.id !== userId);
    if (activeAdmins.length === 0) {
      return { success: false, error: 'Não é permitido bloquear o único administrador ativo do sistema.' };
    }
  }

  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    await pool.execute('UPDATE app_users SET status = ? WHERE id = ?', [newStatus, userId]);
  } else {
    const db = getSqliteDb();
    db.prepare('UPDATE app_users SET status = ? WHERE id = ?').run(newStatus, userId);
  }

  if (newStatus !== 'ATIVO') {
    await revokeUserSessions(userId);
  }

  const updated = await getDbUserRowById(userId);
  return { success: true, profile: updated ? toUserProfile(updated) : undefined };
}

export async function updateDbUserRole(
  userId: string,
  newRole: UserRole
): Promise<{ success: boolean; profile?: UserProfile; error?: string }> {
  await ensureAuthReady();
  const target = await getDbUserRowById(userId);
  if (!target) return { success: false, error: 'Usuário não encontrado.' };

  const validRoles: UserRole[] = ['ADMINISTRADOR', 'FINANCEIRO', 'OPERADOR', 'CONSULTA'];
  if (!validRoles.includes(newRole)) {
    return { success: false, error: 'Perfil de acesso inválido.' };
  }

  if (target.role === 'ADMINISTRADOR' && newRole !== 'ADMINISTRADOR') {
    const all = await listDbUsers();
    const activeAdmins = all.filter((u) => u.role === 'ADMINISTRADOR' && u.status === 'ATIVO' && u.id !== userId);
    if (activeAdmins.length === 0) {
      return { success: false, error: 'O sistema deve possuir pelo menos um administrador ativo.' };
    }
  }

  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    await pool.execute('UPDATE app_users SET role = ? WHERE id = ?', [newRole, userId]);
  } else {
    const db = getSqliteDb();
    db.prepare('UPDATE app_users SET role = ? WHERE id = ?').run(newRole, userId);
  }

  const updated = await getDbUserRowById(userId);
  return { success: true, profile: updated ? toUserProfile(updated) : undefined };
}

export async function updateDbUserPassword(
  userId: string,
  newPassword: string,
  revokeExistingSessions = true
): Promise<{ success: boolean; error?: string }> {
  await ensureAuthReady();
  const pCheck = validatePassword(newPassword);
  if (!pCheck.valid) return { success: false, error: pCheck.error };

  const target = await getDbUserRowById(userId);
  if (!target) return { success: false, error: 'Usuário não encontrado.' };

  const passwordHash = hashPassword(newPassword);
  if (activeMode === 'mysql') {
    const pool = getMysqlPool();
    await pool.execute('UPDATE app_users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);
  } else {
    const db = getSqliteDb();
    db.prepare('UPDATE app_users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
  }

  if (revokeExistingSessions) {
    await revokeUserSessions(userId);
  }

  return { success: true };
}

export async function changeOwnDbUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  await ensureAuthReady();
  const target = await getDbUserRowById(userId);
  if (!target) return { success: false, error: 'Usuário não encontrado.' };

  if (!verifyPassword(currentPassword, target.password_hash)) {
    return { success: false, error: 'A senha atual está incorreta.' };
  }

  return updateDbUserPassword(userId, newPassword, false);
}
