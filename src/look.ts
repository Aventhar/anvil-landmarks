/**
 * How landmarks look: pin size, color and background, icon color, when labels show,
 * the lift when pointed at, and the labels' color, background, shadow, font and size; and the box a scene shows in, its
 * border (a line or a picture), corners, shadow, matte and background. Settings hold the vault's look;
 * a scene's `look:` changes any of it for that scene, and a landmark's `color:` its
 * own pin and outline. What's left empty follows the theme. See DESIGN.md, step 10.
 * Plain code, no Obsidian.
 */

import { isColor, readPinShape } from "./scene/values";
import { currentColor } from "./palette-colors";
import { FRAME_REPEATS, readFrameSlice } from "./kit/frames";

export type PinSize = "small" | "medium" | "large";
/** A pin's outline: round, a map pin's teardrop (its tip on the spot), a square, a diamond, or a triangle pointing up or down. */
export type PinShape = "round" | "teardrop" | "square" | "diamond" | "triangle" | "triangle-down";
/**
 * When labels show: always; when pointed at (also focused or open); when clicked
 * (only while open or focused); or never. The editor's selection doesn't count.
 */
export type LabelsShown = "always" | "pointed" | "clicked" | "never";
/** Where a label sits around its pin: one of its sides or corners. */
export type LabelPosition = "top" | "bottom" | "left" | "right" | "top-left" | "top-right" | "bottom-left" | "bottom-right";

/** The box's border, as CSS draws it. */
export type BoxBorderStyle = "solid" | "dashed" | "dotted" | "double" | "groove" | "ridge";
export type BoxShadow = "none" | "soft" | "strong";

export const BOX_BORDER_STYLES: BoxBorderStyle[] = ["solid", "dashed", "dotted", "double", "groove", "ridge"];
export const BOX_SHADOWS: BoxShadow[] = ["none", "soft", "strong"];
/** The box's border and matte, and how round its corners, in pixels. */
export const BOX_BORDER_MAX = 48;
export const BOX_RADIUS_MAX = 64;
export const BOX_MATTE_MAX = 96;

export const PIN_SIZES: PinSize[] = ["small", "medium", "large"];
export const PIN_NAMES: Record<PinSize, string> = { small: "Small", medium: "Medium", large: "Large" };
export const PIN_SHAPES: PinShape[] = ["round", "teardrop", "square", "diamond", "triangle", "triangle-down"];
export const PIN_SHAPE_NAMES: Record<PinShape, string> = {
	round: "Round",
	teardrop: "Map pin (teardrop)",
	square: "Square",
	diamond: "Diamond",
	triangle: "Triangle",
	"triangle-down": "Triangle, pointing down",
};

export const LABELS_SHOWN: LabelsShown[] = ["always", "pointed", "clicked", "never"];
export const LABEL_POSITIONS: LabelPosition[] = ["top-left", "top", "top-right", "left", "right", "bottom-left", "bottom", "bottom-right"];
export const LABEL_POSITION_NAMES: Record<LabelPosition, string> = {
	"top-left": "Top left",
	top: "Top",
	"top-right": "Top right",
	left: "Left",
	right: "Right",
	"bottom-left": "Bottom left",
	bottom: "Bottom",
	"bottom-right": "Bottom right",
};

/** Which way a label sits from its pin, across and down: -1, 0 or 1 each. */
export function labelOffset(position: LabelPosition): { x: number; y: number } {
	return {
		x: position.endsWith("left") ? -1 : position.endsWith("right") ? 1 : 0,
		y: position.startsWith("top") ? -1 : position.startsWith("bottom") ? 1 : 0,
	};
}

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
	/** Pins' outline; round when unset. */
	pinShape: PinShape | null;
	/** Pins, dots, and areas' and paths' outlines. */
	color: string;
	/** Inside pins, behind their icons. */
	pinBackground: string;
	/** Pins' icons: drawn ones, not emoji or pictures. */
	iconColor: string;
	labels: LabelsShown | null;
	/** Where labels sit around their pins; bottom when unset. */
	labelPosition: LabelPosition | null;
	/** Pins grow a little and lift when pointed at. */
	lift: boolean | null;
	labelColor: string;
	/** A color, or "none" for labels with no background. */
	labelBackground: string;
	/** Labels cast a shadow (or, with no background, a halo); false for none. */
	labelShadow: boolean | null;
	/** A family, or var(--font-…) for one of Obsidian's font settings. */
	labelFont: string;
	/** In pixels. */
	labelSize: number | null;
	/** The box a scene shows in: its border's width in pixels (0 for none), style and color. */
	boxBorder: number | null;
	boxBorderStyle: BoxBorderStyle | null;
	boxBorderColor: string;
	/** How round its corners, in pixels. */
	boxRadius: number | null;
	boxShadow: BoxShadow | null;
	/** Space between the border and the picture, in pixels, in the box's background. */
	boxMatte: number | null;
	/** Behind the picture, and the matte: a color. */
	boxBackground: string;
	/** A picture drawn as the box's border, cut into corners and edges: a vault path. */
	boxPicture: string;
	/** How far in from the picture's edges its corners end: "30" or "33%". */
	boxPictureSlice: string;
	/** How the picture's edges fill their sides: stretch, repeat, round or space. */
	boxPictureRepeat: string;
}

export function blankLook(): Look {
	return {
		pin: null,
		pinShape: null,
		color: "",
		pinBackground: "",
		iconColor: "",
		labels: null,
		labelPosition: null,
		lift: null,
		labelColor: "",
		labelBackground: "",
		labelShadow: null,
		labelFont: "",
		labelSize: null,
		boxBorder: null,
		boxBorderStyle: null,
		boxBorderColor: "",
		boxRadius: null,
		boxShadow: null,
		boxMatte: null,
		boxBackground: "",
		boxPicture: "",
		boxPictureSlice: "",
		boxPictureRepeat: "",
	};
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
			"--lm-look-pin-background": look.pinBackground,
			"--lm-look-icon-color": look.iconColor,
			"--lm-look-label-color": look.labelColor,
			"--lm-look-label-background": look.labelBackground === "none" ? "transparent" : look.labelBackground,
			"--lm-look-label-font": fontCss(look.labelFont),
			"--lm-look-label-size": look.labelSize ? `${look.labelSize}px` : "",
			...labelPositionCss("--lm-look-label", look.labelPosition),
			"--lm-box-border": boxBorderCss(look),
			"--lm-box-radius": look.boxRadius === null ? "" : `${look.boxRadius}px`,
			"--lm-box-shadow": look.boxShadow === null ? "" : BOX_SHADOW_CSS[look.boxShadow],
			"--lm-box-matte": look.boxMatte === null ? "" : `${look.boxMatte}px`,
			"--lm-box-background": look.boxBackground,
		},
		classes: {
			"is-labels-pointed": look.labels === "pointed",
			"is-labels-clicked": look.labels === "clicked",
			"is-labels-never": look.labels === "never",
			"is-no-lift": look.lift === false,
			"is-labels-bare": look.labelBackground === "none",
			"is-no-label-shadow": look.labelShadow === false,
			...pinShapeClasses("is-pins", look.pinShape),
		},
	};
}

/** Classes for a pin shape, `${prefix}-square` and so on: none for round, which pins are unless told. */
export function pinShapeClasses(prefix: string, shape: PinShape | null | undefined): Record<string, boolean> {
	const classes: Record<string, boolean> = {};
	for (const s of PIN_SHAPES) if (s !== "round") classes[`${prefix}-${s}`] = shape === s;
	if (prefix === "is-pin") classes["is-pin-round"] = shape === "round";
	return classes;
}

const BOX_SHADOW_CSS: Record<BoxShadow, string> = { none: "none", soft: "var(--shadow-s)", strong: "var(--shadow-l)" };

/** The box's border as CSS, or "" to keep the usual thin line: any of its three set fills in the rest. */
export function boxBorderCss(look: Look): string {
	if (look.boxBorder === null && look.boxBorderStyle === null && !look.boxBorderColor) return "";
	if (look.boxBorder === 0) return "none";
	return `${look.boxBorder ?? 1}px ${look.boxBorderStyle ?? "solid"} ${look.boxBorderColor || "var(--background-modifier-border)"}`;
}

/** Whether the box has a border of its own, for a picture border to be drawn in. */
export function hasBoxBorder(look: Look): boolean {
	return look.boxBorder !== null && look.boxBorder > 0;
}

type Read<T> = { value: T } | { problem: string };

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");

/** The keys of a block's `look:`, as written, and the field each sets. */
export const LOOK_KEYS: Record<string, keyof Look> = {
	pin: "pin",
	"pin-shape": "pinShape",
	color: "color",
	"pin-background": "pinBackground",
	"icon-color": "iconColor",
	labels: "labels",
	"label-position": "labelPosition",
	lift: "lift",
	"label-color": "labelColor",
	"label-background": "labelBackground",
	"label-shadow": "labelShadow",
	"label-font": "labelFont",
	"label-size": "labelSize",
	border: "boxBorder",
	"border-style": "boxBorderStyle",
	"border-color": "boxBorderColor",
	"corner-radius": "boxRadius",
	shadow: "boxShadow",
	matte: "boxMatte",
	background: "boxBackground",
	"border-picture": "boxPicture",
	"border-slice": "boxPictureSlice",
	"border-repeat": "boxPictureRepeat",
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
			warn(`look, ${key}`, "isn't a style setting Landmarks knows, so it's ignored.");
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
		case "pinShape": {
			const shape = readPinShape(value);
			return shape ? { value: shape } : { problem: "should be round, teardrop, square, diamond, triangle or triangle-down." };
		}
		case "labels": {
			const shown = value
				.toLowerCase()
				.replace(/^(persistent|shown)$/, "always")
				.replace(/^(on )?(hover|pointed at)$/, "pointed")
				.replace(/^(on )?(click|clicked|open)$/, "clicked")
				.replace(/^(hidden|none)$/, "never");
			return LABELS_SHOWN.includes(shown as LabelsShown)
				? { value: shown }
				: { problem: "should be always, pointed (only when pointed at), clicked (only when clicked open) or never." };
		}
		case "labelPosition": {
			const position = readLabelPosition(value);
			return position ? { value: position } : { problem: "should be top, bottom, left, right, top-left, top-right, bottom-left or bottom-right." };
		}
		case "lift":
		case "labelShadow": {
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
		case "pinBackground":
		case "iconColor":
		case "labelColor":
			return isColor(value) ? { value } : { problem: "should be a color, such as #c0392b or teal." };
		case "labelFont":
			return value && !/[;{}<>]/.test(value) ? { value } : { problem: "should be a font's name, such as Georgia." };
		case "boxBorder":
		case "boxRadius":
		case "boxMatte": {
			const max = field === "boxBorder" ? BOX_BORDER_MAX : field === "boxRadius" ? BOX_RADIUS_MAX : BOX_MATTE_MAX;
			if (field === "boxBorder" && /^none$/i.test(value)) return { value: 0 };
			const n = Number(value.replace(/\s*px$/i, ""));
			return Number.isFinite(n) && n >= 0 && n <= max ? { value: Math.round(n) } : { problem: `should be a size in pixels from 0 to ${max}, such as 4.` };
		}
		case "boxBorderStyle": {
			const style = value.toLowerCase();
			return BOX_BORDER_STYLES.includes(style as BoxBorderStyle) ? { value: style } : { problem: `should be ${BOX_BORDER_STYLES.join(", ")}.` };
		}
		case "boxShadow": {
			const shadow = value.toLowerCase();
			return BOX_SHADOWS.includes(shadow as BoxShadow) ? { value: shadow } : { problem: "should be none, soft or strong." };
		}
		case "boxBorderColor":
		case "boxBackground":
			return isColor(value) ? { value } : { problem: "should be a color, such as #3f3426 or white." };
		case "boxPicture":
			return value && !/[<>"]/.test(value) ? { value } : { problem: "should be a picture in the vault, by name or path." };
		case "boxPictureSlice": {
			const slice = readFrameSlice(value);
			return slice ? { value: slice } : { problem: "should be how far in its corners end, in the picture's pixels (30) or as a share of it (33%)." };
		}
		case "boxPictureRepeat": {
			const repeat = value.toLowerCase();
			return (FRAME_REPEATS as string[]).includes(repeat) ? { value: repeat } : { problem: "should be stretch, repeat, round or space." };
		}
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

/** The look's fields that hold a color, brought up to date with the palette as they're written. */
const COLOR_FIELDS = new Set<keyof Look>(["color", "pinBackground", "iconColor", "labelColor", "labelBackground", "boxBorderColor", "boxBackground"]);

/** A block's `look:` lines, or none for a look that sets nothing. */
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

/** "top left", "Top-Left", "left top", "above", "below": a label position, or null. */
export function readLabelPosition(value: string): LabelPosition | null {
	const words = value
		.toLowerCase()
		.replace(/above/g, "top")
		.replace(/below/g, "bottom")
		.split(/[\s_-]+/)
		.filter(Boolean);
	const up = words.filter((w) => w === "top" || w === "bottom");
	const across = words.filter((w) => w === "left" || w === "right");
	if (up.length > 1 || across.length > 1 || up.length + across.length !== words.length || !words.length) return null;
	return [...up, ...across].join("-") as LabelPosition;
}

/** A label position as CSS custom properties, `${prefix}-x` and `-y`; none when unset. */
function labelPositionCss(prefix: string, position: LabelPosition | null): Record<string, string> {
	if (!position) return { [`${prefix}-x`]: "", [`${prefix}-y`]: "" };
	const { x, y } = labelOffset(position);
	return { [`${prefix}-x`]: String(x), [`${prefix}-y`]: String(y) };
}

/** A landmark's own label settings, each over the scene's: the look's label fields. */
export type LabelLook = Pick<Look, "labels" | "labelPosition" | "labelColor" | "labelBackground" | "labelFont" | "labelSize">;

/** A landmark's label settings, as a block writes them (a note adds landmark- before each), and the field each sets. */
export const LABEL_LOOK_KEYS: Record<string, keyof LabelLook> = {
	"label-shown": "labels",
	"label-position": "labelPosition",
	"label-color": "labelColor",
	"label-background": "labelBackground",
	"label-font": "labelFont",
	"label-size": "labelSize",
};

export function blankLabelLook(): LabelLook {
	return { labels: null, labelPosition: null, labelColor: "", labelBackground: "", labelFont: "", labelSize: null };
}

/**
 * A landmark's label settings from its keys, `prefix` before each ("landmark-" for a
 * note's). What can't be read is left out, with a warning; null when none is set.
 */
export function readLabelLook(record: Record<string, unknown>, prefix: string, warn: (key: string, message: string) => void): LabelLook | null {
	const look = blankLabelLook();
	let set = false;
	for (const [key, field] of Object.entries(LABEL_LOOK_KEYS)) {
		const raw = record[prefix + key];
		if (raw === null || raw === undefined || raw === "") continue;
		const read = readLookValue(field, raw);
		if ("problem" in read) warn(prefix + key, `${read.problem} It's ignored for now.`);
		else {
			(look as unknown as Record<string, unknown>)[field] = read.value;
			set = true;
		}
	}
	return set ? look : null;
}

/** A landmark's label settings as key and value pairs, to write; none for what's unset. */
export function labelLookEntries(look: LabelLook | null | undefined): Array<[string, string | number]> {
	if (!look) return [];
	const entries: Array<[string, string | number]> = [];
	for (const [key, field] of Object.entries(LABEL_LOOK_KEYS)) {
		const value = look[field];
		if (value === null || value === "") continue;
		entries.push([key, typeof value === "string" && COLOR_FIELDS.has(field) ? currentColor(value) : value]);
	}
	return entries;
}

/** Whether a landmark's label settings set nothing. */
export function isBlankLabelLook(look: LabelLook | null | undefined): boolean {
	return !look || labelLookEntries(look).length === 0;
}

/** The CSS custom properties and classes a landmark's mark gets for its own label settings. */
export function labelLookCss(look: LabelLook | null | undefined): { props: Record<string, string>; classes: Record<string, boolean> } {
	const l = look ?? blankLabelLook();
	return {
		props: {
			"--lm-mark-label-color": l.labelColor,
			"--lm-mark-label-background": l.labelBackground === "none" ? "transparent" : l.labelBackground,
			"--lm-mark-label-font": fontCss(l.labelFont),
			"--lm-mark-label-size": l.labelSize ? `${l.labelSize}px` : "",
			...labelPositionCss("--lm-mark-label", l.labelPosition),
		},
		classes: {
			"is-label-bare": l.labelBackground === "none",
			"has-label-background": !!l.labelBackground && l.labelBackground !== "none",
			"has-label-shown": l.labels !== null,
			"is-label-always": l.labels === "always",
			"is-label-pointed": l.labels === "pointed",
			"is-label-clicked": l.labels === "clicked",
			"is-label-never": l.labels === "never",
		},
	};
}
