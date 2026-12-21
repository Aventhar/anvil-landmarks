// Generated from anvil-kit 1.13.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Picture frames: a picture drawn around a box as its border, cut into corners and
 * edges as CSS's border-image does. An ornate frame, a photo mount or a torn edge,
 * the same in every Anvil plugin: Anvil-Layouts' blocks and Anvil-Landmarks' scenes.
 * Plain code, no Obsidian.
 */

/** How a frame picture is laid around a box. */
export type FrameRepeat = "stretch" | "repeat" | "round" | "space";

export const FRAME_REPEATS: FrameRepeat[] = ["stretch", "repeat", "round", "space"];

/** A picture frame, as CSS values. Left out, each takes the default named below. */
export interface PictureFrame {
	/** The picture's URL, as the vault gives it. */
	url: string;
	/** How far in from the picture's edges its corners end: "30" (picture pixels) or "33%". Default 30. */
	slice?: string;
	/** How wide the frame is drawn: "24px". Default 24px. */
	width?: string;
	/** How the edges fill their sides: one of FRAME_REPEATS. Default stretch. */
	repeat?: string;
}

export const DEFAULT_FRAME_SLICE = "30";
export const DEFAULT_FRAME_WIDTH = "24px";

/** The CSS properties a frame's box gets, every one named so a frame taken away is cleared: "" for each not set. */
export function pictureFrameCss(frame: PictureFrame | null, hasBorder: boolean): Record<string, string> {
	const css: Record<string, string> = {
		"border-image-source": "",
		"border-image-slice": "",
		"border-image-width": "",
		"border-image-repeat": "",
	};
	if (!frame?.url) return css;
	const width = frame.width || DEFAULT_FRAME_WIDTH;
	css["border-image-source"] = `url("${frame.url.replace(/"/g, "%22")}")`;
	css["border-image-slice"] = frame.slice || DEFAULT_FRAME_SLICE;
	css["border-image-width"] = width;
	css["border-image-repeat"] = frame.repeat || "stretch";
	// The picture is drawn in the border's space, so a box without a border of its own
	// is given an invisible one that wide.
	if (!hasBorder) {
		css["border-style"] = "solid";
		css["border-color"] = "transparent";
		css["border-width"] = width;
	}
	return css;
}

/** A slice as written, "30", "30px" or "33%", as CSS takes it; null for one that isn't. */
export function readFrameSlice(value: string): string | null {
	const text = value.trim().replace(/px$/i, "");
	if (/^\d+(\.\d+)?%$/.test(text)) return Number.parseFloat(text) <= 50 ? text : null;
	const n = Number(text);
	return Number.isFinite(n) && n > 0 && n <= 1000 ? String(Math.round(n)) : null;
}
