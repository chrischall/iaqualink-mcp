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
/** A write that edits a stored program rather than switching equipment. */
export const CHANGE_META = homeMeta('change', { subject: 'serial' });
