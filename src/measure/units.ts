/**
 * Units of length, and of time: the built-in ones, and the user's own from settings. A unit either
 * equals some amount of another (`league = 3 mi`) or is a unit of its own (`span`), the
 * root of a family that converts only within itself. See DESIGN.md, "Units".
 * Plain code, no Obsidian, so it's tested on its own.
 */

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

const real = (name: string, plural: string, symbol: string, metres: number): UnitDef => ({
	name,
	plural,
	symbol,
	equals: symbol === "m" ? null : { amount: metres, unit: "m" },
});

/** The built-in units, all converting to one another through the metre. */
export const BUILT_IN_UNITS: UnitDef[] = [
	real("millimetre", "millimetres", "mm", 0.001),
	real("centimetre", "centimetres", "cm", 0.01),
	real("metre", "metres", "m", 1),
	real("kilometre", "kilometres", "km", 1000),
	real("inch", "inches", "in", 0.0254),
	real("foot", "feet", "ft", 0.3048),
	real("yard", "yards", "yd", 0.9144),
	real("mile", "miles", "mi", 1609.344),
	real("nautical mile", "nautical miles", "nmi", 1852),
];

/** Other ways the built-in lengths are written. */
const LENGTH_SPELLINGS: Record<string, string> = {
	meter: "m",
	meters: "m",
	millimeter: "mm",
	millimeters: "mm",
	centimeter: "cm",
	centimeters: "cm",
	kilometer: "km",
	kilometers: "km",
	nm: "nmi",
	'"': "in",
	"'": "ft",
};

/** A kind of unit: its built-in units, other spellings, and the root they all come to. */
export interface UnitBase {
	defs: UnitDef[];
	spellings: Record<string, string>;
	root: string;
}

/** Lengths, through the metre. */
export const LENGTHS: UnitBase = { defs: BUILT_IN_UNITS, spellings: LENGTH_SPELLINGS, root: "m" };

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

/** The units a vault knows, found by name, plural or symbol. */
export class Units {
	private byText = new Map<string, Unit>();
	private byLower = new Map<string, Unit>();
	/** The units in order: built in, then the user's. */
	readonly all: Unit[] = [];
	/** The user's units that couldn't be worked out, and why. */
	readonly problems: Array<{ name: string; problem: string }> = [];

	constructor(custom: UnitDef[] = [], base: UnitBase = LENGTHS) {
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
	}

	/** A unit by how a scene writes it: "mi", "miles", "League". Null if there's none. */
	find(text: string): Unit | null {
		const trimmed = text.trim();
		return this.byText.get(trimmed) ?? this.byLower.get(trimmed.toLowerCase()) ?? null;
	}

	/** The units a measurement in this one can be shown in: its family. */
	family(unit: Unit): Unit[] {
		return this.all.filter((u) => u.root === unit.root);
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
