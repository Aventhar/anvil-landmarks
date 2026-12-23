// Generated from anvil-kit 1.17.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Settings tabs drawn the same way in every Anvil plugin: groups as bordered cards, the
 * palette's Colors list, a row grayed out while it can't be used, a warning for settings
 * a newer version saved. Each plugin used to carry its own copy (Anvil-Layouts' asCards,
 * Landmarks' lm-settings-card, Chronicles' ac-settings-card).
 */

import { App, Notice, Setting, SettingDefinitionItem, SettingDefinitionList } from "obsidian";
import type { PaletteStore } from "../palette-store";
import { drawPaletteRow, PALETTE_DELETE_DETAIL } from "./color-picker";
import { confirmDelete } from "./confirm";
import { paletteExchangeButtons } from "./exchange";

/** Class for a setting that can't be used now, such as following Anvil-Tools while it's off. */
export const SETTING_UNAVAILABLE = "anvil-setting-unavailable";
/** Class for a setting whose description says what's wrong with it. */
export const SETTING_PROBLEM = "anvil-setting-problem";

type Group = SettingDefinitionItem & { type: "group" | "list"; heading?: string; cls?: string };

const isGroup = (item: SettingDefinitionItem | undefined): item is Group =>
	item !== undefined && "type" in item && (item.type === "group" || item.type === "list");

/**
 * Marks each settings group as a card, bordered as in every Anvil plugin's settings.
 * A group with no heading continues the one above it, so it is marked to sit close to
 * it, and the one above is marked as joined to it. A group's own cls is kept.
 */
export function asCards(items: SettingDefinitionItem[]): SettingDefinitionItem[] {
	return items.map((item, index) => {
		if (!isGroup(item)) return item;
		const own = item.cls ? ` ${item.cls}` : "";
		if (!item.heading) return { ...item, cls: `anvil-settings-card-continued${own}` };
		const next = items[index + 1];
		const joined = isGroup(next) && !next.heading;
		return { ...item, cls: `${joined ? "anvil-settings-card-joined" : "anvil-settings-card"}${own}` };
	});
}

export interface PaletteListOptions {
	app: App;
	palette: PaletteStore;
	/** "Anvil-Layouts": named in the newer-version line. */
	pluginName: string;
	/** Where exports go: the Anvil folder's Exports. */
	exportsFolder: () => string;
	/** Redraw the tab after a change that adds or removes rows. */
	changed: () => void;
	/** Said under the heading's first row, if anything. */
	desc?: string;
}

/**
 * The Colors list, the same in every plugin's settings: the palette's colors, each
 * renamed, recolored or deleted in place, a + to add one, and Export and import last.
 */
export function paletteListDefinition(options: PaletteListOptions): SettingDefinitionList {
	const { app, palette, pluginName, changed } = options;
	const locked = palette.readOnly;
	return {
		type: "list",
		id: "colors",
		heading: "Colors",
		emptyState: "No colors yet. Add one with +, or import a palette below.",
		addItem: locked
			? undefined
			: {
					name: "Add color",
					action: () => void palette.add("New color", "#888888").then(changed),
				},
		items: [
			...(locked
				? [
						{
							name: "Saved by a newer version",
							desc: `An Anvil plugin newer than this one saved these colors. Update ${pluginName} to change them.`,
						},
					]
				: []),
			...palette.colors().map((color, index) => ({
				id: color.id,
				name: color.name,
				desc: index === 0 && options.desc ? options.desc : undefined,
				render: (setting: Setting) =>
					drawPaletteRow(setting, palette, color, {
						confirmDelete: () => confirmDelete(app, color.name, PALETTE_DELETE_DETAIL),
						changed,
					}),
			})),
			{
				id: "colors-exchange",
				name: "Export and import colors",
				desc: "Take this palette to another vault, or bring one in. Colors you have already are skipped.",
				render: (setting: Setting) => paletteExchangeButtons(setting, app, palette, options.exportsFolder, changed),
			},
		],
	};
}

/**
 * Says, once, that settings were saved by a newer version of the plugin, so what they
 * hold may not all be understood. Call after reading them, with the version saved and
 * the version this plugin writes.
 */
export function warnIfNewer(pluginName: string, saved: number, known: number): boolean {
	if (saved <= known) return false;
	new Notice(
		`${pluginName}: these settings were saved by a newer version of the plugin. ` +
			"Update it to be sure everything they hold is understood."
	);
	return true;
}

/** Obsidian's settings window, which its public API doesn't describe. */
interface SettingsWindow {
	open(): void;
	openTabById(id: string): unknown;
}

const settingsWindow = (app: App): SettingsWindow | null => {
	const setting = (app as unknown as { setting?: Partial<SettingsWindow> }).setting;
	return typeof setting?.open === "function" && typeof setting.openTabById === "function" ? (setting as SettingsWindow) : null;
};

/** Whether a plugin's settings can be opened directly here. */
export const canOpenPluginSettings = (app: App): boolean => settingsWindow(app) !== null;

/** Opens Settings on a plugin's tab, by its manifest id. */
export function openPluginSettings(app: App, pluginId: string): void {
	const setting = settingsWindow(app);
	if (!setting) return;
	setting.open();
	setting.openTabById(pluginId);
}

/** A plugin's name as its manifest gives it, or its id. */
export function pluginName(app: App, pluginId: string): string {
	const manifests = (app as unknown as { plugins?: { manifests?: Record<string, { name?: string } | undefined> } }).plugins?.manifests;
	return manifests?.[pluginId]?.name ?? pluginId;
}
