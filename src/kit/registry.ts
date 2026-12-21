// Generated from anvil-kit 1.11.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * How Anvil plugins find each other.
 *
 * Each plugin bundles its own copy of this file, so several copies run in the same
 * app at once, possibly from different kit versions. They meet on one object stored
 * on the App under a `Symbol.for` key, which every copy resolves to the same symbol.
 *
 * The registry's shape is therefore a contract between copies, not an internal
 * detail. Never change `Registry` in a way an older copy would misread: add a new
 * key (registry.v2) and keep publishing to the old one instead.
 *
 * This goes through no private Obsidian API. Reaching for `app.plugins` would tie
 * the suite to internals that can change in any Obsidian release.
 */

import type { App, Plugin } from "obsidian";

/** What every Anvil plugin's API carries, whatever else it offers. */
export interface AnvilApi {
	/** The plugin's id, as in its manifest.json: "anvil-layouts". */
	readonly plugin: string;
	/** The plugin's own version, from its manifest. For messages, not for checks. */
	readonly pluginVersion: string;
	/**
	 * The API's major version. Raised only for a change that would break a caller;
	 * additions keep the number, and callers test for a newer method before using it.
	 */
	readonly apiVersion: number;
}

type Listener = (id: string, api: AnvilApi | null) => void;

interface Registry {
	readonly apis: Map<string, AnvilApi>;
	readonly listeners: Set<Listener>;
}

const REGISTRY_KEY = Symbol.for("anvil-suite.registry.v1");

function registry(app: App): Registry {
	const host = app as unknown as Record<symbol, Registry | undefined>;
	let found = host[REGISTRY_KEY];
	if (!found) {
		found = { apis: new Map(), listeners: new Set() };
		host[REGISTRY_KEY] = found;
	}
	return found;
}

function announce(reg: Registry, id: string, api: AnvilApi | null): void {
	// Copied first: a listener that unsubscribes while being called must not skip
	// the one after it.
	for (const listener of Array.from(reg.listeners)) {
		try {
			listener(id, api);
		} catch (err) {
			// One plugin's faulty listener must not stop the others hearing the news.
			console.error(`Anvil: a listener failed on news of ${id}`, err);
		}
	}
}

/**
 * Makes a plugin's API available to the rest of the suite until the plugin unloads.
 * Call it from onload, once everything the API touches is ready.
 */
export function publishApi(plugin: Plugin, api: AnvilApi): void {
	const reg = registry(plugin.app);
	reg.apis.set(api.plugin, api);
	announce(reg, api.plugin, api);
	plugin.register(() => {
		// A reload can publish the new copy before the old one's cleanup runs.
		if (reg.apis.get(api.plugin) !== api) return;
		reg.apis.delete(api.plugin);
		announce(reg, api.plugin, null);
	});
}

/**
 * Another Anvil plugin's API, if it is enabled and speaks the major version asked
 * for. Null otherwise: a caller should work, perhaps with less, without it.
 *
 * Read it when needed rather than keeping it: the plugin can be disabled at any
 * time. Use onApi to react to it arriving or leaving.
 */
export function getApi<T extends AnvilApi>(app: App, id: string, apiVersion: number): T | null {
	const api = registry(app).apis.get(id);
	return api && api.apiVersion === apiVersion ? (api as T) : null;
}

/**
 * Calls back with another plugin's API now and whenever it arrives or leaves, until
 * the calling plugin unloads. Plugins load in no fixed order, so this, not a single
 * getApi in onload, is how to depend on one.
 */
export function onApi<T extends AnvilApi>(
	plugin: Plugin,
	id: string,
	apiVersion: number,
	callback: (api: T | null) => void
): void {
	const reg = registry(plugin.app);
	const listener: Listener = (changed, api) => {
		if (changed !== id) return;
		callback(api && api.apiVersion === apiVersion ? (api as T) : null);
	};
	reg.listeners.add(listener);
	plugin.register(() => reg.listeners.delete(listener));
	callback(getApi<T>(plugin.app, id, apiVersion));
}
