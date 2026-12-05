import { describe, it, expect, beforeAll } from 'vitest';
import { join } from 'node:path';
import { annotationProblems, checkManifestRoster, listRegisteredTools, type ListedTool } from '@chrischall/mcp-utils/test';
import { setup } from './support/harness.js';
import { registrars } from '../src/tools/index.js';
import { IaqualinkClient } from '../src/client.js';
import { DEFAULT_TIMING } from '../src/tools/deps.js';

const ROOT = join(import.meta.dirname, '..');

let tools: ListedTool[];
beforeAll(async () => {
  const deps = { client: new IaqualinkClient({ env: {} }), timing: DEFAULT_TIMING };
  tools = await listRegisteredTools(registrars.map((r) => (s: Parameters<typeof r>[0]) => r(s, deps)));
});

const EXPECTED = [
  'iaqualink_add_schedule',
  'iaqualink_check_panel',
  'iaqualink_delete_schedule',
  'iaqualink_edit_schedule',
  'iaqualink_get_status',
  'iaqualink_healthcheck',
  'iaqualink_list_onetouch',
  'iaqualink_list_pump_speeds',
  'iaqualink_list_schedules',
  'iaqualink_list_systems',
  'iaqualink_set_aux',
  'iaqualink_set_chlorinator',
  'iaqualink_set_equipment',
  'iaqualink_set_light',
  'iaqualink_set_onetouch',
  'iaqualink_set_pump_speed',
  'iaqualink_set_pump_speed_rpm',
  'iaqualink_set_schedule',
  'iaqualink_set_temperature',
];

describe('tool roster', () => {
  it('registers exactly the expected tools', () => {
    expect(tools.map((t) => t.name).sort()).toEqual(EXPECTED);
  });

  it('manifest.json (and the README) list the same tools, in both directions, each with a description', () => {
    expect(checkManifestRoster({ root: ROOT, registered: tools, readme: true, prefix: 'iaqualink' })).toEqual([]);
  });

  it('every write takes a confirmToken and says how the confirmation works', () => {
    for (const t of tools) {
      if (t.annotations?.readOnlyHint !== false) continue;
      expect(Object.keys(t.inputSchema?.properties ?? {}), t.name).toContain('confirmToken');
      expect(t.description, t.name).toMatch(/confirmToken/);
    }
  });

  it('the in-process harness serves the same roster', async () => {
    const { h } = await setup();
    expect((await h.listTools()).map((t) => t.name).sort()).toEqual(EXPECTED);
    await h.close();
  });
});

describe('tool annotations', () => {
  it('follow the fleet annotation rules', () => {
    expect(annotationProblems(tools)).toEqual([]);
  });

  it('every tool reaches the outside world', () => {
    for (const t of tools) expect(t.annotations?.openWorldHint, t.name).toBe(true);
  });

  it('holds the read and destructive sets at their decided sizes', () => {
    expect(tools.filter((t) => t.annotations?.readOnlyHint === true).map((t) => t.name).sort()).toEqual([
      'iaqualink_check_panel',
      'iaqualink_get_status',
      'iaqualink_healthcheck',
      'iaqualink_list_onetouch',
      'iaqualink_list_pump_speeds',
      'iaqualink_list_schedules',
      'iaqualink_list_systems',
    ]);
    // Every control has an inverse in this tool set and reaches no other person —
    // except deleting a panel program, which the panel stores at once with no undo.
    expect(tools.filter((t) => t.annotations?.destructiveHint === true).map((t) => t.name)).toEqual(['iaqualink_delete_schedule']);
  });
});
