/**
 * Units of length, and of time: the built-in ones, and the user's own from settings. A unit either
 * equals some amount of another (`league = 3 mi`) or is a unit of its own (`span`), the
 * root of a family that converts only within itself. See DESIGN.md, "Units".
 * Plain code, no Obsidian, so it's tested on its own.
 */

/**
 * Built-in names before 0.6.0, which spelled the metric lengths the British way. Saved
 * changes to built-in units are kept by name, so these are read as today's.
 */
export const OLD_BUILT_IN_NAMES: Record<string, string> = {
	millimetre: "millimeter",
	centimetre: "centimeter",
	metre: "meter",
	kilometre: "kilometer",
};

/** A unit as settings keep it. */
export interface UnitDef {
	/** "league": how it's named, and how a scene may write it. */
	name: string;
	/** "leagues", or "" for the name with an s. */
	plural: string;
	/** "lea", or "" to write the name out. */
	symbol: string;
	/** What one of it equals, or null for a unit of its own. */
	equals: { amount: number; unit: string } | null;
	/** Names, plurals and symbols it had before a rename: scenes written with them still read. */
	formerNames?: string[];
}

/** A unit found: what it is, and how it stands to the root of its family. */
export interface Unit {
	def: UnitDef;
	/** The family it converts within: "m" for real lengths, or a unit of its own's name. */
	root: string;
	/** How many of the root one of it is. */
	factor: number;
	builtIn: boolean;
}

const real = (name: string, plural: string, symbol: string, meters: number): UnitDef => ({
	name,
	plural,
	symbol,
	equals: symbol === "m" ? null : { amount: meters, unit: "m" },
});

/** The built-in units, all converting to one another through the meter. */
export const BUILT_IN_UNITS: UnitDef[] = [
	real("millimeter", "millimeters", "mm", 0.001),
	real("centimeter", "centimeters", "cm", 0.01),
	real("meter", "meters", "m", 1),
	real("kilometer", "kilometers", "km", 1000),
	real("inch", "inches", "in", 0.0254),
	real("foot", "feet", "ft", 0.3048),
	real("yard", "yards", "yd", 0.9144),
	real("mile", "miles", "mi", 1609.344),
	real("nautical mile", "nautical miles", "nmi", 1852),
];

/** Other ways the built-in lengths are written. */
const LENGTH_SPELLINGS: Record<string, string> = {
	metre: "m",
	metres: "m",
	millimetre: "mm",
	millimetres: "mm",
	centimetre: "cm",
	centimetres: "cm",
	kilometre: "km",
	kilometres: "km",
	nm: "nmi",
	'"': "in",
	"'": "ft",
};

/** A kind of unit: its built-in units, other spellings, and the root they all come to. */
export interface UnitBase {
	defs: UnitDef[];
	spellings: Record<string, string>;
	root: string;
	/** Built-in units, by name, left out of the units offered to show measurements in. */
	hidden?: Set<string>;
}

/** Lengths, through the meter, as they're built in. */
export const LENGTHS: UnitBase = { defs: BUILT_IN_UNITS, spellings: LENGTH_SPELLINGS, root: "m" };

/**
 * A built-in unit as the user has it: written their way ("metre", "metres"), or left
 * out of the menus. Its symbol and size stay, as scenes are written with them. Kept
 * by the unit's built-in name.
 */
export interface UnitTweak {
	/** "" for the built-in name. */
	name: string;
	/** "" for the built-in plural. */
	plural: string;
	/** Left out of the units offered to show measurements in. Lengths only. */
	hidden: boolean;
}

export type UnitTweaks = Record<string, UnitTweak>;

/** The user's changes to built-in units, from settings. */
let tweaks: UnitTweaks = {};

export function setUnitTweaks(changes: UnitTweaks): void {
	tweaks = { ...changes };
}

/**
 * A base with the user's changes: units renamed, their built-in name and plural kept
 * as other spellings so scenes written either way still read, and hidden ones noted.
 */
function tweaked(base: UnitBase): UnitBase {
	const spellings = { ...base.spellings };
	const hidden = new Set<string>();
	const defs = base.defs.map((def) => {
		const tweak = tweaks[def.name];
		if (!tweak) return def;
		const name = tweak.name.trim() || def.name;
		const plural = tweak.plural.trim() || (tweak.name.trim() ? "" : def.plural);
		const changed = { ...def, name, plural };
		const target = def.symbol || name;
		for (const old of [def.name, pluralOf(def)]) {
			if (old.toLowerCase() !== target.toLowerCase()) spellings[old.toLowerCase()] = target;
		}
		if (tweak.hidden) hidden.add(name);
		return changed;
	});
	// A unit of time that equals a renamed one names it by its new name.
	const renamed = new Map(base.defs.map((def, i) => [def.name, defs[i].name]));
	defs.forEach((def, i) => {
		const now = def.equals ? renamed.get(def.equals.unit) : undefined;
		if (def.equals && now && now !== def.equals.unit) defs[i] = { ...def, equals: { ...def.equals, unit: now } };
	});
	for (const [spelling, target] of Object.entries(spellings)) {
		const now = renamed.get(target);
		if (now && now !== target) spellings[spelling] = now;
	}
	return { ...base, defs, spellings, hidden };
}

/** Lengths, through the meter, with the user's changes. */
export function lengths(): UnitBase {
	return tweaked(LENGTHS);
}

const time = (name: string, symbol: string, amount: number, unit: string): UnitDef => ({
	name,
	plural: "",
	symbol,
	equals: unit ? { amount, unit } : null,
});

/**
 * Times, through the second. A day is 24 hours unless a travel mode travels fewer a
 * day: then a day of travel is that many hours, and a week seven of them.
 */
export function timeBase(hoursPerDay: number | null = null): UnitBase {
	return tweaked(builtInTimes(hoursPerDay));
}

/** The built-in units of time, as they're built in. */
export function builtInTimes(hoursPerDay: number | null = null): UnitBase {
	return {
		defs: [
			time("second", "s", 1, ""),
			time("minute", "min", 60, "s"),
			time("hour", "h", 60, "min"),
			time("day", "", hoursPerDay && hoursPerDay > 0 ? hoursPerDay : 24, "h"),
			time("week", "", 7, "day"),
		],
		spellings: { sec: "s", secs: "s", mins: "min", hr: "h", hrs: "h", d: "day", wk: "week", wks: "week" },
		root: "s",
	};
}

export function pluralOf(def: UnitDef): string {
	return def.plural || `${def.name}s`;
}

/** The names a unit had before it was renamed, each with an s too: "league", "leagues". */
function formerSpellings(def: UnitDef): string[] {
	return (def.formerNames ?? []).flatMap((name) => (name.length > 2 && !name.endsWith("s") ? [name, `${name}s`] : [name]));
}

/** The units a vault knows, found by name, plural or symbol. */
export class Units {
	private byText = new Map<string, Unit>();
	private byLower = new Map<string, Unit>();
	/** The units in order: built in, then the user's. */
	readonly all: Unit[] = [];
	/** The user's units that couldn't be worked out, and why. */
	readonly problems: Array<{ name: string; problem: string }> = [];
	/** Built-in units left out of the menus. */
	private hidden: Set<string>;

	constructor(custom: UnitDef[] = [], base: UnitBase = lengths()) {
		this.hidden = base.hidden ?? new Set();
		const defs = new Map<string, { def: UnitDef; builtIn: boolean }>();
		for (const def of base.defs) defs.set(def.symbol || def.name, { def, builtIn: true });
		const lookup = (text: string): { def: UnitDef; builtIn: boolean } | undefined => {
			const spelled = base.spellings[text.toLowerCase()] ?? text;
			for (const entry of defs.values()) {
				const { def } = entry;
				if ([def.name, pluralOf(def), def.symbol].includes(spelled)) return entry;
			}
			for (const entry of defs.values()) {
				const { def } = entry;
				if ([def.name, pluralOf(def), def.symbol].some((t) => t && t.toLowerCase() === spelled.toLowerCase())) return entry;
			}
			for (const entry of defs.values()) {
				if (formerSpellings(entry.def).some((t) => t.toLowerCase() === spelled.toLowerCase())) return entry;
			}
			return undefined;
		};
		for (const def of custom) {
			const name = def.name.trim();
			if (!name) continue;
			if (lookup(name)) {
				this.problems.push({ name, problem: "has the same name as another unit." });
				continue;
			}
			defs.set(`custom:${name}`, { def: { ...def, name }, builtIn: false });
		}
		// Works each one out from what it equals, following the chain to its root.
		const resolved = new Map<UnitDef, Unit | null>();
		const resolve = (def: UnitDef, builtIn: boolean, seen: Set<UnitDef>): Unit | null => {
			if (resolved.has(def)) return resolved.get(def) ?? null;
			if (!def.equals) {
				const unit = { def, root: builtIn ? base.root : def.name, factor: 1, builtIn };
				resolved.set(def, unit);
				return unit;
			}
			const of = lookup(def.equals.unit);
			if (!of || seen.has(of.def) || !(def.equals.amount > 0)) {
				resolved.set(def, null);
				return null;
			}
			seen.add(def);
			const from = resolve(of.def, of.builtIn, seen);
			const unit = from ? { def, root: from.root, factor: def.equals.amount * from.factor, builtIn } : null;
			resolved.set(def, unit);
			return unit;
		};
		for (const { def, builtIn } of defs.values()) {
			const unit = resolve(def, builtIn, new Set());
			if (!unit) {
				const base = def.equals?.unit ?? "";
				this.problems.push({
					name: def.name,
					problem: lookup(base) ? `goes round in a circle through ${base}.` : `equals ${base || "nothing"}, which isn't a unit.`,
				});
				continue;
			}
			this.all.push(unit);
			for (const text of [def.name, pluralOf(def), def.symbol]) {
				if (!text) continue;
				if (!this.byText.has(text)) this.byText.set(text, unit);
				if (!this.byLower.has(text.toLowerCase())) this.byLower.set(text.toLowerCase(), unit);
			}
		}
		for (const [spelling, symbol] of Object.entries(base.spellings)) {
			const unit = this.byText.get(symbol);
			if (unit && !this.byLower.has(spelling)) this.byLower.set(spelling, unit);
		}
		// Names a unit had before a rename, after every name in use, which wins.
		for (const unit of this.all) {
			for (const text of formerSpellings(unit.def)) {
				if (!this.byLower.has(text.toLowerCase())) this.byLower.set(text.toLowerCase(), unit);
			}
		}
	}

	/** A unit by how a scene writes it: "mi", "miles", "League". Null if there's none. */
	find(text: string): Unit | null {
		const trimmed = text.trim();
		return this.byText.get(trimmed) ?? this.byLower.get(trimmed.toLowerCase()) ?? null;
	}

	/** The units menus offer: all but the built-in ones hidden in settings. */
	listed(): Unit[] {
		return this.all.filter((u) => !(u.builtIn && this.hidden.has(u.def.name)));
	}

	/** The units a measurement in this one can be shown in: its family. */
	family(unit: Unit): Unit[] {
		return this.all.filter((u) => u.root === unit.root && (u === unit || !(u.builtIn && this.hidden.has(u.def.name))));
	}
}

/** An amount in one unit, in another of its family. Null when they don't convert. */
export function convert(amount: number, from: Unit, to: Unit): number | null {
	if (from.root !== to.root) return null;
	return (amount * from.factor) / to.factor;
}

/** "3 mi = 1 league": what one unit is, for settings. */
export function describeUnit(def: UnitDef): string {
	if (!def.equals) return `A unit of its own: it converts only to units defined from it.`;
	return `1 ${def.name} = ${def.equals.amount} ${def.equals.unit}`;
}

/** "3 mi", "1 league": how settings write what a unit equals, read back. Null if it isn't one. */
export function readEquals(text: string): { amount: number; unit: string } | null {
	const match = /^(\d+(?:\.\d+)?|\.\d+)\s*(\S.*)$/.exec(text.trim());
	const amount = match ? Number(match[1]) : NaN;
	if (!match || !(amount > 0)) return null;
	return { amount, unit: match[2].trim() };
}
