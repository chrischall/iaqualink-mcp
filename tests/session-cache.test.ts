import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistedCookieSession, SyncStatePersistence } from '@chrischall/mcp-utils/session';
import { IaqualinkClient } from '../src/client.js';
import { createSessionCache, type StoredSession } from '../src/session-cache.js';
import { FakeIaqualink } from './support/fake-server.js';

const EMAIL = 'Me@Example.com';
const noSleep = async (): Promise<void> => {};

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'iaqualink-session-'));
  file = join(dir, 'session.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function cache(server: FakeIaqualink, over: { password?: string; env?: Record<string, string> } = {}) {
  return createSessionCache({
    email: EMAIL,
    password: over.password ?? server.password,
    env: { IAQUALINK_SESSION_FILE: file, ...over.env },
  });
}

function make(
  server: FakeIaqualink,
  persistence: SyncStatePersistence<PersistedCookieSession<StoredSession>> | null = cache(server),
  password = server.password,
) {
  return new IaqualinkClient({
    email: EMAIL,
    password,
    fetchImpl: server.fetch,
    sleep: noSleep,
    minIntervalMs: 0,
    persistence,
  });
}

describe('the sign-in survives a restart', () => {
  it('a second client reuses the saved session without logging in', async () => {
    const server = new FakeIaqualink();
    await make(server).listSystems();
    expect(server.count('/users/v1/login')).toBe(1);

    // A restart: a fresh client over the same file.
    await expect(make(server).listSystems()).resolves.toHaveLength(server.devices.length);
    expect(server.count('/users/v1/login')).toBe(1);
    expect(server.count('/users/v1/refresh')).toBe(0);
  });

  it('refreshes an expired saved session with its refresh token, not the password', async () => {
    const server = new FakeIaqualink();
    await make(server).listSystems();
    server.expireSession();
    await make(server).listSystems();
    expect(server.count('/users/v1/login')).toBe(1);
    expect(server.count('/users/v1/refresh')).toBe(1);
    // The refreshed session is what the next restart restores.
    await make(server).listSystems();
    expect(server.count('/users/v1/refresh')).toBe(1);
    expect(server.count('/users/v1/login')).toBe(1);
  });

  it('writes the file 0600 with neither the password nor the email', async () => {
    const server = new FakeIaqualink();
    await make(server).listSystems();
    const raw = readFileSync(file, 'utf8');
    expect(raw).not.toContain(server.password);
    expect(raw).not.toContain(EMAIL.toLowerCase());
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('never restores a session minted with a different password', async () => {
    const server = new FakeIaqualink();
    await make(server).listSystems();
    await make(server, cache(server, { password: 'another one' }), 'another one').listSystems().catch(() => undefined);
    expect(server.count('/users/v1/login')).toBe(2);
  });

  it('clears the file when the password is rejected', async () => {
    const server = new FakeIaqualink();
    await make(server).listSystems();
    server.expireSession();
    server.refreshValid = false;
    server.password = 'changed upstream';
    const err = await make(server, cache(server, { password: 'correct horse' }), 'correct horse')
      .listSystems()
      .catch((e: unknown) => e);
    expect(err).toMatchObject({ kind: 'credential_rejected' });
    expect(() => readFileSync(file, 'utf8')).toThrow();
  });

  it('keeps working when the file cannot be written or cleared', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken: SyncStatePersistence<PersistedCookieSession<StoredSession>> = {
      load: () => null,
      save: () => {
        throw new Error('read-only data dir');
      },
      clear: () => {
        throw new Error('read-only data dir');
      },
    };
    const server = new FakeIaqualink();
    await expect(make(server, broken).listSystems()).resolves.toBeTruthy();
    server.password = 'changed upstream';
    const rejected = make(server, broken, 'correct horse');
    await expect(rejected.listSystems()).rejects.toMatchObject({ kind: 'credential_rejected' });
    expect(report.mock.calls.some(([line]) => /could not cache the session/.test(String(line)))).toBe(true);
    report.mockRestore();
  });

  it('is off with IAQUALINK_SESSION_CACHE=false, and without credentials', () => {
    const server = new FakeIaqualink();
    expect(cache(server, { env: { IAQUALINK_SESSION_CACHE: 'false' } })).toBeNull();
    expect(createSessionCache({ email: EMAIL, password: undefined, env: {} })).toBeNull();
  });

  it('reads the credentials from the environment when none are passed', () => {
    const env = { IAQUALINK_EMAIL: EMAIL, IAQUALINK_PASSWORD: 'correct horse', IAQUALINK_SESSION_FILE: file };
    const fromEnv = createSessionCache({ env })!;
    const record = {
      session: { sessionId: 's', authToken: 'a', userId: 'u', idToken: 'i', refreshToken: 'r' },
      sessionAt: 1,
    };
    fromEnv.save(record);
    expect(cache(new FakeIaqualink())!.load()).toEqual(record);
  });

  it('reads process.env when no environment is passed', () => {
    vi.stubEnv('IAQUALINK_SESSION_CACHE', 'false');
    expect(createSessionCache({ email: EMAIL, password: 'correct horse' })).toBeNull();
    vi.unstubAllEnvs();
  });

  it.each([
    ['not an object', 'x'],
    ['no login time', { session: { sessionId: 's', authToken: 'a', userId: 'u', idToken: 'i', refreshToken: 'r' } }],
    ['no session', { session: null, sessionAt: 1 }],
    ['a missing token', { session: { sessionId: 's', authToken: 'a', userId: 'u', refreshToken: 'r' }, sessionAt: 1 }],
    ['an empty token', { session: { sessionId: '', authToken: 'a', userId: 'u', idToken: 'i', refreshToken: 'r' }, sessionAt: 1 }],
    ['a refresh token that is not a string', { session: { sessionId: 's', authToken: 'a', userId: 'u', idToken: 'i', refreshToken: 7 }, sessionAt: 1 }],
  ])('refuses a stored record with %s', (_label, record) => {
    const c = cache(new FakeIaqualink())!;
    c.save(record as unknown as PersistedCookieSession<StoredSession>);
    expect(c.load()).toBeNull();
  });
});
