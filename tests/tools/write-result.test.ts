/**
 * What each write came to, in one sentence a voice client can say as it is
 * (`spoken`, mcp-utils `writeResult`): the equipment's human label, never the
 * system serial, and never a new state the re-read did not show.
 */
import { describe, it, expect } from 'vitest';
import { WRITE_SPOKEN_MAX } from '@chrischall/mcp-utils';
import { FakeIaqualink } from '../support/fake-server.js';
import { setup } from '../support/harness.js';

type Harness = Awaited<ReturnType<typeof setup>>;
type Case = [label: string, tool: string, args: Record<string, unknown>, status: string, spoken: string, arrange?: (h: Harness) => void];

const cleanerWkends = { serial: 'IAQ123', page: 1, row: 2, circuit: 'Cleaner', start: '08:00', stop: '08:30', days: 'Wkends' };

const ignoreIaqua = ({ server }: Harness) => {
  server.iaquaIgnoresCommands = true;
};
const exoLag = ({ server }: Harness) => {
  server.exoLag = true;
};
/** The first save of a panel schedule lands with other run days than were pressed. */
const panelSavesWrongDays = ({ server }: Harness) => {
  let saves = 0;
  server.webtouch.afterCommand = (c) => {
    if (c === '22' && ++saves === 1) server.webtouch.saved.at(-1)!.days = 'M';
  };
};

const CASES: Case[] = [
  // iaqualink_set_equipment
  ['equipment confirmed', 'iaqualink_set_equipment', { serial: 'IAQ123', equipment: 'pool_pump', on: false }, 'confirmed', 'The pool pump is off.'],
  ['equipment unchanged', 'iaqualink_set_equipment', { serial: 'IAQ123', equipment: 'pool_pump', on: true }, 'unchanged', 'The pool pump was already on.'],
  ['equipment unconfirmed', 'iaqualink_set_equipment', { serial: 'IAQ123', equipment: 'spa_pump', on: true }, 'sent-unconfirmed', "The spa pump was told to turn on, but the panel hasn't shown it yet.", ignoreIaqua],
  ['eXO equipment confirmed', 'iaqualink_set_equipment', { serial: 'EXO456', equipment: 'production', on: false }, 'confirmed', 'Chlorine production is off.'],
  ['eXO equipment unconfirmed', 'iaqualink_set_equipment', { serial: 'EXO456', equipment: 'boost', on: true }, 'sent-unconfirmed', "Boost mode was told to turn on, but it hasn't been reported back yet.", exoLag],
  // iaqualink_set_aux
  ['aux confirmed', 'iaqualink_set_aux', { serial: 'IAQ123', aux: 'cleaner', on: true }, 'confirmed', 'Cleaner is on.'],
  ['aux unconfirmed', 'iaqualink_set_aux', { serial: 'IAQ123', aux: 'cleaner', on: true }, 'sent-unconfirmed', "Cleaner was told to turn on, but the panel hasn't shown it yet.", ignoreIaqua],
  ['eXO aux unchanged', 'iaqualink_set_aux', { serial: 'EXO456', aux: '1', on: false }, 'unchanged', 'Aux 1 was already off.'],
  ['eXO aux confirmed', 'iaqualink_set_aux', { serial: 'EXO456', aux: 'aux_2', on: true }, 'confirmed', 'Aux 2 is on.'],
  // iaqualink_set_light
  ['brightness confirmed', 'iaqualink_set_light', { serial: 'IAQ123', aux: 'spa light', brightness: 50 }, 'confirmed', 'Spa Light is set to 50%.'],
  ['brightness unchanged', 'iaqualink_set_light', { serial: 'IAQ123', aux: '3', brightness: 0 }, 'unchanged', 'Spa Light was already set to 0%.'],
  ['brightness unconfirmed', 'iaqualink_set_light', { serial: 'IAQ123', aux: '3', brightness: 50 }, 'sent-unconfirmed', "Spa Light was told to go to 50%, but the panel hasn't shown it yet.", ignoreIaqua],
  ['effect confirmed', 'iaqualink_set_light', { serial: 'IAQ123', aux: '2', effect: 'sky blue' }, 'confirmed', 'Pool Light was set to Sky Blue.'],
  [
    'effect unconfirmed',
    'iaqualink_set_light',
    { serial: 'IAQ123', aux: '2', effect: 'sky blue' },
    'sent-unconfirmed',
    "Pool Light was told to show Sky Blue, but the panel hasn't shown it yet.",
    (h) => {
      h.server.aux.aux_2!.state = '0';
      h.server.iaquaIgnoresCommands = true;
    },
  ],
  // iaqualink_set_temperature
  ['pool set point confirmed', 'iaqualink_set_temperature', { serial: 'IAQ123', pool: 86 }, 'confirmed', 'The pool heater is set to 86°F.'],
  ['both set points confirmed', 'iaqualink_set_temperature', { serial: 'IAQ123', pool: 86, spa: 100 }, 'confirmed', 'The pool heater is set to 86°F and the spa heater to 100°F.'],
  ['set points unchanged', 'iaqualink_set_temperature', { serial: 'IAQ123', pool: 85, spa: 102 }, 'unchanged', 'The pool heater was already set to 85°F and the spa heater to 102°F.'],
  ['spa set point unconfirmed', 'iaqualink_set_temperature', { serial: 'IAQ123', spa: 100 }, 'sent-unconfirmed', "The spa heater was told to go to 100°F, but the panel hasn't shown it yet.", ignoreIaqua],
  ['eXO set point confirmed', 'iaqualink_set_temperature', { serial: 'EXO456', pool: 30 }, 'confirmed', 'The pool heater is set to 30°C.'],
  // iaqualink_set_chlorinator
  ['chlorinator confirmed', 'iaqualink_set_chlorinator', { serial: 'EXO456', percent: 60 }, 'confirmed', 'The chlorinator output is set to 60%.'],
  ['chlorinator unchanged', 'iaqualink_set_chlorinator', { serial: 'EXO456', percent: 50 }, 'unchanged', 'The chlorinator output was already set to 50%.'],
  ['chlorinator unconfirmed', 'iaqualink_set_chlorinator', { serial: 'EXO456', percent: 60 }, 'sent-unconfirmed', "The chlorinator output was told to go to 60%, but it hasn't been reported back yet.", exoLag],
  // iaqualink_set_schedule (eXO)
  ['timer confirmed', 'iaqualink_set_schedule', { serial: 'EXO456', schedule: 'sch3', start: '07:00', stop: '19:00' }, 'confirmed', 'The Filter Pump 1 timer is set to run from 7:00 AM to 7:00 PM.'],
  ['timer rpm confirmed', 'iaqualink_set_schedule', { serial: 'EXO456', schedule: 'vsp_2', start: '08:00', stop: '09:00', rpm: 2000 }, 'confirmed', 'The Filter Pump 2 timer is set to run from 8:00 AM to 9:00 AM at 2000 rpm.'],
  ['timer disabled', 'iaqualink_set_schedule', { serial: 'EXO456', schedule: 'sch1', enabled: false }, 'confirmed', 'The Salt Water Chlorinator 1 timer is off.'],
  ['timer unchanged', 'iaqualink_set_schedule', { serial: 'EXO456', schedule: 'sch3', start: '08:00', stop: '18:00' }, 'unchanged', 'The Filter Pump 1 timer was already set to run from 8:00 AM to 6:00 PM.'],
  ['timer unconfirmed', 'iaqualink_set_schedule', { serial: 'EXO456', schedule: 'sch3', start: '07:00', stop: '18:00' }, 'sent-unconfirmed', "The Filter Pump 1 timer was told to run from 7:00 AM to 6:00 PM, but it hasn't been reported back yet.", exoLag],
  [
    'nameless timer',
    'iaqualink_set_schedule',
    { serial: 'EXO456', schedule: 'sch5', start: '03:00', stop: '04:00' },
    'confirmed',
    'The timer is set to run from 3:00 AM to 4:00 AM.',
    (h) => {
      h.server.shadow.state.reported.schedules.sch5 = { id: 'sch_5', timer: { start: '01:00', end: '02:00' }, enabled: 1 };
    },
  ],
  // iaqualink_set_onetouch
  ['scene confirmed', 'iaqualink_set_onetouch', { serial: 'IAQ123', onetouch: 'spa mode', on: true }, 'confirmed', 'The Spa Mode scene is on.'],
  ['scene unchanged', 'iaqualink_set_onetouch', { serial: 'IAQ123', onetouch: '1', on: false }, 'unchanged', 'The All OFF scene was already off.'],
  // iaqualink_set_pump_speed
  ['pump speed confirmed', 'iaqualink_set_pump_speed', { serial: 'IAQ123', speed: 'spa' }, 'confirmed', 'The pump is running at Spa (3450 rpm).'],
  ['pump speed unchanged', 'iaqualink_set_pump_speed', { serial: 'IAQ123', speed: 'Pool' }, 'unchanged', 'The pump was already running at Pool (2850 rpm).'],
  [
    'pump speed unconfirmed',
    'iaqualink_set_pump_speed',
    { serial: 'IAQ123', speed: 'Spa' },
    'sent-unconfirmed',
    "The pump was told to run at Spa, but the panel hasn't shown it yet.",
    ({ server }) => {
      let presses = 0;
      server.webtouch.afterCommand = (c) => {
        if (c === '18' && server.webtouch.screen === 30 && ++presses === 1) server.webtouch.vspActive = 0;
      };
    },
  ],
  // iaqualink_set_pump_speed_rpm
  ['rpm confirmed', 'iaqualink_set_pump_speed_rpm', { serial: 'IAQ123', speed: 'Speed4', rpm: 2400 }, 'confirmed', 'The Speed4 pump speed is set to 2400 rpm.'],
  ['rpm unchanged', 'iaqualink_set_pump_speed_rpm', { serial: 'IAQ123', speed: 'Pool', rpm: 2850 }, 'unchanged', 'The Pool pump speed was already set to 2850 rpm.'],
  [
    'rpm unconfirmed',
    'iaqualink_set_pump_speed_rpm',
    { serial: 'IAQ123', speed: 'Pool', rpm: 2600 },
    'sent-unconfirmed',
    "The Pool pump speed was told to go to 2600 rpm, but the panel hasn't shown it yet.",
    ({ server }) => {
      server.webtouch.afterCommand = (c) => {
        if (c === '128') server.webtouch.vsp[0]!.rpm = 2700;
      };
    },
  ],
  // iaqualink_add_schedule
  ['add confirmed', 'iaqualink_add_schedule', { serial: 'IAQ123', circuit: 'Pool Light', start: '06:30', stop: '07:00', days: 'Wkdays' }, 'confirmed', 'Added a Pool Light program from 6:30 AM to 7:00 AM on weekdays.'],
  ['add with a vowel', 'iaqualink_add_schedule', { serial: 'IAQ123', circuit: 'Air Blower', start: '18:00', stop: '19:15', days: 'Su' }, 'confirmed', 'Added an Air Blower program from 6:00 PM to 7:15 PM on Sundays.'],
  ['add unchanged', 'iaqualink_add_schedule', { serial: 'IAQ123', circuit: 'cleaner', start: '08:00', stop: '08:30', days: 'Wkends' }, 'unchanged', 'A Cleaner program from 8:00 AM to 8:30 AM on weekends was already on the panel.'],
  ['add unconfirmed', 'iaqualink_add_schedule', { serial: 'IAQ123', circuit: 'Spa', start: '09:00', stop: '10:00', days: 'All' }, 'sent-unconfirmed', "A Spa program from 9:00 AM to 10:00 AM every day was sent, but the panel's schedule doesn't show the change yet.", panelSavesWrongDays],
  // iaqualink_edit_schedule
  ['edit confirmed', 'iaqualink_edit_schedule', { ...cleanerWkends, newStop: '09:00' }, 'confirmed', 'The Cleaner program now runs from 8:00 AM to 9:00 AM on weekends.'],
  ['edit unchanged', 'iaqualink_edit_schedule', { ...cleanerWkends, newStart: '08:00' }, 'unchanged', 'The Cleaner program was already set to run from 8:00 AM to 8:30 AM on weekends.'],
  ['edit run days', 'iaqualink_edit_schedule', { ...cleanerWkends, newDays: 'Sa' }, 'confirmed', 'The Cleaner program now runs from 8:00 AM to 8:30 AM on Saturdays.'],
  // iaqualink_delete_schedule
  ['delete confirmed', 'iaqualink_delete_schedule', cleanerWkends, 'confirmed', 'Deleted the Cleaner program from 8:00 AM to 8:30 AM on weekends.'],
  [
    'delete unconfirmed',
    'iaqualink_delete_schedule',
    cleanerWkends,
    'sent-unconfirmed',
    "The Cleaner program from 8:00 AM to 8:30 AM on weekends was sent for deletion, but the panel's schedule doesn't show the change yet.",
    ({ server }) => {
      // Once the deletion is stored, another program changes at the panel before the re-read.
      server.webtouch.afterCommand = () => {
        if (server.webtouch.saved.length === 3) server.webtouch.saved[0]!.days = 'M';
      };
    },
  ],
];

describe('write results say what each write came to', () => {
  it.each(CASES)('%s', async (_label, tool, args, status, spoken, arrange) => {
    const h = await setup();
    arrange?.(h);
    const { result } = await h.confirmed(tool, args);
    expect(result.status).toBe(status);
    expect(result.spoken).toBe(spoken);
    expect(spoken.length).toBeLessThanOrEqual(WRITE_SPOKEN_MAX - 20);
  });

  it('puts status and spoken first, keeping the tool’s own fields after them', async () => {
    const { confirmed } = await setup();
    const { result } = await confirmed('iaqualink_set_equipment', { serial: 'IAQ123', equipment: 'pool_pump', on: false });
    expect(Object.keys(result).slice(0, 4)).toEqual(['status', 'spoken', 'serial', 'target']);
  });

  it('names the equipment and never the system serial', async () => {
    for (const [, tool, args, , , arrange] of CASES) {
      const h = await setup();
      arrange?.(h);
      const { result } = await h.confirmed(tool, args);
      expect(result.spoken).toBeTypeOf('string');
      expect(result.spoken).not.toContain(String(args.serial));
    }
  });

  it('still returns the write result when a long user label makes the sentence too long to say', async () => {
    const server = new FakeIaqualink();
    server.aux.aux_1!.label = `CLEANER ${'X'.repeat(170)}`;
    const { confirmed } = await setup({ server });
    const { result } = await confirmed('iaqualink_set_aux', { serial: 'IAQ123', aux: '1', on: true });
    expect(result).toMatchObject({ status: 'confirmed', target: 'aux_1', observed: true });
    expect(result).not.toHaveProperty('spoken');
  });
});
