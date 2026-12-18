/**
 * Sharing units, travel modes, terrains and grid presets: a `<name>.units.json` file holds some or all of
 * them, and importing one adds what it holds. As across the suite, importing never
 * silently replaces anything: what's the same is skipped, and what has the same name
 * but a different definition is listed for the user to choose. See DESIGN.md, "Units
 * and travel modes live in settings". Plain code, no Obsidian, so it's tested on its own.
 */

import { TerrainDef } from "./terrain";
import { TravelModeDef } from "./travel";
import { UnitDef } from "./units";
import { GridPreset } from "../grid-presets";

/** What a file says it is, so a file from elsewhere isn't mistaken for one. */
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

/** The file's text, for the sections chosen. */
export function exportText(definitions: Definitions, sections: Section[]): string {
	const file: Record<string, unknown> = { kind: EXCHANGE_KIND, version: EXCHANGE_VERSION };
	for (const { key } of SECTIONS) if (sections.includes(key)) file[key] = definitions[key];
	return `${JSON.stringify(file, null, "\t")}\n`;
}

/**
 * A file's definitions, read with the same care as settings: what can't be read is
 * left out. A problem when it isn't such a file at all.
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
