/**
 * How landmarks look: pin size and color, when labels show, the lift when pointed at,
 * and the labels' color, background, font and size. Settings hold the vault's look;
 * a scene's `look:` changes any of it for that scene, and a landmark's `color:` its
 * own pin and outline. What's left empty follows the theme. See DESIGN.md, step 10.
 * Plain code, no Obsidian.
 */

import { isColor } from "./scene/values";
import { currentColor } from "./palette-colors";

export type PinSize = "small" | "medium" | "large";
/** When labels show: always, only when pointed at, focused, selected or open, or never. */
export type LabelsShown = "always" | "pointed" | "never";

export const PIN_SIZES: PinSize[] = ["small", "medium", "large"];
export const LABELS_SHOWN: LabelsShown[] = ["always", "pointed", "never"];

/** Pins' sizes on screen, in pixels, and their icons'. */
export const PIN_PIXELS: Record<PinSize, { pin: number; icon: number }> = {
	small: { pin: 22, icon: 13 },
	medium: { pin: 28, icon: 16 },
	large: { pin: 36, icon: 20 },
};

/** Label sizes a look can ask for, in pixels. */
export const LABEL_SIZE_MIN = 8;
export const LABEL_SIZE_MAX = 40;

/** A look, the vault's or a scene's. Null or "" is "not set": the vault's, or the theme's. */
export interface Look {
	pin: PinSize | null;
	/** Pins, dots, and areas' and paths' outlines. */
	color: string;
	labels: LabelsShown | null;
	/** Pins grow a little and lift when pointed at. */
	lift: boolean | null;
	labelColor: string;
	/** A color, or "none" for labels with no background. */
	labelBackground: string;
	/** A family, or var(--font-…) for one of Obsidian's font settings. */
	labelFont: string;
	/** In pixels. */
	labelSize: number | null;
}

export function blankLook(): Look {
	return { pin: null, color: "", labels: null, lift: null, labelColor: "", labelBackground: "", labelFont: "", labelSize: null };
}

/** Whether a look sets nothing. */
export function isBlankLook(look: Look): boolean {
	return JSON.stringify(look) === JSON.stringify(blankLook());
}

/** The scene's look over the vault's: what the scene sets, and the vault's for the rest. */
export function mergeLooks(vault: Look, scene: Look | null): Look {
	if (!scene) return { ...vault };
	const merged = { ...vault };
	for (const key of Object.keys(merged) as Array<keyof Look>) {
		const value = scene[key];
		if (value !== null && value !== "") (merged as Record<keyof Look, unknown>)[key] = value;
	}
	return merged;
}

/** A font value for CSS: Obsidian's settings as they are, a family quoted. */
export function fontCss(font: string): string {
	if (!font) return "";
	if (/^var\(--font-[a-z-]+\)$/.test(font)) return font;
	return `"${font.replace(/["\\]/g, "")}", var(--font-interface)`;
}

/** The CSS custom properties and classes a viewer gets for a look. */
export function lookCss(look: Look): { props: Record<string, string>; classes: Record<string, boolean> } {
	const pin = PIN_PIXELS[look.pin ?? "medium"];
	return {
		props: {
			"--lm-look-pin": `${pin.pin}px`,
			"--lm-look-icon": `${pin.icon}px`,
			"--lm-look-color": look.color,
			"--lm-look-label-color": look.labelColor,
			"--lm-look-label-background": look.labelBackground === "none" ? "transparent" : look.labelBackground,
			"--lm-look-label-font": fontCss(look.labelFont),
			"--lm-look-label-size": look.labelSize ? `${look.labelSize}px` : "",
		},
		classes: {
			"is-labels-pointed": look.labels === "pointed",
			"is-labels-never": look.labels === "never",
			"is-no-lift": look.lift === false,
			"is-labels-bare": look.labelBackground === "none",
		},
	};
}

type Read<T> = { value: T } | { problem: string };

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");

/** The keys of a block's `look:`, as written, and the field each sets. */
export const LOOK_KEYS: Record<string, keyof Look> = {
	pin: "pin",
	color: "color",
	labels: "labels",
	lift: "lift",
	"label-color": "labelColor",
	"label-background": "labelBackground",
	"label-font": "labelFont",
	"label-size": "labelSize",
};

/**
 * A block's `look:`. Each value that can't be read is left out, with a warning for it.
 * Gives null for a look that isn't a set of settings at all.
 */
export function readLook(value: unknown, warn: (key: string, message: string) => void): Look | null {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		warn("look", "should be settings, one per line, such as pin: large. It's ignored for now.");
		return null;
	}
	const look = blankLook();
	for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
		const field = LOOK_KEYS[key];
		if (!field) {
			warn(`look, ${key}`, "isn't a look setting Landmarks knows, so it's ignored.");
			continue;
		}
		if (raw === null || raw === undefined || raw === "") continue;
		const read = readLookValue(field, raw);
		if ("problem" in read) warn(`look, ${key}`, `${read.problem} It's ignored for now.`);
		else (look as unknown as Record<string, unknown>)[field] = read.value;
	}
	return look;
}

/** One look setting, read from what a block or settings hold. */
export function readLookValue(field: keyof Look, raw: unknown): Read<unknown> {
	const value = text(raw);
	switch (field) {
		case "pin": {
			const size = value.toLowerCase();
			return PIN_SIZES.includes(size as PinSize) ? { value: size } : { problem: "should be small, medium or large." };
		}
		case "labels": {
			const shown = value.toLowerCase().replace(/^(hover|pointed at)$/, "pointed");
			return LABELS_SHOWN.includes(shown as LabelsShown) ? { value: shown } : { problem: "should be always, pointed (only when pointed at) or never." };
		}
		case "lift": {
			if (typeof raw === "boolean") return { value: raw };
			if (/^(yes|true)$/i.test(value)) return { value: true };
			if (/^(no|false)$/i.test(value)) return { value: false };
			return { problem: "should be true or false." };
		}
		case "labelSize": {
			const n = Number(value.replace(/\s*px$/i, ""));
			return Number.isFinite(n) && n >= LABEL_SIZE_MIN && n <= LABEL_SIZE_MAX
				? { value: Math.round(n * 10) / 10 }
				: { problem: `should be a size in pixels from ${LABEL_SIZE_MIN} to ${LABEL_SIZE_MAX}, such as 14.` };
		}
		case "labelBackground":
			if (value.toLowerCase() === "none") return { value: "none" };
			return isColor(value) ? { value } : { problem: "should be a color, such as #1e1e1e or white, or none." };
		case "color":
		case "labelColor":
			return isColor(value) ? { value } : { problem: "should be a color, such as #c0392b or teal." };
		case "labelFont":
			return value && !/[;{}<>]/.test(value) ? { value } : { problem: "should be a font's name, such as Georgia." };
	}
}

/** A saved look from settings: what can't be read is left unset. */
export function readSavedLook(saved: unknown): Look {
	const look = blankLook();
	if (typeof saved !== "object" || saved === null) return look;
	const record = saved as Record<string, unknown>;
	for (const field of Object.values(LOOK_KEYS)) {
		const raw = record[field];
		if (raw === null || raw === undefined || raw === "") continue;
		const read = readLookValue(field, raw);
		if (!("problem" in read)) (look as unknown as Record<string, unknown>)[field] = read.value;
	}
	return look;
}

/** A block's `look:` lines, or none for a look that sets nothing. */
/** The look's fields that hold a color, brought up to date with the palette as they're written. */
const COLOR_FIELDS = new Set<keyof Look>(["color", "labelColor", "labelBackground"]);

export function lookLines(look: Look | null, quote: (s: string) => string): string[] {
	if (!look || isBlankLook(look)) return [];
	const lines = ["look:"];
	for (const [key, field] of Object.entries(LOOK_KEYS)) {
		const value = look[field];
		if (value === null || value === "") continue;
		const written = typeof value === "string" && COLOR_FIELDS.has(field) ? currentColor(value) : value;
		lines.push(`  ${key}: ${typeof written === "string" ? quote(written) : String(written)}`);
	}
	return lines;
}
