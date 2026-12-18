import { describe, it, expect } from 'vitest';
import { IaqualinkClient } from '../../src/client.js';
import { FakeIaqualink } from '../support/fake-server.js';
import { setup } from '../support/harness.js';

describe('iaqualink_list_systems', () => {
  it('lists systems compactly by default, flagging unsupported types', async () => {
    const { call } = await setup();
    expect(await call('iaqualink_list_systems')).toEqual([
      { serial: 'IAQ123', name: 'Pool', type: 'iaqua', supported: true },
      { serial: 'EXO456', name: 'Salt', type: 'exo', supported: true },
      { serial: 'ZZZ789', name: 'Robot', type: 'i2d_robot', supported: false },
    ]);
  });

  it('adds the record in full and returns it untouched in raw', async () => {
    const { call } = await setup();
    const full = await call<any[]>('iaqualink_list_systems', { view: 'full' });
    expect(full[0]).toMatchObject({ serial: 'IAQ123', created_at: '2017-09-23T01:00:08.000Z' });
    const raw = await call<any[]>('iaqualink_list_systems', { view: 'raw' });
    expect(raw[0]).not.toHaveProperty('serial');
    expect(raw[0].serial_number).toBe('IAQ123');
  });

  it('names a nameless system null', async () => {
    const server = new FakeIaqualink();
    server.devices = [{ serial_number: 'A1', device_type: 'iaqua' }];
    const { call } = await setup({ server });
    expect(await call('iaqualink_list_systems')).toEqual([{ serial: 'A1', name: null, type: 'iaqua', supported: true }]);
  });
});

describe('iaqualink_get_status', () => {
  it('returns the normalized iAqua status', async () => {
    const { call } = await setup();
    const s = await call('iaqualink_get_status', { serial: 'IAQ123' });
    expect(s).toMatchObject({ type: 'iaqua', temperatures: { pool: 80 }, equipment: { pool_pump: 'on' } });
    expect(s).not.toHaveProperty('homeEntries');
  });

  it('returns the normalized eXO status', async () => {
    const { call } = await setup();
    const s = await call('iaqualink_get_status', { serial: 'EXO456' });
    expect(s).toMatchObject({ type: 'exo', chlorinator: { outputPercent: 50 } });
  });

  it('honours full and raw', async () => {
    const { call } = await setup();
    expect(await call('iaqualink_get_status', { serial: 'IAQ123', view: 'full' })).toHaveProperty('homeEntries');
    const raw = await call('iaqualink_get_status', { serial: 'IAQ123', view: 'raw' });
    expect(Object.keys(raw)).toEqual(['home', 'devices']);
    expect(raw.home.home_screen[0]).toEqual({ status: 'Online' });
    const exo = await call('iaqualink_get_status', { serial: 'EXO456', view: 'raw' });
    expect(exo.shadow.deviceId).toBe('123');
  });

  it('refuses a malformed serial before any request', async () => {
    const { fail, server } = await setup();
    expect(await fail('iaqualink_get_status', { serial: '../x' })).toMatch(/serial/);
    expect(server.log).toHaveLength(0);
  });

  it('surfaces an unknown serial with the remedy', async () => {
    const { fail } = await setup();
    expect(await fail('iaqualink_get_status', { serial: 'NOPE' })).toMatch(/iaqualink_list_systems/);
  });
});

describe('iaqualink_get_status, view: brief', () => {
  const brief = async (serial: string, server = new FakeIaqualink()) => {
    const { call } = await setup({ server });
    return call('iaqualink_get_status', { serial, view: 'brief' });
  };

  it('answers one line per switchable thing on an iAqua system, and no temperature or chemistry', async () => {
    expect(await brief('IAQ123')).toEqual({
      untrusted_content: true,
      note: expect.stringMatching(/^Circuit names are typed by the system's owner\./),
      data: [
        'Pool pump — no date — on',
        'Spa pump — no date — off',
        // 3 is "enabled": switched on, whether or not it is firing.
        'Pool heater — no date — on',
        'Spa heater — no date — off',
        'Solar heater — no date — off',
        'Cleaner — no date — off',
        'Pool Light — no date — on',
        'Spa Light — no date — off',
        'Yard Light — no date — off',
      ],
    });
  });

  it('answers the same for an eXO system, with the states its switches set', async () => {
    expect((await brief('EXO456')).data).toEqual([
      'Filter pump — no date — on',
      'Chlorine production — no date — on',
      'Boost mode — no date — off',
      'Low-output mode — no date — off',
      'Heating — no date — off',
      'Aux 1 — no date — off',
      'Aux 2 — no date — off',
    ]);
  });

  it('agrees with the set tool about what is already on', async () => {
    const { confirmed } = await setup();
    const { result } = await confirmed('iaqualink_set_equipment', { serial: 'IAQ123', equipment: 'pool_heater', on: true });
    expect(result.status).toBe('unchanged');
  });

  it('leaves out equipment the system does not have', async () => {
    const server = new FakeIaqualink();
    server.home = { pool_pump: '1', spa_pump: '', solar_heater: '' };
    server.aux = {};
    expect((await brief('IAQ123', server)).data).toEqual(['Pool pump — no date — on']);

    server.shadow.state.reported = { aws: { status: 'connected' }, equipment: { swc_0: { production: 0 } } };
    expect((await brief('EXO456', server)).data).toEqual(['Chlorine production — no date — off']);
  });

  it('says so, instead of guessing, when a state is not one it knows', async () => {
    const server = new FakeIaqualink();
    server.home = { pool_pump: '1', spa_pump: '9' };
    server.aux = { aux_1: { state: '', label: 'JETS', type: '0', subtype: '0' } };
    expect((await brief('IAQ123', server)).data).toEqual([
      'Pool pump — no date — on',
      '-- error: the state of Spa pump could not be read',
      '-- error: the state of Jets could not be read',
    ]);

    server.shadow.state.reported.equipment.swc_0.boost = 7;
    expect((await brief('EXO456', server)).data.at(-1)).toBe('-- error: the state of Boost mode could not be read');
  });

  it('keeps an owner-typed name on one line and never lets it pose as a note', async () => {
    const server = new FakeIaqualink();
    server.home = {};
    server.aux = { aux_1: { state: '1', label: '-- none', type: '0', subtype: '0' }, aux_2: { state: '0', label: 'x'.repeat(200), type: '0', subtype: '0' } };
    const { data } = await brief('IAQ123', server);
    expect(data[0]).toBe('\\-- None — no date — on');
    expect(data[1]).toHaveLength(120);
    expect(data[1]).toMatch(/… — no date — off$/);
  });

  it('never reports "nothing" for a system that is offline or has not reported', async () => {
    const offline = new FakeIaqualink();
    offline.homeStatus = 'Offline';
    expect((await brief('IAQ123', offline)).data).toEqual(['-- error: the system is offline, so its state is unknown']);

    const wentOffline = new FakeIaqualink();
    wentOffline.devicesStatus = 'Offline';
    expect((await brief('IAQ123', wentOffline)).data).toEqual(['-- error: the system is offline, so its state is unknown']);

    const notReady = new FakeIaqualink();
    notReady.systemType = '';
    expect((await brief('IAQ123', notReady)).data).toContain('-- error: the panel has not reported its state yet; try again shortly');

    const stale = new FakeIaqualink();
    stale.aux.aux_1!.state = 'NaN';
    const lines = (await brief('IAQ123', stale)).data;
    expect(lines[0]).toBe('Pool pump — no date — on');
    expect(lines.at(-1)).toBe('-- error: the panel has not reported its state yet; try again shortly');

    const exo = new FakeIaqualink();
    exo.shadow.state.reported.aws.status = 'disconnected';
    expect((await brief('EXO456', exo)).data).toEqual(['-- error: the system is offline, so its state is unknown']);
  });

  it('says none for a system with nothing to switch', async () => {
    const server = new FakeIaqualink();
    server.home = { pool_temp: '80' };
    server.aux = {};
    expect((await brief('IAQ123', server)).data).toEqual(['-- none']);
  });
});

describe('iaqualink_healthcheck', () => {
  it('reports ok with the credential source and never the value', async () => {
    const { call, server } = await setup();
    const r = await call('iaqualink_healthcheck');
    expect(r.ok).toBe(true);
    expect(r.credential.source).toBe('IAQUALINK_EMAIL + IAQUALINK_PASSWORD');
    expect(JSON.stringify(r)).not.toContain(server.password);
  });

  it('skips the probe without a credential', async () => {
    const server = new FakeIaqualink();
    const { call } = await setup({ server, client: new IaqualinkClient({ env: {}, fetchImpl: server.fetch }) });
    const r = await call('iaqualink_healthcheck');
    expect(r.ok).toBe(false);
    expect(r.error.kind).toBe('no_credential');
    expect(server.log).toHaveLength(0);
  });

  it('reports a rejected password', async () => {
    const server = new FakeIaqualink();
    const client = new IaqualinkClient({ email: 'me@example.com', password: 'wrong', fetchImpl: server.fetch, minIntervalMs: 0 });
    const { call } = await setup({ server, client });
    const r = await call('iaqualink_healthcheck');
    expect(r.ok).toBe(false);
    expect(r.error.kind).toBe('credential_rejected');
    expect(r.hint).toMatch(/will not retry/);
  });
});
