// Generated from anvil-kit 1.4.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * The suite's palette: named colours shared by every Anvil plugin, kept in one file
 * in the Anvil folder (`Palettes/palette.json`). See SUITE.md, Data.
 *
 * A colour setting names a palette colour as a CSS variable with the colour as its
 * fallback: `var(--anvil-color-deep-ink, #223344)`. The kit defines the variables on
 * every window from the file, so changing a colour changes everything using it; the
 * fallback travels in exports, and shows wherever the palette lacks the colour.
 * Anvil-Layouts named them `--al-color-<id>` before the palette was shared: those
 * are still read, and defined as the same colours.
 *
 * This file is plain code, no Obsidian: ids, references, the file's format, merging.
 * The store that reads and writes the file is palette-store.ts.
 */

/** A named colour. */
export interface PaletteColor {
	/** Stable, so renaming a colour leaves every reference to it alone. */
	id: string;
	name: string;
	/** Any CSS colour. */
	value: string;
}

/** The palette file's format: raised only for a change an older kit would misread. */
export const PALETTE_FORMAT = 1;
/** The palette file, in the Anvil folder's Palettes subfolder. */
export const PALETTE_FILE = "palette.json";

/** The variables palette colours are defined as. */
export const PALETTE_PREFIX = "--anvil-color-";
/** Earlier names for the same variables, still read and defined: Anvil-Layouts' before 2.3.0. */
export const LEGACY_PALETTE_PREFIXES = ["--al-color-"];

const ALL_PREFIXES = [PALETTE_PREFIX, ...LEGACY_PALETTE_PREFIXES];

export function cssVariable(id: string): string {
	return `${PALETTE_PREFIX}${id}`;
}

/** What a colour setting stores for a palette colour. */
export function paletteReference(color: PaletteColor): string {
	return `var(${cssVariable(color.id)}, ${color.value})`;
}

/** A readable id unique among `existing`: "Deep ink" → "deep-ink". */
export function colorIdFor(name: string, existing: PaletteColor[]): string {
	const base =
		name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "") || "color";
	const taken = new Set(existing.map((c) => c.id));
	let id = base;
	for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
	return id;
}

/** A palette colour named in a CSS value. */
export interface ColorReference {
	id: string;
	fallback?: string;
	/** Under an earlier name: `--al-color-…`. */
	legacy: boolean;
	start: number;
	/** One past the closing parenthesis. */
	end: number;
}

const escape = (text: string): string => text.replace(/[-]/g, "\\-");

/**
 * The palette references in a CSS value, under either name. Read with a scanner
 * rather than a regular expression, because a fallback can hold parentheses of its
 * own: rgba(0, 0, 0, 0.5).
 */
export function colorReferencesIn(value: string): ColorReference[] {
	const found: ColorReference[] = [];
	const opener = new RegExp(`var\\(\\s*(${ALL_PREFIXES.map(escape).join("|")})([a-z0-9-]+)\\s*`, "g");
	let match: RegExpExecArray | null;
	while ((match = opener.exec(value))) {
		let at = match.index + match[0].length;
		let fallback: string | undefined;
		if (value[at] === ",") {
			let depth = 0;
			const from = at + 1;
			for (; at < value.length; at++) {
				const ch = value[at];
				if (ch === "(") depth++;
				else if (ch === ")") {
					if (depth === 0) break;
					depth--;
				}
			}
			fallback = value.slice(from, at).trim() || undefined;
		}
		if (value[at] !== ")") continue;
		found.push({ id: match[2], fallback, legacy: match[1] !== PALETTE_PREFIX, start: match.index, end: at + 1 });
		opener.lastIndex = at + 1;
	}
	return found;
}

/** A value with each palette reference replaced by what `replace` gives for it; unchanged when it gives null. */
export function rewriteReferences(value: string, replace: (ref: ColorReference) => string | null): string {
	let out = value;
	for (const ref of colorReferencesIn(value).reverse()) {
		const next = replace(ref);
		if (next !== null) out = out.slice(0, ref.start) + next + out.slice(ref.end);
	}
	return out;
}

/**
 * A value with its references brought up to date: under today's name, with each
 * colour's value as it is now as the fallback. A colour the palette lacks is left
 * as it was.
 */
export function currentReferences(value: string, palette: PaletteColor[]): string {
	const byId = new Map(palette.map((c) => [c.id, c]));
	return rewriteReferences(value, (ref) => {
		const color = byId.get(ref.id);
		if (color) return paletteReference(color);
		return ref.legacy ? `var(${cssVariable(ref.id)}${ref.fallback ? `, ${ref.fallback}` : ""})` : null;
	});
}

/** A value with a colour's references replaced by its value: what deleting a colour does, so nothing changes how it looks. */
export function bakeReferences(value: string, color: Pick<PaletteColor, "id" | "value">): string {
	return rewriteReferences(value, (ref) => (ref.id === color.id ? color.value : null));
}

/** The palette colours named in `values` that `palette` lacks, made from their fallbacks: what an import adds. */
export function missingColors(values: Iterable<string>, palette: PaletteColor[]): PaletteColor[] {
	const have = new Set(palette.map((c) => c.id));
	const added = new Map<string, PaletteColor>();
	for (const value of values) {
		for (const ref of colorReferencesIn(value)) {
			if (have.has(ref.id) || added.has(ref.id) || !ref.fallback) continue;
			const words = ref.id.replace(/-+/g, " ");
			added.set(ref.id, { id: ref.id, name: words.charAt(0).toUpperCase() + words.slice(1), value: ref.fallback });
		}
	}
	return Array.from(added.values());
}

/** The declarations that define the palette on a page, under every name: "--anvil-color-accent: #b33". */
export function paletteDeclarations(palette: PaletteColor[]): Array<[string, string]> {
	return palette.flatMap((color) => ALL_PREFIXES.map((prefix): [string, string] => [`${prefix}${color.id}`, color.value]));
}

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The palette file's text, read. What can't be read is left out and said: an entry
 * without a usable id or value, or one repeating an id. A file from a newer kit is
 * read as far as it can be, and `newer` says so, so it's never written over blindly.
 */
export function readPaletteFile(text: string): { colors: PaletteColor[]; problems: string[]; newer: boolean } {
	const problems: string[] = [];
	let parsed: unknown;
	try {
		parsed = text.trim() ? JSON.parse(text) : { format: PALETTE_FORMAT, colors: [] };
	} catch {
		return { colors: [], problems: ["The palette file isn't valid JSON."], newer: false };
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		return { colors: [], problems: ["The palette file doesn't hold a palette."], newer: false };
	}
	const record = parsed as Record<string, unknown>;
	const format = typeof record.format === "number" ? record.format : PALETTE_FORMAT;
	const colors: PaletteColor[] = [];
	const list = Array.isArray(record.colors) ? record.colors : [];
	list.forEach((item, index) => {
		const entry = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
		const id = typeof entry.id === "string" ? entry.id.trim() : "";
		const value = typeof entry.value === "string" ? entry.value.trim() : "";
		const name = typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : id;
		if (!ID.test(id) || !value || /[;{}]/.test(value)) {
			problems.push(`Colour ${index + 1} has no usable id or value, so it's left out.`);
			return;
		}
		if (colors.some((c) => c.id === id)) {
			problems.push(`Colour ${index + 1} repeats the id "${id}", so it's left out.`);
			return;
		}
		colors.push({ id, name, value });
	});
	return { colors, problems, newer: format > PALETTE_FORMAT };
}

/** The palette file's text for these colours. */
export function writePaletteFile(colors: PaletteColor[]): string {
	return `${JSON.stringify({ format: PALETTE_FORMAT, colors: colors.map(({ id, name, value }) => ({ id, name, value })) }, null, "\t")}\n`;
}

/**
 * Colours merged into a palette by id: new ones added at the end, the same ones
 * skipped, and an id the palette has with another value kept as the palette has it
 * and reported. What moving a plugin's own palette into the shared one does.
 */
export function mergeColors(
	palette: PaletteColor[],
	incoming: PaletteColor[]
): { colors: PaletteColor[]; added: PaletteColor[]; conflicts: Array<{ kept: PaletteColor; theirs: PaletteColor }> } {
	const colors = palette.map((c) => ({ ...c }));
	const added: PaletteColor[] = [];
	const conflicts: Array<{ kept: PaletteColor; theirs: PaletteColor }> = [];
	for (const color of incoming) {
		const same = colors.find((c) => c.id === color.id);
		if (!same) {
			const copy = { ...color };
			colors.push(copy);
			added.push(copy);
		} else if (same.value.toLowerCase() !== color.value.toLowerCase()) {
			conflicts.push({ kept: same, theirs: color });
		}
	}
	return { colors, added, conflicts };
}
