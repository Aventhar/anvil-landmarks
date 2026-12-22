/**
 * Sharing units, travel modes, terrains and grid presets. Each list has its own Export
 * and Import in settings, as every list in the suite does: a file in the Exports
 * folder tagged with its kind (anvil-kit's exchange), and importing adds what it
 * holds, the same skipped and one whose name is taken as "Name (imported)". Files
 * from before 1.8.0, one `<name>.units.json` holding any of the lists, still import.
 * A scene package carries the definitions its scene uses, and adds those missing
 * (planImport, applyImport). See DESIGN.md, "Units and travel modes live in settings".
 * Plain code, no Obsidian, so it's tested on its own.
 */

import { TerrainDef } from "./terrain";
import { TravelModeDef } from "./travel";
import { UnitDef } from "./units";
import { GridPreset } from "../grid-presets";
import { ExchangeKind, importedName, readExchange as readKitExchange } from "../kit/exchange";
import { withoutFormerNames } from "./renames";

/** What a file from before 1.8.0 says it is: any of the lists, in one file. Still read. */
export const EXCHANGE_KIND = "anvil-landmarks-units";
export const EXCHANGE_VERSION = 1;

export interface Definitions {
	units: UnitDef[];
	timeUnits: UnitDef[];
	travel: TravelModeDef[];
	terrains: TerrainDef[];
	grids: GridPreset[];
}

/** One thing a file can hold. */
export type Definition = UnitDef | TravelModeDef | TerrainDef | GridPreset;

export type Section = keyof Definitions;

export const SECTIONS: Array<{ key: Section; one: string; many: string }> = [
	{ key: "units", one: "unit", many: "units" },
	{ key: "timeUnits", one: "unit of time", many: "units of time" },
	{ key: "travel", one: "travel mode", many: "travel modes" },
	{ key: "terrains", one: "terrain", many: "terrains" },
	{ key: "grids", one: "grid preset", many: "grid presets" },
];

/** How each kind of thing is read from a file. */
export interface Readers {
	unit: (saved: unknown) => UnitDef | null;
	mode: (saved: unknown) => TravelModeDef | null;
	terrain: (saved: unknown) => TerrainDef | null;
	grid: (saved: unknown) => GridPreset | null;
}

/**
 * A file from before 1.8.0's definitions, read with the same care as settings: what
 * can't be read is left out. A problem when it isn't such a file at all.
 */
export function readExchange(text: string, readers: Readers): { definitions: Definitions } | { problem: string } {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return { problem: "isn't JSON, so it can't be read." };
	}
	const record = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
	if (!record || record.kind !== EXCHANGE_KIND) return { problem: "isn't a file of Anvil-Landmarks units, travel modes, terrains and grid presets." };
	const list = <T>(value: unknown, read: (saved: unknown) => T | null): T[] =>
		Array.isArray(value) ? value.map(read).filter((v): v is T => v !== null) : [];
	return {
		definitions: {
			units: list(record.units, readers.unit),
			timeUnits: list(record.timeUnits, readers.unit),
			travel: list(record.travel, readers.mode),
			terrains: list(record.terrains, readers.terrain),
			grids: list(record.grids, readers.grid),
		},
	};
}

/** One thing a file holds, and what importing does with it. */
export interface Incoming {
	section: Section;
	item: Definition;
	/** New here: added. The same as one here: skipped. Different from one of the same name: the user chooses. */
	status: "new" | "same" | "different";
}

const sameItem = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const nameOf = (item: Definition): string => item.name.toLowerCase();

/** What importing a file would do, item by item. */
export function planImport(mine: Definitions, theirs: Definitions): Incoming[] {
	const plan: Incoming[] = [];
	for (const { key } of SECTIONS) {
		for (const item of theirs[key]) {
			const here = (mine[key] as Definition[]).find((m) => nameOf(m) === nameOf(item));
			plan.push({ section: key, item, status: !here ? "new" : sameItem(here, item) ? "same" : "different" });
		}
	}
	return plan;
}

/** For a different one: keep yours, take theirs, or keep both, theirs under another name. */
export type Choice = "mine" | "theirs" | "both";

/** A name not taken in the section: "Horse 2", "Horse 3". */
function freeName(name: string, taken: Array<{ name: string }>): string {
	for (let n = 2; ; n++) {
		const next = `${name} ${n}`;
		if (!taken.some((t) => t.name.toLowerCase() === next.toLowerCase())) return next;
	}
}

/** The definitions after importing, with each different one as chosen. Counts what happened. */
export function applyImport(
	mine: Definitions,
	plan: Incoming[],
	choices: Map<Incoming, Choice>
): { definitions: Definitions; added: number; replaced: number; skipped: number } {
	const result: Definitions = { units: [...mine.units], timeUnits: [...mine.timeUnits], travel: [...mine.travel], terrains: [...mine.terrains], grids: [...mine.grids] };
	let added = 0;
	let replaced = 0;
	let skipped = 0;
	for (const incoming of plan) {
		const list = result[incoming.section] as Definition[];
		const choice = incoming.status === "different" ? (choices.get(incoming) ?? "mine") : null;
		if (incoming.status === "same" || choice === "mine") {
			skipped++;
		} else if (incoming.status === "new") {
			list.push(incoming.item);
			added++;
		} else if (choice === "theirs") {
			const at = list.findIndex((m) => nameOf(m) === nameOf(incoming.item));
			list[at] = incoming.item;
			replaced++;
		} else {
			list.push({ ...incoming.item, name: freeName(incoming.item.name, list) });
			added++;
		}
	}
	return { definitions: result, added, replaced, skipped };
}

// ------------------------------------------------------------ one list at a time

/** The lists settings export and import, each on its own. */
export type ListKey = "units" | "travel" | "terrains" | "grids";

/** Each list: its kind of file, the sections it holds, and its name for a file and a sentence. */
export const LISTS: Record<ListKey, { kind: ExchangeKind; sections: Section[]; file: string; one: string }> = {
	units: {
		kind: { kind: "anvil-landmarks/units", format: 1, what: "units", plugin: "Anvil-Landmarks" },
		sections: ["units", "timeUnits"],
		file: "Units",
		one: "unit",
	},
	travel: {
		kind: { kind: "anvil-landmarks/travel-modes", format: 1, what: "travel modes", plugin: "Anvil-Landmarks" },
		sections: ["travel"],
		file: "Travel modes",
		one: "travel mode",
	},
	terrains: {
		kind: { kind: "anvil-landmarks/terrains", format: 1, what: "terrains", plugin: "Anvil-Landmarks" },
		sections: ["terrains"],
		file: "Terrains",
		one: "terrain",
	},
	grids: {
		kind: { kind: "anvil-landmarks/grid-presets", format: 1, what: "grid presets", plugin: "Anvil-Landmarks" },
		sections: ["grids"],
		file: "Grid presets",
		one: "grid preset",
	},
};

/** What an export of one list holds: its sections, as settings keep them. */
export function listBody(definitions: Definitions, list: ListKey): Record<string, unknown> {
	return Object.fromEntries(LISTS[list].sections.map((key) => [key, definitions[key]]));
}

const NONE: Definitions = { units: [], timeUnits: [], travel: [], terrains: [], grids: [] };

/**
 * One list's definitions from a file: an export of that list, or a file from before
 * 1.8.0 holding it among others. A problem when it's neither, or holds none of it.
 */
export function readList(text: string, list: ListKey, readers: Readers): { definitions: Definitions } | { problem: string } {
	const { kind, sections } = LISTS[list];
	const current = readKitExchange(text, kind);
	let read: { definitions: Definitions } | { problem: string };
	if ("body" in current) {
		read = readExchange(JSON.stringify({ ...current.body, kind: EXCHANGE_KIND }), readers);
	} else {
		const old = readExchange(text, readers);
		// Neither: say why as the suite's exchange does.
		if ("problem" in old) return current;
		read = old;
	}
	if ("problem" in read) return read;
	const definitions = { ...NONE };
	for (const key of sections) (definitions as Record<Section, Definition[]>)[key] = read.definitions[key];
	if (sections.every((key) => definitions[key].length === 0)) return { problem: `This file has no ${kind.what} in it.` };
	return { definitions };
}

/**
 * Adds a file's definitions to yours, the suite's way: one you have already, the
 * same, is skipped; one whose name you use for another comes in as "Name (imported)",
 * so nothing of yours changes. A unit renamed so loses its plural and symbol, which
 * would be another's. `taken` says whether a name is used elsewhere (a built-in unit or
 * grid preset). Returns the lists after, and the names added.
 */
export function addImported(
	mine: Definitions,
	theirs: Definitions,
	taken: (section: Section, name: string) => boolean = () => false
): { definitions: Definitions; added: string[]; skipped: number } {
	const result: Definitions = { units: [...mine.units], timeUnits: [...mine.timeUnits], travel: [...mine.travel], terrains: [...mine.terrains], grids: [...mine.grids] };
	const added: string[] = [];
	let skipped = 0;
	for (const { key } of SECTIONS) {
		const list = result[key] as Definition[];
		for (const item of theirs[key]) {
			const here = list.find((m) => nameOf(m) === nameOf(item));
			if (here && sameItem(withoutFormerNames(here), withoutFormerNames(item))) {
				skipped++;
				continue;
			}
			const name = importedName(item.name, (n) => taken(key, n) || list.some((m) => m.name.toLowerCase() === n.toLowerCase()));
			const copy = withoutFormerNames(item) as Definition;
			copy.name = name;
			if (name !== item.name && "plural" in copy) Object.assign(copy, { plural: "", symbol: "" });
			list.push(copy);
			added.push(name);
		}
	}
	return { definitions: result, added, skipped };
}
