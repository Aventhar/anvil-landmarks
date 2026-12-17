// Generated from anvil-kit 1.4.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Colours as numbers: reading the hex and rgb() forms, and writing hex with an alpha
 * byte only when it says something. Moved from Anvil-Layouts' colour picker so every
 * Anvil plugin reads a colour the same way. Plain code, no Obsidian.
 */

export interface Rgba {
	r: number;
	g: number;
	b: number;
	/** 0–1. */
	a: number;
}

const HEX = /^#([0-9a-f]{3,8})$/i;
const RGB_FUNC = /^rgba?\(([^)]+)\)$/i;

function clampByte(n: number): number {
	return Math.min(255, Math.max(0, Math.round(n)));
}

function pair(hex: string): number {
	return parseInt(hex, 16);
}

/** Parses the hex and rgb() forms. Returns null for var(), hsl(), names, or nonsense. */
export function parseColor(value: string | undefined): Rgba | null {
	const text = (value ?? "").trim();
	if (!text) return null;

	const hex = HEX.exec(text);
	if (hex) {
		const digits = hex[1];
		// #RGB and #RGBA use one digit per channel, doubled: f0a -> ff00aa.
		if (digits.length === 3 || digits.length === 4) {
			const [r, g, b, a] = digits.split("");
			return { r: pair(r + r), g: pair(g + g), b: pair(b + b), a: a === undefined ? 1 : pair(a + a) / 255 };
		}
		if (digits.length === 6 || digits.length === 8) {
			return {
				r: pair(digits.slice(0, 2)),
				g: pair(digits.slice(2, 4)),
				b: pair(digits.slice(4, 6)),
				a: digits.length === 8 ? pair(digits.slice(6, 8)) / 255 : 1,
			};
		}
		return null;
	}

	const rgb = RGB_FUNC.exec(text);
	if (rgb) {
		// Both the legacy comma form and the modern space form, with an optional
		// slash-separated alpha.
		const parts = rgb[1].replace(/\//g, " ").split(/[\s,]+/).filter(Boolean);
		if (parts.length < 3) return null;
		const channel = (raw: string): number => (raw.endsWith("%") ? clampByte((parseFloat(raw) / 100) * 255) : clampByte(parseFloat(raw)));
		const alphaRaw = parts[3];
		const a = alphaRaw === undefined ? 1 : alphaRaw.endsWith("%") ? parseFloat(alphaRaw) / 100 : parseFloat(alphaRaw);
		if ([parts[0], parts[1], parts[2]].some((p) => Number.isNaN(parseFloat(p)))) return null;
		return { r: channel(parts[0]), g: channel(parts[1]), b: channel(parts[2]), a: Number.isNaN(a) ? 1 : Math.min(1, Math.max(0, a)) };
	}

	return null;
}

function hexPair(n: number): string {
	return clampByte(n).toString(16).padStart(2, "0");
}

/**
 * Hex, with the alpha byte only when it says something. A fully opaque colour writes
 * #RRGGBB, because #RRGGBBFF is the same colour spelled less familiarly.
 */
export function formatHex(color: Rgba): string {
	const base = `#${hexPair(color.r)}${hexPair(color.g)}${hexPair(color.b)}`;
	if (color.a >= 1) return base;
	return `${base}${hexPair(Math.round(color.a * 255))}`;
}

/** The 6-digit form <input type="color"> requires: it has no opinion on alpha. */
export function toInputHex(color: Rgba): string {
	return `#${hexPair(color.r)}${hexPair(color.g)}${hexPair(color.b)}`;
}
