// Generated from anvil-kit 1.15.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * The emoji the glyph picker offers: Unicode's list, read once when first needed, and
 * the skin tones the ones with people and hands can take.
 */

import { EMOJI_GROUPS } from "./emoji-data";

export interface Emoji {
	char: string;
	name: string;
	group: string;
	/**
	 * Whether it takes a skin tone: "+" for the usual way (the tone right after the
	 * first code point), or its five toned forms, light to dark. Absent: it doesn't.
	 */
	tones?: "+" | string[];
}

/** The tones, 0 being none: the default yellow. Names are for screen readers and tooltips. */
export const SKIN_TONES: Array<{ name: string; swatch: string }> = [
	{ name: "Default skin tone", swatch: "#ffc83d" },
	{ name: "Light skin tone", swatch: "#f7dece" },
	{ name: "Medium-light skin tone", swatch: "#f3d2a2" },
	{ name: "Medium skin tone", swatch: "#d5ab88" },
	{ name: "Medium-dark skin tone", swatch: "#af7e57" },
	{ name: "Dark skin tone", swatch: "#7c533e" },
];

/** The skin tone modifiers, light to dark. */
const MODIFIERS = [0x1f3fb, 0x1f3fc, 0x1f3fd, 0x1f3fe, 0x1f3ff].map((c) => String.fromCodePoint(c));

let list: Emoji[] | null = null;
let byChar: Map<string, Emoji> | null = null;

/** Every emoji, in Unicode's order. */
export function emojiList(): Emoji[] {
	if (!list) {
		list = [];
		for (const [group, lines] of EMOJI_GROUPS) {
			for (const line of lines.split("\n")) {
				const [entry, tones] = line.split("\t");
				const space = entry.indexOf(" ");
				if (space <= 0) continue;
				const emoji: Emoji = { char: entry.slice(0, space), name: entry.slice(space + 1), group };
				if (tones) emoji.tones = tones === "+" ? "+" : tones.split(" ");
				list.push(emoji);
			}
		}
	}
	return list;
}

/** The groups, in order: Smileys & Emotion, People & Body… */
export function emojiGroups(): string[] {
	return EMOJI_GROUPS.map(([group]) => group);
}

/** An emoji in a skin tone, 1 (light) to 5 (dark); as it is for 0, or if it takes none. */
export function withSkinTone(emoji: Emoji, tone: number): string {
	if (!emoji.tones || tone < 1 || tone > 5) return emoji.char;
	if (emoji.tones !== "+") return emoji.tones[tone - 1] ?? emoji.char;
	const [first, ...rest] = [...emoji.char];
	if (rest[0] === "\uFE0F") rest.shift();
	return first + MODIFIERS[tone - 1] + rest.join("");
}

/** The skin tone an emoji is in, 1 to 5, or 0 for none. Mixed tones count as the first. */
export function skinToneOf(char: string): number {
	for (const c of char) {
		const index = MODIFIERS.indexOf(c);
		if (index >= 0) return index + 1;
	}
	return 0;
}

/** Without variation selector 16 (the colorful form) or skin tones: what lookups compare. */
const bare = (char: string): string => char.replace(/\uFE0F|\uD83C[\uDFFB-\uDFFF]/g, "");

/** An emoji's name, with its skin tone if it has one ("waving hand: medium skin tone"), or "" if it isn't in the list. */
export function emojiName(char: string): string {
	if (!byChar) {
		byChar = new Map();
		for (const emoji of emojiList()) byChar.set(bare(emoji.char), emoji);
	}
	const name = byChar.get(bare(char))?.name ?? "";
	const tone = skinToneOf(char);
	return name && tone ? `${name}: ${SKIN_TONES[tone].name.toLowerCase()}` : name;
}

/** The emoji a search finds: every word typed must start a word of the name, or the emoji itself pasted. */
export function searchEmoji(emoji: Emoji[], query: string): Emoji[] {
	const typed = query.trim().toLowerCase();
	if (!typed) return emoji;
	const words = typed.split(/\s+/);
	return emoji.filter((e) => {
		if (bare(e.char) === bare(typed)) return true;
		const nameWords = e.name.toLowerCase().split(/[\s:,.!’'-]+/);
		return words.every((w) => nameWords.some((n) => n.startsWith(w)));
	});
}
