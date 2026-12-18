/**
 * The `spoken` sentence of a write result (mcp-utils `writeResult`): what the
 * write came to, said as it is by a voice client. It names equipment by its
 * human label and never by the system serial, and a write the re-read did not
 * show says it was sent, never the new state.
 */
import type { RawStatus } from '../client.js';
import type { ExoEquipment } from '../exo.js';
import type { IaquaEquipment } from '../iaqua.js';

/** One sentence per write status a tool can answer with. */
export interface Spoken {
  confirmed: string;
  unchanged: string;
  unconfirmed: string;
}

/** Why a sent write is not confirmed yet, by where the state is read back from. */
const NOT_SEEN: Record<RawStatus['kind'], string> = {
  iaqua: "the panel hasn't shown it yet",
  exo: "it hasn't been reported back yet",
};

/**
 * "<subject> is <state>." / "<subject> was already <state>." /
 * "<subject> was told <order>, but <not seen yet>."
 */
export function stateSpoken(kind: RawStatus['kind'], subject: string, state: string, order: string): Spoken {
  return {
    confirmed: `${subject} is ${state}.`,
    unchanged: `${subject} was already ${state}.`,
    unconfirmed: `${subject} was told ${order}, but ${NOT_SEEN[kind]}.`,
  };
}

/** An on/off switch. */
export const switchSpoken = (kind: RawStatus['kind'], subject: string, on: boolean): Spoken =>
  stateSpoken(kind, subject, on ? 'on' : 'off', `to turn ${on ? 'on' : 'off'}`);

/** A value set to a level, e.g. a set point or a percentage. */
export const levelSpoken = (kind: RawStatus['kind'], subject: string, level: string, rest = ''): Spoken =>
  stateSpoken(kind, subject, `set to ${level}${rest}`, `to go to ${level}${rest}`);

/** Each switchable piece of equipment as a person names it. */
export const EQUIPMENT_SUBJECT: Record<IaquaEquipment | ExoEquipment, string> = {
  pool_pump: 'The pool pump',
  spa_pump: 'The spa pump',
  pool_heater: 'The pool heater',
  spa_heater: 'The spa heater',
  solar_heater: 'The solar heater',
  filter_pump: 'The filter pump',
  production: 'Chlorine production',
  boost: 'Boost mode',
  low: 'Low-output mode',
  heating: 'Heating',
};

/** The same names standing alone, as a list shows them: "Pool pump". */
export const EQUIPMENT_LABEL = Object.fromEntries(
  Object.entries(EQUIPMENT_SUBJECT).map(([k, subject]) => [k, subject.replace(/^The (.)/, (_, c: string) => c.toUpperCase())]),
) as typeof EQUIPMENT_SUBJECT;
