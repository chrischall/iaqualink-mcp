import { describe, it, expect } from 'vitest';
import { expectMintHintContract, mintHintReport, type ListedTool } from '@chrischall/mcp-utils/test';
import { validateMintHint } from '@chrischall/mcp-utils/mint';
import { setup } from './support/harness.js';

type Listed = { name: string; inputSchema: { properties: Record<string, any> }; _meta?: { mint?: Record<string, any> } };

async function served(opts: Parameters<typeof setup>[0] = {}): Promise<Listed[]> {
  const { h } = await setup(opts);
  const { tools } = await h.client.listTools();
  await h.close();
  return tools as Listed[];
}

const SWITCH_ALIASES = ['hot tub', 'spa', 'pool', 'heater', 'jets', 'lights'];

describe('_meta.mint hints', () => {
  it('every tool carries a hint that meets the mcp-host contract, all in the home group', async () => {
    expectMintHintContract((await served()) as unknown as ListedTool[], { prefix: 'iaqualink', domain: 'home' });
  });

  it('sorts the tools into the decided intents', async () => {
    const report = mintHintReport((await served()) as unknown as ListedTool[], { prefix: 'iaqualink' });
    expect(report.canonical).toEqual(['iaqualink_get_status']);
    expect(Object.fromEntries(Object.entries(report.byIntent).map(([k, v]) => [k, [...v].sort()]))).toEqual({
      'whats-status': ['iaqualink_get_status'],
      lookup: ['iaqualink_check_panel', 'iaqualink_list_onetouch', 'iaqualink_list_pump_speeds', 'iaqualink_list_schedules', 'iaqualink_list_systems'],
      'turn-on-off': [
        'iaqualink_set_aux',
        'iaqualink_set_chlorinator',
        'iaqualink_set_equipment',
        'iaqualink_set_light',
        'iaqualink_set_onetouch',
        'iaqualink_set_pump_speed',
        'iaqualink_set_pump_speed_rpm',
        'iaqualink_set_schedule',
        'iaqualink_set_temperature',
      ],
      change: ['iaqualink_add_schedule', 'iaqualink_delete_schedule', 'iaqualink_edit_schedule'],
    });
  });

  it('a system read names its serial as the subject', async () => {
    const tools = await served();
    expect(tools.find((t) => t.name === 'iaqualink_list_schedules')?._meta?.mint).toEqual({ domain: 'home', intent: 'lookup', subject: 'serial' });
  });

  it('the status read is the one canonical read: what is on or off now, with no time window, per named system', async () => {
    const tools = await served({ systems: [{ label: 'Pool', serial: 'IAQ123' }] });
    expect(tools.filter((t) => t._meta?.mint?.canonical).map((t) => t.name)).toEqual(['iaqualink_get_status']);
    const status = tools.find((t) => t.name === 'iaqualink_get_status')!;
    expect(status._meta?.mint).toEqual({ domain: 'home', intent: 'whats-status', canonical: true, subject: 'serial', aliases: SWITCH_ALIASES });
    expect(status.inputSchema.properties.serial.enum).toEqual(['Pool']);
    expect(status.inputSchema.properties.view.enum).toEqual(['compact', 'full', 'raw', 'brief']);
  });

  it('marks every set_* tool as an on/off switch on the system, with the everyday words', async () => {
    const sets = (await served()).filter((t) => t.name.startsWith('iaqualink_set_'));
    expect(sets.length).toBe(9);
    for (const t of sets) {
      const { switch: _switch, ...rest } = t._meta?.mint ?? {};
      expect(rest, t.name).toEqual({ domain: 'home', intent: 'turn-on-off', subject: 'serial', aliases: SWITCH_ALIASES });
    }
  });

  it('lets a host build the on/off call only for set_equipment: a pump or heater that the same call switches back', async () => {
    const tools = await served({ systems: [{ label: 'Pool', serial: 'IAQ123' }] });
    const withSwitch = tools.filter((t) => t._meta?.mint?.switch).map((t) => t.name);
    expect(withSwitch).toEqual(['iaqualink_set_equipment']);
    const equipment = tools.find((t) => t.name === 'iaqualink_set_equipment')!;
    expect(equipment._meta?.mint?.switch).toEqual({ target: 'equipment', state: 'on' });
    expect(equipment.inputSchema.properties.equipment.enum).toEqual([
      'pool_pump', 'spa_pump', 'pool_heater', 'spa_heater', 'solar_heater',
      'filter_pump', 'production', 'boost', 'low', 'heating',
    ]);
    expect(equipment.inputSchema.properties.on.type).toBe('boolean');
    expect(Object.keys(equipment.inputSchema.properties).sort()).toEqual(['confirmToken', 'equipment', 'on', 'serial']);
  });

  it('the switch hint passes the contract check with and without a system listing', async () => {
    for (const opts of [{}, { systems: [{ label: 'Pool', serial: 'IAQ123' }] }]) {
      const t = (await served(opts)).find((x) => x.name === 'iaqualink_set_equipment')!;
      expect(validateMintHint(t._meta?.mint, { inputProperties: t.inputSchema.properties, readOnly: false })).toEqual([]);
    }
  });

  it('marks the schedule edits as changes on the system', async () => {
    const tools = await served();
    for (const name of ['iaqualink_add_schedule', 'iaqualink_edit_schedule', 'iaqualink_delete_schedule']) {
      expect(tools.find((t) => t.name === name)?._meta?.mint, name).toEqual({ domain: 'home', intent: 'change', subject: 'serial' });
    }
  });
});

describe('system labels on the serial argument', () => {
  const systems = [
    { label: 'Pool', serial: 'IAQ123' },
    { label: 'Salt', serial: 'EXO456' },
  ];

  it('publishes the supported system names as an enum on every serial argument', async () => {
    const withSerial = (await served({ systems })).filter((t) => 'serial' in t.inputSchema.properties);
    expect(withSerial.length).toBe(17);
    for (const t of withSerial) expect(t.inputSchema.properties.serial.enum, t.name).toEqual(['Pool', 'Salt']);
  });

  it('lists each system once, by name — never its serial — so a host fanning out per value reads each system once', async () => {
    const withSerial = (await served({ systems })).filter((t) => 'serial' in t.inputSchema.properties);
    for (const t of withSerial) {
      const property = t.inputSchema.properties.serial;
      expect(property.enum, t.name).not.toContain('IAQ123');
      expect(property.enum, t.name).not.toContain('EXO456');
      expect(property.description, t.name).toBe(
        'The system, by name as listed here. The server also resolves a serial from iaqualink_list_systems, but this schema offers the names only.',
      );
    }
  });

  it('keeps the property, without an enum, when the listing failed', async () => {
    const withSerial = (await served()).filter((t) => 'serial' in t.inputSchema.properties);
    expect(withSerial.length).toBe(17);
    for (const t of withSerial) {
      expect(t.inputSchema.properties.serial, t.name).not.toHaveProperty('enum');
      expect(t.inputSchema.properties.serial.type).toBe('string');
    }
  });

  it('a read and a write accept the label and act on its serial', async () => {
    const { call, confirmed, server } = await setup({ systems });
    expect(await call('iaqualink_get_status', { serial: 'Pool' })).toMatchObject({ type: 'iaqua', temperatures: { pool: 80 } });
    const { result } = await confirmed('iaqualink_set_equipment', { serial: 'pool', equipment: 'pool_pump', on: false });
    expect(result).toMatchObject({ status: 'confirmed', serial: 'IAQ123' });
    expect(server).toBeDefined();
  });

  it('still accepts the serial', async () => {
    const { call } = await setup({ systems });
    expect(await call('iaqualink_get_status', { serial: 'EXO456' })).toMatchObject({ type: 'exo' });
  });

  it('refuses an unknown name and names the systems it knows', async () => {
    const { fail } = await setup({ systems });
    const text = await fail('iaqualink_get_status', { serial: 'Hot Tub' });
    expect(text).toMatch(/No iAqualink system named "Hot Tub"/);
    expect(text).toMatch(/Pool \(IAQ123\), Salt \(EXO456\)/);
  });
});
