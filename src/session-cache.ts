import {
  createEnvSessionCache,
  credentialBinding,
  reportCacheWriteFailure as cacheWriteReporter,
  type PersistedCookieSession,
  type SyncStatePersistence,
} from '@chrischall/mcp-utils/session';
import { readEnvVar, type EnvSource } from '@chrischall/mcp-utils';

/**
 * What goes on disk: the tokens a login (or a refresh) hands back. The refresh
 * token is what lets a restart renew an expired session without the password.
 */
export interface StoredSession {
  sessionId: string;
  authToken: string;
  userId: string;
  idToken: string;
  /** Empty when the login gave none; the client then logs in again instead of refreshing. */
  refreshToken: string;
}

const TOKENS = ['sessionId', 'authToken', 'userId', 'idToken'] as const;

/** Guard the stored envelope: every token, and a login time. */
function isStored(raw: unknown): raw is PersistedCookieSession<StoredSession> {
  if (raw === null || typeof raw !== 'object') return false;
  const r = raw as Partial<PersistedCookieSession<StoredSession>>;
  if (typeof r.sessionAt !== 'number') return false;
  const s = r.session as Partial<StoredSession> | null | undefined;
  if (s === null || typeof s !== 'object') return false;
  if (!TOKENS.every((k) => typeof s[k] === 'string' && s[k] !== '')) return false;
  return typeof s.refreshToken === 'string';
}

/** Options for {@link createSessionCache}. */
export interface SessionCacheOptions {
  /** The credentials actually in use; each falls back to its env var when omitted. */
  email?: string;
  password?: string;
  env?: EnvSource;
}

/**
 * The session cache, or `null` when it must not be used
 * (`IAQUALINK_SESSION_CACHE=false`, or no email and password to bind to). The
 * file is `IAQUALINK_SESSION_FILE`, else
 * `<MCP_DATA_DIR|HOME>/.iaqualink-mcp/session.json`, written 0600 in a 0700
 * directory.
 *
 * Zodiac's password login is the one way in, and a loop of sign-ins is how an
 * account gets locked. With the cache, a restart reuses the saved session; an
 * expired one is renewed with its refresh token, and only a refused refresh
 * falls back to the password.
 *
 * The record is bound to the email (case-folded) and password that minted it,
 * so changing either discards it. Only a salted digest of that binding is
 * written, never the email or password. The session and refresh tokens ARE on
 * disk in plaintext; set `IAQUALINK_SESSION_CACHE=false` on a shared or
 * backed-up machine to keep the session in memory only.
 */
export function createSessionCache(
  opts: SessionCacheOptions = {},
): SyncStatePersistence<PersistedCookieSession<StoredSession>> | null {
  const env = opts.env ?? process.env;
  const email = opts.email ?? readEnvVar('IAQUALINK_EMAIL', { env });
  // Never trimmed, as the client reads it: a password may begin or end with a space.
  const password = opts.password ?? readEnvVar('IAQUALINK_PASSWORD', { env, trim: false });
  return createEnvSessionCache<PersistedCookieSession<StoredSession>>({
    env,
    envPrefix: 'IAQUALINK',
    subdir: '.iaqualink-mcp',
    boundTo: credentialBinding('login', email, password),
    validate: (raw) => (isStored(raw) ? raw : null),
  });
}

/**
 * Report a cache write that failed. Not fatal: the session can be signed in
 * again from the credentials, so a lost write costs the next start a login
 * rather than access. stderr only; stdout is the JSON-RPC channel.
 */
export const reportCacheWriteFailure = cacheWriteReporter('iaqualink-mcp', { consequence: 'log in again' });
