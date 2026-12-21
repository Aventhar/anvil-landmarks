// Generated from anvil-kit 1.11.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * The Anvil sidebar: one panel in the right sidebar, shared by every Anvil plugin
 * installed. It follows the note in front, and each plugin adds a section to it. See
 * docs/SIDEBAR.md.
 *
 * Obsidian lets only one plugin register a kind of view, so one plugin hosts the
 * panel: the first Anvil plugin to offer. When it unloads, the next one still loaded
 * takes over. Sections are added by each plugin and drawn by whichever hosts.
 *
 * Every plugin bundles its own copy of this file, possibly from different kit
 * versions, so they meet on one object stored on the App under a `Symbol.for` key.
 * Its shape is a contract between copies: only ever add optional parts. A change an
 * older copy would misread needs a new key (sidebar.v2), as the registry's does.
 *
 * This file holds the plain parts, without Obsidian at run time; the panel itself is
 * ui/sidebar-view.ts, imported from there rather than the index so that tests which
 * stand in for Obsidian don't need its views.
 */

import type { App, Plugin, TFile, WorkspaceLeaf } from "obsidian";

/** The panel's view type. The same whoever hosts it, so Obsidian restores it after a restart. */
export const ANVIL_SIDEBAR_VIEW_TYPE = "anvil-sidebar";

/** Where each plugin's sections go: the more particular to the note, the higher. */
export const SIDEBAR_ORDER = { scene: 10, layout: 20, note: 30, vault: 40 } as const;

/** The note the panel follows: the file in front, and its tab. Null file for a tab with none. */
export interface SidebarNote {
	file: TFile | null;
	leaf: WorkspaceLeaf | null;
}

/** What a section can ask of the panel it's drawn in. */
export interface SidebarPanel {
	readonly app: App;
	/** The note followed now. */
	note(): SidebarNote;
	/** Asks every section again whether it shows: call when what this one shows has changed. */
	refresh(): void;
}

/** A section once drawn in a panel: what the panel calls on it later. */
export interface SidebarSectionView {
	/** Whether it has anything for this note. Hidden when it hasn't. */
	shows(note: SidebarNote): boolean;
	/** The panel follows another note, and the section shows: draw for it. */
	update(note: SidebarNote): void;
	/** The panel closes, or the section's plugin unloads. */
	close(): void;
}

/** One plugin's part of the panel. */
export interface SidebarSection {
	/** Unique across the suite: "anvil-landmarks.scene". */
	id: string;
	/** The plugin adding it, by manifest id. */
	plugin: string;
	/** Its heading: "Scene". */
	title: string;
	/** Where it goes; see SIDEBAR_ORDER. */
	order: number;
	/** Folded until the person opens it. */
	foldedAtFirst?: boolean;
	/** Draws the section into `el`, once per panel. */
	open(el: HTMLElement, panel: SidebarPanel): SidebarSectionView;
}

/** A plugin able to host the panel: how it starts hosting, and whether its panel is open. */
export interface SidebarHostOffer {
	/** Registers the panel's view and its command. `reopen`: the last host left with it open. */
	claim(reopen: boolean): void;
	/** Whether a panel is open now, so the next host can open it again. */
	isOpen(): boolean;
}

interface Hub {
	readonly sections: Map<string, SidebarSection>;
	/** Plugins that offered to host, in the order they offered. */
	readonly offers: Map<string, SidebarHostOffer>;
	host: string | null;
	readonly listeners: Set<() => void>;
}

const HUB_KEY = Symbol.for("anvil-suite.sidebar.v1");

function hub(app: App): Hub {
	const holder = app as unknown as Record<symbol, Hub | undefined>;
	let found = holder[HUB_KEY];
	if (!found) {
		found = { sections: new Map(), offers: new Map(), host: null, listeners: new Set() };
		holder[HUB_KEY] = found;
	}
	return found;
}

function announce(h: Hub): void {
	for (const listener of Array.from(h.listeners)) {
		try {
			listener();
		} catch (err) {
			console.error("Anvil: a sidebar listener failed", err);
		}
	}
}

/** Adds a section to the panel until the plugin unloads. */
export function addSidebarSection(plugin: Plugin, section: SidebarSection): void {
	const h = hub(plugin.app);
	h.sections.set(section.id, section);
	announce(h);
	plugin.register(() => {
		if (h.sections.get(section.id) !== section) return;
		h.sections.delete(section.id);
		announce(h);
	});
}

/** The sections added, in their order. */
export function sidebarSections(app: App): SidebarSection[] {
	return Array.from(hub(app).sections.values()).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

/** Calls back whenever a section is added or removed, until `stop` is called. */
export function onSidebarSections(app: App, listener: () => void): () => void {
	const h = hub(app);
	h.listeners.add(listener);
	return () => h.listeners.delete(listener);
}

/** The plugin hosting the panel now, by manifest id; null when none is loaded. */
export function sidebarHost(app: App): string | null {
	return hub(app).host;
}

/**
 * Offers to host the panel. The first plugin to offer hosts it; the rest wait, and
 * when the host unloads the next one takes over, opening the panel again if it was
 * open. Call once, from onload.
 */
export function offerSidebarHost(plugin: Plugin, offer: SidebarHostOffer, later: (run: () => void) => void = (run) => void window.setTimeout(run, 0)): void {
	const h = hub(plugin.app);
	const id = plugin.manifest.id;
	h.offers.set(id, offer);
	if (h.host === null) {
		h.host = id;
		offer.claim(false);
	}
	plugin.register(() => {
		if (h.offers.get(id) === offer) h.offers.delete(id);
		if (h.host !== id) return;
		const reopen = offer.isOpen();
		h.host = null;
		// After the leaving plugin has finished unloading, so its view is gone first.
		later(() => {
			if (h.host !== null) return;
			const next = h.offers.entries().next();
			if (next.done) return;
			const [nextId, nextOffer] = next.value;
			h.host = nextId;
			nextOffer.claim(reopen);
		});
	});
}

/**
 * The sections in the order the person dragged them into. `ids` is every section shown,
 * in its own order; `saved` the order kept from before, which may name sections not
 * installed now and miss ones added since. Those it names take the places of those it
 * names, in its order; the rest stay where their own order puts them.
 */
export function arrangeSections(ids: string[], saved: string[]): string[] {
	const known = new Set(ids);
	const queue = saved.filter((id, i) => known.has(id) && saved.indexOf(id) === i);
	const placed = new Set(queue);
	return ids.map((id) => (placed.has(id) ? (queue.shift() ?? id) : id));
}

/**
 * The order kept after moving one section before or after another. Sections the
 * saved order named that aren't shown now keep their place in it, after those shown.
 */
export function movedSections(shown: string[], saved: string[], moving: string, target: string, after: boolean): string[] {
	const order = shown.filter((id) => id !== moving);
	const at = order.indexOf(target);
	if (at < 0 || !shown.includes(moving)) return [...shown, ...saved.filter((id) => !shown.includes(id))];
	order.splice(after ? at + 1 : at, 0, moving);
	return [...order, ...saved.filter((id) => !shown.includes(id))];
}
