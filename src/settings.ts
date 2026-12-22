/**
 * Anvil-Landmarks' saved settings, and reading older or damaged ones. Settings grow
 * with the build steps (units, travel modes, the Anvil folder); each new one gets a
 * default here, and `dataVersion` rises only when an old value needs changing.
 * Plain code, no Obsidian.
 */

import { NOTE_PROPERTY_KEYS, NotePropertyKey, notePropertyName } from "./scene/note-landmark";
import { SUITE_PREFIX, prefixProblem } from "./kit/properties";
import { TOOLBAR_PLACES, ToolbarPlace } from "./kit/ui/toolbar";
import { formerNamesAfter, readFormerNames } from "./measure/renames";
import { RECENT_COLORS } from "./drawing/model";
import { DEFAULT_ANVIL_FOLDER, cleanAnvilFolder } from "./kit/folders";
import { DECIMALS, Decimals } from "./measure/measure";
import { BUILT_IN_UNITS, OLD_BUILT_IN_NAMES, UnitDef, UnitTweaks, builtInTimes, pluralOf } from "./measure/units";
import { TravelModeDef, defaultTravelModes } from "./measure/travel";
import { Cost, TerrainDef, defaultTerrains, readSavedCost } from "./measure/terrain";
import { GridPreset, readGridPreset } from "./grid-presets";
import { Look, blankLook, readSavedLook } from "./look";

/** Where the scene editor opens, as in Anvil-Layouts: over the workspace, in a window, or in a tab. */
export type EditorMode = "modal" | "window" | "tab";

const EDITOR_MODES: EditorMode[] = ["modal", "window", "tab"];

/** Where a scene's toolbar sits: over the picture, or in a strip above or below it (the kit's). */
export type { ToolbarPlace };

/** When the wheel zooms a scene in a note: with Ctrl or ⌘ held, so the note still scrolls, or always. In its own tab it always zooms. */
export type WheelZoom = "modifier" | "always";
/** What dragging with the middle button does: pans, or a click fits the whole picture, or nothing. */
export type MiddleButton = "pan" | "fit" | "none";
/** What dragging with the right button does: nothing, leaving the menu, or pans. */
export type RightButton = "none" | "pan";

const WHEEL_ZOOMS: WheelZoom[] = ["modifier", "always"];
const MIDDLE_BUTTONS: MiddleButton[] = ["pan", "fit", "none"];
const RIGHT_BUTTONS: RightButton[] = ["none", "pan"];

/** The mouse settings every viewer follows. */
export interface MouseButtons {
	wheel: WheelZoom;
	middleButton: MiddleButton;
	rightButton: RightButton;
}

export const DATA_VERSION = 1;

export interface LandmarksData {
	dataVersion: number;
	editorMode: EditorMode;
	toolbar: ToolbarPlace;
	wheel: WheelZoom;
	middleButton: MiddleButton;
	rightButton: RightButton;
	/** Follow Anvil-Tools' Anvil folder, as SUITE.md asks of every plugin. On by default. */
	useToolsFolder: boolean;
	/** The Anvil folder: Anvil-Tools' while following it, else this plugin's own. */
	folder: string;
	/** The user's own units of length. */
	units: UnitDef[];
	/** Decimal places in measurements. */
	decimals: Decimals;
	/** The user's own units of time. */
	timeUnits: UnitDef[];
	/** Ways of traveling, for travel times. */
	travel: TravelModeDef[];
	/** Terrains, and what they cost each way of traveling. */
	terrains: TerrainDef[];
	/** The user's own grid presets, offered after the built-in ones. */
	gridPresets: GridPreset[];
	/** How landmarks look in every scene, unless a scene's own look says otherwise. */
	look: Look;
	/** The user's changes to built-in units, by the unit's built-in name. */
	builtInUnits: UnitTweaks;
	/** The colors last used in drawings, newest first. */
	recentColors: string[];
	/** Whether the person has been told, once, that notes still use the old property names. */
	oldPropertiesTold: boolean;
	/** What every note property's name starts with, unless it has a name of its own. */
	notePrefix: string;
	/** Names of their own the person gave properties; the rest are the prefix and their name. */
	noteProperties: Partial<Record<NotePropertyKey, string>>;
	/** Names each property had before it was renamed: still read, so no note is left behind. */
	formerNoteProperties: Partial<Record<NotePropertyKey, string[]>>;
}

export function defaultData(): LandmarksData {
	return { dataVersion: DATA_VERSION, editorMode: "modal", toolbar: "over", wheel: "modifier", middleButton: "pan", rightButton: "none", useToolsFolder: true, folder: DEFAULT_ANVIL_FOLDER, units: [], decimals: "auto", timeUnits: [], travel: defaultTravelModes(), terrains: defaultTerrains(), gridPresets: [], look: blankLook(), builtInUnits: {}, recentColors: [], oldPropertiesTold: false, notePrefix: SUITE_PREFIX, noteProperties: {}, formerNoteProperties: {} };
}

/** Saved settings as this version reads them: anything missing or unknown gets its default. */
export function migrateData(saved: unknown): LandmarksData {
	const data = defaultData();
	if (typeof saved !== "object" || saved === null) return data;
	const record = saved as Record<string, unknown>;
	if (EDITOR_MODES.includes(record.editorMode as EditorMode)) data.editorMode = record.editorMode as EditorMode;
	if (TOOLBAR_PLACES.includes(record.toolbar as ToolbarPlace)) data.toolbar = record.toolbar as ToolbarPlace;
	if (WHEEL_ZOOMS.includes(record.wheel as WheelZoom)) data.wheel = record.wheel as WheelZoom;
	if (MIDDLE_BUTTONS.includes(record.middleButton as MiddleButton)) data.middleButton = record.middleButton as MiddleButton;
	if (RIGHT_BUTTONS.includes(record.rightButton as RightButton)) data.rightButton = record.rightButton as RightButton;
	if (typeof record.useToolsFolder === "boolean") data.useToolsFolder = record.useToolsFolder;
	if (typeof record.oldPropertiesTold === "boolean") data.oldPropertiesTold = record.oldPropertiesTold;
	data.folder = cleanAnvilFolder(record.folder);
	if (typeof record.notePrefix === "string" && !prefixProblem(record.notePrefix)) data.notePrefix = record.notePrefix;
	data.noteProperties = readNoteProperties(record.noteProperties);
	data.formerNoteProperties = readFormerNoteProperties(record.formerNoteProperties);
	if (DECIMALS.includes(record.decimals as Decimals)) data.decimals = record.decimals as Decimals;
	if (Array.isArray(record.units)) data.units = record.units.map(readUnitDef).filter((u): u is UnitDef => u !== null);
	if (Array.isArray(record.timeUnits)) data.timeUnits = record.timeUnits.map(readUnitDef).filter((u): u is UnitDef => u !== null);
	if (Array.isArray(record.travel)) data.travel = record.travel.map(readTravelMode).filter((m): m is TravelModeDef => m !== null);
	if (Array.isArray(record.terrains)) data.terrains = record.terrains.map(readTerrain).filter((t): t is TerrainDef => t !== null);
	data.look = readSavedLook(record.look);
	data.builtInUnits = readUnitTweaks(record.builtInUnits);
	if (Array.isArray(record.gridPresets)) data.gridPresets = record.gridPresets.map(readGridPreset).filter((p): p is GridPreset => p !== null);
	if (Array.isArray(record.recentColors)) {
		data.recentColors = record.recentColors.filter((c): c is string => typeof c === "string" && c.trim() !== "").slice(0, RECENT_COLORS);
	}
	// A file from a newer version keeps its number, so going back to an older version
	// and forward again does not run steps twice.
	const from = typeof record.dataVersion === "number" ? record.dataVersion : DATA_VERSION;
	data.dataVersion = Math.max(from, DATA_VERSION);
	// Settings a newer version wrote and this one doesn't know are kept, since this
	// object is what gets written back.
	return Object.assign({}, record, data);
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** Saved property names: only known properties, only names that aren't blank. */
export function readNoteProperties(saved: unknown): Partial<Record<NotePropertyKey, string>> {
	const names: Partial<Record<NotePropertyKey, string>> = {};
	if (typeof saved !== "object" || saved === null) return names;
	for (const key of NOTE_PROPERTY_KEYS) {
		const name = text((saved as Record<string, unknown>)[key]);
		if (name) names[key] = name;
	}
	return names;
}

/** Saved former names: only known properties, each a list of names. */
export function readFormerNoteProperties(saved: unknown): Partial<Record<NotePropertyKey, string[]>> {
	const former: Partial<Record<NotePropertyKey, string[]>> = {};
	if (typeof saved !== "object" || saved === null) return former;
	for (const key of NOTE_PROPERTY_KEYS) {
		const list = (saved as Record<string, unknown>)[key];
		const names = Array.isArray(list) ? [...new Set(list.map(text).filter(Boolean))] : [];
		if (names.length) former[key] = names;
	}
	return former;
}

/** Why text can't be in a property name, or null when it can. */
function nameProblem(name: string): string | null {
	return /[:#[\]{},"'\s]/.test(name) || name.startsWith("-") ? `"${name}" can't be in a property name: no spaces, quotes, or : # [ ] { } ,` : null;
}

/** Why text can't start every property's name, or null when it can: the suite's rule (anvil-kit). */
export { prefixProblem };

/** Keeps a name a property had, so notes that use it still work. */
function keepFormer(data: LandmarksData, key: NotePropertyKey, was: string, now: string): void {
	const former = (data.formerNoteProperties[key] ?? []).filter((n) => n !== now);
	if (was !== now && !former.includes(was)) former.push(was);
	if (former.length) data.formerNoteProperties[key] = former;
	else delete data.formerNoteProperties[key];
}

/**
 * Gives one note property a name of its own, or with a blank name the prefix and its
 * name again. Returns why it can't be, or null when done.
 */
export function renameNoteProperty(data: LandmarksData, key: NotePropertyKey, given: string): string | null {
	const byPrefix = notePropertyName(key, data.notePrefix);
	const name = given.trim() || byPrefix;
	const was = notePropertyName(key, data.notePrefix, data.noteProperties);
	if (name === was) return null;
	const problem = nameProblem(name);
	if (problem) return problem;
	for (const other of NOTE_PROPERTY_KEYS) {
		if (other !== key && notePropertyName(other, data.notePrefix, data.noteProperties) === name) return `${name} already names another landmark property.`;
	}
	keepFormer(data, key, was, name);
	if (name === byPrefix) delete data.noteProperties[key];
	else data.noteProperties[key] = name;
	return null;
}

/** Changes the prefix of every property without a name of its own. Returns why it can't be, or null when done. */
export function setNotePrefix(data: LandmarksData, given: string): string | null {
	const prefix = given.trim();
	if (prefix === data.notePrefix) return null;
	const problem = prefixProblem(prefix);
	if (problem) return problem;
	const after = NOTE_PROPERTY_KEYS.map((key) => notePropertyName(key, prefix, data.noteProperties));
	if (new Set(after).size < after.length) return `With "${prefix}", two landmark properties would have the same name.`;
	for (const key of NOTE_PROPERTY_KEYS) {
		if (data.noteProperties[key]) continue;
		keepFormer(data, key, notePropertyName(key, data.notePrefix), notePropertyName(key, prefix));
	}
	data.notePrefix = prefix;
	return null;
}

/** A saved unit, or null for one without a name. What it equals is dropped if it isn't readable. */
export function readUnitDef(saved: unknown): UnitDef | null {
	if (typeof saved !== "object" || saved === null) return null;
	const record = saved as Record<string, unknown>;
	const name = text(record.name);
	if (!name) return null;
	const equals = record.equals as Record<string, unknown> | null | undefined;
	const amount = typeof equals?.amount === "number" && equals.amount > 0 ? equals.amount : null;
	const unit = text(equals?.unit);
	const def: UnitDef = { name, plural: text(record.plural), symbol: text(record.symbol), equals: amount !== null && unit ? { amount, unit } : null };
	const former = readFormerNames(record.formerNames, name);
	if (former) def.formerNames = former;
	return def;
}

/** A saved travel mode, or null for one without a name. */
export function readTravelMode(saved: unknown): TravelModeDef | null {
	if (typeof saved !== "object" || saved === null) return null;
	const record = saved as Record<string, unknown>;
	const name = text(record.name);
	if (!name) return null;
	const hours = record.hoursPerDay;
	const mode: TravelModeDef = {
		name,
		icon: text(record.icon),
		speed: text(record.speed),
		hoursPerDay: typeof hours === "number" && hours > 0 && hours <= 24 ? hours : null,
	};
	const ground = readSavedCost(record.ground);
	if (ground !== null && ground !== 1) mode.ground = ground;
	const former = readFormerNames(record.formerNames, name);
	if (former) mode.formerNames = former;
	return mode;
}

/** A saved terrain, or null for one without a name or a cost. Modes' costs that can't be read are dropped. */
export function readTerrain(saved: unknown): TerrainDef | null {
	if (typeof saved !== "object" || saved === null) return null;
	const record = saved as Record<string, unknown>;
	const name = text(record.name);
	const cost = readSavedCost(record.cost);
	if (!name || cost === null) return null;
	const modes: Record<string, Cost> = {};
	if (typeof record.modes === "object" && record.modes !== null && !Array.isArray(record.modes)) {
		for (const [mode, value] of Object.entries(record.modes as Record<string, unknown>)) {
			const own = readSavedCost(value);
			if (mode.trim() && own !== null) modes[mode.trim()] = own;
		}
	}
	const terrain: TerrainDef = { name, cost, color: text(record.color), modes };
	const former = readFormerNames(record.formerNames, name);
	if (former) terrain.formerNames = former;
	return terrain;
}

/** Saved changes to built-in units: only for units that are built in, and only what changes something. */
export function readUnitTweaks(saved: unknown): UnitTweaks {
	const tweaks: UnitTweaks = {};
	if (typeof saved !== "object" || saved === null || Array.isArray(saved)) return tweaks;
	const lengths = new Set(BUILT_IN_UNITS.map((d) => d.name));
	const known = new Set([...lengths, ...builtInTimes().defs.map((d) => d.name)]);
	for (const [savedAs, value] of Object.entries(saved as Record<string, unknown>)) {
		const unit = OLD_BUILT_IN_NAMES[savedAs] ?? savedAs;
		if (!known.has(unit) || typeof value !== "object" || value === null) continue;
		const record = value as Record<string, unknown>;
		const tweak = { name: text(record.name), plural: text(record.plural), hidden: lengths.has(unit) && record.hidden === true };
		if (tweak.name || tweak.plural || tweak.hidden) tweaks[unit] = tweak;
	}
	return tweaks;
}

// ------------------------------------------------- units, travel modes, terrains

/** The same name, whatever its case. */
const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Puts an edited unit in the list in place of the one it was, or adds a new one. A
 * renamed unit keeps the names, plural and symbol it had, so scenes, speeds and units
 * written with them still find it, and units of yours defined from it follow it.
 */
export function putUnit(list: UnitDef[], before: UnitDef | null, after: UnitDef): UnitDef[] {
	const unit = { ...after };
	delete unit.formerNames;
	if (before) {
		const former = formerNamesAfter(before, [unit.name, pluralOf(unit), unit.symbol], [before.plural, before.symbol]);
		if (former) unit.formerNames = former;
	}
	const index = before ? list.indexOf(before) : -1;
	const next = list.map((u, i) => (i === index ? unit : u));
	if (index < 0) next.push(unit);
	if (!before) return next;
	// What it was called that it isn't anymore: units equal to it in those words now name it as it is.
	const now = [unit.name, pluralOf(unit), unit.symbol].filter(Boolean);
	const gone = [before.name, pluralOf(before), before.symbol].filter((w) => w && !now.some((n) => sameName(n, w)));
	return next.map((u) =>
		u !== unit && u.equals && gone.some((w) => sameName(w, u.equals?.unit ?? "")) ? { ...u, equals: { ...u.equals, unit: unit.symbol || unit.name } } : u
	);
}

/**
 * Puts an edited travel mode in place of the one it was, or adds a new one. A renamed
 * mode keeps the name it had, so scenes that list it still find it, and terrains'
 * costs for it follow it.
 */
export function putTravelMode(data: Pick<LandmarksData, "travel" | "terrains">, before: TravelModeDef | null, after: TravelModeDef): void {
	const mode = { ...after };
	delete mode.formerNames;
	if (before) {
		const former = formerNamesAfter(before, [mode.name]);
		if (former) mode.formerNames = former;
		if (before.name !== mode.name) {
			for (const terrain of data.terrains) {
				const key = Object.keys(terrain.modes).find((k) => sameName(k, before.name));
				if (key === undefined) continue;
				const cost = terrain.modes[key];
				delete terrain.modes[key];
				terrain.modes[mode.name] = cost;
			}
		}
	}
	const index = before ? data.travel.indexOf(before) : -1;
	if (index >= 0) data.travel[index] = mode;
	else data.travel.push(mode);
}

/**
 * Puts an edited terrain in place of the one it was, or adds a new one. A renamed
 * terrain keeps the name it had, so areas, roads and notes that name it still find it.
 */
export function putTerrain(list: TerrainDef[], before: TerrainDef | null, after: TerrainDef): void {
	const terrain = { ...after };
	delete terrain.formerNames;
	if (before) {
		const former = formerNamesAfter(before, [terrain.name]);
		if (former) terrain.formerNames = former;
	}
	const index = before ? list.indexOf(before) : -1;
	if (index >= 0) list[index] = terrain;
	else list.push(terrain);
}

/** A name for a copy that none in the list has: "Forest 2", "Forest 3". */
export function copyName(name: string, taken: Array<{ name: string }>): string {
	for (let n = 2; ; n++) {
		const next = `${name} ${n}`;
		if (!taken.some((t) => sameName(t.name, next))) return next;
	}
}
