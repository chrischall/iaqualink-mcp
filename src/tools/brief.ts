/**
 * The status read's `view: "brief"`: what is on or off right now, one line per
 * switchable thing (`Spa heater — no date — off`), as a host composing a spoken
 * answer reads it. Temperatures, set points and chemistry are left out: they
 * are not on or off.
 *
 * "On" is what the set_* tools call on (`isOn`, `AuxDevice.on`, an eXO 1), so
 * this view and a write never disagree. What cannot be known — an offline
 * system, a panel still starting, a state this server does not recognise — is
 * an `-- error:` note, never "off" and never "none".
 */
import { NO_DATE, briefLine, briefResult } from '@chrischall/mcp-utils';
import type { RawStatus } from '../client.js';
import { EXO_EQUIPMENT, exoObserved, parseShadow } from '../exo.js';
import { IAQUA_EQUIPMENT, isOn, parseDevices, parseHome, stateLabel } from '../iaqua.js';
import { EQUIPMENT_LABEL } from './spoken.js';

const OFFLINE = 'the system is offline, so its state is unknown';
const NOT_READY = 'the panel has not reported its state yet; try again shortly';
const WHO_WROTE = "Circuit names are typed by the system's owner.";

/** `on` is undefined when the reported state is not one this server knows. */
interface Switchable {
  name: string;
  on: boolean | undefined;
}

/** iAqualink's own state codes (`stateLabel` passes anything else through). */
const known = (state: string): boolean => stateLabel(state) !== state;

function iaquaSwitches(raw: Extract<RawStatus, { kind: 'iaqua' }>): { items: Switchable[]; errors: string[] } {
  const home = parseHome(raw.home);
  const devices = parseDevices(raw.devices);
  if (!home.online || !devices.online) return { items: [], errors: [OFFLINE] };
  const items: Switchable[] = [];
  for (const name of IAQUA_EQUIPMENT) {
    const state = home.entries[name];
    // Absent or blank: this system does not have it.
    if (state) items.push({ name: EQUIPMENT_LABEL[name], on: known(state) ? isOn(state) : undefined });
  }
  for (const a of devices.aux) items.push({ name: a.label, on: known(a.state) ? a.on : undefined });
  return { items, errors: !home.ready || devices.stale ? [NOT_READY] : [] };
}

const binary = (v: unknown): boolean | undefined => (v === 1 ? true : v === 0 ? false : undefined);

function exoSwitches(raw: Extract<RawStatus, { kind: 'exo' }>): { items: Switchable[]; errors: string[] } {
  const shadow = parseShadow(raw.shadow);
  // The shadow keeps the last report of a disconnected system; that is not "now".
  if (shadow.connection !== null && shadow.connection !== 'connected') return { items: [], errors: [OFFLINE] };
  const items: Switchable[] = [];
  for (const name of EXO_EQUIPMENT) {
    const state = exoObserved(shadow, { kind: 'equipment', name, on: true });
    if (state !== undefined) items.push({ name: EQUIPMENT_LABEL[name], on: binary(state) });
  }
  for (const a of shadow.aux) items.push({ name: `Aux ${a.aux}`, on: binary(shadow.swc[a.name].state) });
  return { items, errors: [] };
}

export function briefStatus(raw: RawStatus) {
  const { items, errors } = raw.kind === 'iaqua' ? iaquaSwitches(raw) : exoSwitches(raw);
  const lines = items.flatMap((i) => (i.on === undefined ? [] : [briefLine({ title: i.name, date: NO_DATE, status: i.on ? 'on' : 'off' })]));
  const unread = items.flatMap((i) => (i.on === undefined ? [`the state of ${i.name} could not be read`] : []));
  return briefResult(lines, { errors: [...errors, ...unread], whoWrote: WHO_WROTE });
}
