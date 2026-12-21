// Generated from anvil-kit 1.12.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Glyphs, as the glyph picker lists them: a font's characters with their names, the
 * ranges it sorts them into, and searching them. Plain code, no Obsidian.
 *
 * Reading a font's characters belongs to Anvil-Tools, which owns fonts: it hands the
 * picker a list (GlyphListResult), and other plugins ask it through its API.
 */

export interface FontGlyph {
	/** The Unicode code point. */
	code: number;
	/** What the font calls it, or "" if nothing useful. */
	name: string;
}

/** Where a character sits, for the picker's ranges. */
export type GlyphRange = "private" | "symbols" | "letters";

export const GLYPH_RANGES: Record<GlyphRange, string> = {
	private: "Private use",
	symbols: "Symbols",
	letters: "Letters and more",
};

/** Private use is where icon fonts put their pictures, so it's listed first. */
export function glyphRange(code: number): GlyphRange {
	if ((code >= 0xe000 && code <= 0xf8ff) || code >= 0xf0000) return "private";
	// From superscripts and currency on: General Punctuation (dashes, quotes) before
	// it goes with the letters it's typed among.
	if ((code >= 0x2070 && code <= 0x2bff) || (code >= 0x1f000 && code <= 0x1fbff)) return "symbols";
	return "letters";
}

/** A font's characters, or why they can't be listed. */
export type GlyphListResult = { glyphs: FontGlyph[]; family: string } | { problem: string };

/** "U+E902": a code as people write it. */
export function codeLabel(code: number): string {
	return `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
}

/**
 * The glyphs a search finds: by name, or by code ("e902", "U+E902", "0xE902"). One
 * character typed or pasted finds just that character.
 */
export function searchGlyphs(glyphs: FontGlyph[], query: string): FontGlyph[] {
	const typed = query.trim();
	if (!typed) return glyphs;
	if ([...typed].length === 1) return glyphs.filter((g) => g.code === typed.codePointAt(0));
	const q = typed.toLowerCase();
	const hex = /^(?:u\+|0x|\\u)?([0-9a-f]{2,6})$/.exec(q)?.[1];
	return glyphs.filter((g) => g.name.toLowerCase().includes(q) || (hex !== undefined && g.code.toString(16).includes(hex)));
}

/** The CSS font-family for a chosen font, falling back to the note's text font. */
export function fontFamilyCss(font: string): string {
	const name = font.trim();
	if (!name) return "";
	if (/^var\(--[a-z0-9-]+\)$/i.test(name)) return name;
	return `"${name.replace(/["\\]/g, "")}", var(--font-text)`;
}
