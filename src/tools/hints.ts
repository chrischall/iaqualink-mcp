/**
 * `_meta.mint` hints (the mcp-host context-groups contract), built with the
 * shared `mintMeta` from `@chrischall/mcp-utils/mint`. Inert data to any other
 * client.
 */
import { mintMeta } from '@chrischall/mcp-utils/mint';

const homeMeta = mintMeta('home');

/** What people call the equipment these switches reach. Lowercase, ≤ 8, each ≤ 40 chars. */
export const SWITCH_ALIASES = ['hot tub', 'spa', 'pool', 'heater', 'jets', 'lights'];

/** A read with no system argument (the account's list). */
export const LOOKUP_META = homeMeta('lookup');
/** A read of one system. */
export const SYSTEM_LOOKUP_META = homeMeta('lookup', { subject: 'serial' });
/**
 * The status read: the home group's answer to "what is on or off now", asked
 * once per named system. No `when`: it has no time window.
 */
export const STATUS_META = homeMeta('whats-status', { canonical: true, subject: 'serial', aliases: SWITCH_ALIASES });
/** An on/off or set-point write on one system. */
export const SWITCH_META = homeMeta('turn-on-off', { subject: 'serial', aliases: SWITCH_ALIASES });
/**
 * The equipment switch (`iaqualink_set_equipment`): the one on/off write a host
 * may build the call for, because a pump or a heater is switched back by the
 * same call. `equipment` is a fixed enum of every switchable piece, and `on` a
 * boolean. Lights (a dimmer or an effect), set points and the chlorinator's
 * percentage are not switches of this kind, and aux circuits are named by
 * free text, so they carry no `switch`.
 */
export const EQUIPMENT_SWITCH_META = homeMeta('turn-on-off', {
  subject: 'serial',
  aliases: SWITCH_ALIASES,
  switch: { target: 'equipment', state: 'on' },
});
/** A write that edits a stored program rather than switching equipment. */
export const CHANGE_META = homeMeta('change', { subject: 'serial' });
