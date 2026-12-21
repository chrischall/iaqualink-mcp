// Packaging invariants that otherwise only fail once a tag exists, via the
// mcp-utils /test kit, plus the checks only this repo needs.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkPackaging } from '@chrischall/mcp-utils/test';

const ROOT = join(import.meta.dirname, '..');
const json = (p: string): Record<string, any> => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

describe('packaging', () => {
  it('meets the fleet publish-time invariants (package.json, plugin, .mcp.json, server.json, manifest schema)', () => {
    expect(checkPackaging({ root: ROOT, requireFiles: ['server.json', '.claude-plugin', '.mcp.json'] })).toEqual([]);
  });

  it('keeps the bin unscoped and pointing at the tsc entry', () => {
    expect(json('package.json').bin).toEqual({ 'iaqualink-mcp': 'dist/index.js' });
  });

  it('stays on 0.x for breaking changes', () => {
    expect(json('release-please-config.json').packages['.']['bump-minor-pre-major']).toBe(true);
  });

  it('the plugin auto-discovers the skills directory', () => {
    expect(json('.claude-plugin/plugin.json').skills).toBe('./skills/');
  });
});

describe('environment variables', () => {
  it('declares every IAQUALINK_* variable the server reads in manifest.json, server.json and .mcp.json (CI strict surface lint)', () => {
    const src = readdirSync(join(ROOT, 'src'), { recursive: true })
      .filter((f) => String(f).endsWith('.ts'))
      .map((f) => readFileSync(join(ROOT, 'src', String(f)), 'utf8'))
      .join('\n');
    // createEnvSessionCache reads <envPrefix>_SESSION_CACHE and _SESSION_FILE,
    // names the lint follows through its literal `envPrefix`.
    const cacheVars = /envPrefix: 'IAQUALINK'/.test(src) ? ['IAQUALINK_SESSION_CACHE', 'IAQUALINK_SESSION_FILE'] : [];
    const read = [...new Set([...[...src.matchAll(/'(IAQUALINK_[A-Z_]+)'/g)].map((m) => m[1]!), ...cacheVars])].sort();
    expect(read.length).toBeGreaterThan(0);
    const manifestEnv = Object.keys(json('manifest.json').server.mcp_config.env).sort();
    const serverEnv = (json('server.json').packages as Array<{ environmentVariables: Array<{ name: string }> }>)
      .flatMap((p) => p.environmentVariables.map((e) => e.name))
      .sort();
    const mcpEnv = Object.keys(Object.values(json('.mcp.json').mcpServers as Record<string, { env: object }>)[0]!.env).sort();
    expect(manifestEnv).toEqual(read);
    expect(serverEnv).toEqual(read);
    expect(mcpEnv).toEqual(read);
  });
});
