/**
 * Drawing a landmark on the scene: a round pin with its icon, and its label below.
 * Marks sit in the stage at their picture position and are scaled back by the zoom,
 * so they stay the same size on screen however far in or out the view is.
 */

import { App, getIcon, setIcon } from "obsidian";
import { fontFamilyCss } from "../kit/glyphs";
import { BlockLandmark, LandmarkIcon } from "../scene/types";
import { landmarkName } from "../editor/draft";

/** The icon a landmark without one is drawn with, and one whose icon can't be found. */
export const DEFAULT_ICON = "map-pin";

/** Obsidian's id for a Lucide icon written by name: "anchor" → "lucide-anchor". Null if there's none. */
export function lucideId(name: string): string | null {
	for (const id of [`lucide-${name}`, name]) if (getIcon(id)) return id;
	return null;
}

/**
 * Draws a landmark's icon into `el`. A Lucide icon, an emoji, a picture from the vault
 * (SVG or raster), or a character in a font. What can't be found is drawn as the
 * default pin, marked missing, so the landmark is never lost from the scene.
 */
export function drawIcon(el: HTMLElement, icon: LandmarkIcon | null, app: App, sourcePath: string): void {
	el.empty();
	const fallback = (missing: boolean): void => {
		setIcon(el, DEFAULT_ICON);
		el.toggleClass("lm-icon-missing", missing);
	};
	if (!icon) return fallback(false);
	switch (icon.kind) {
		case "lucide": {
			const id = lucideId(icon.name);
			if (!id) return fallback(true);
			setIcon(el, id);
			return;
		}
		case "emoji":
			el.addClass("lm-icon-text");
			el.setText(icon.char);
			return;
		case "glyph": {
			el.addClass("lm-icon-text");
			const family = fontFamilyCss(icon.font);
			if (family) el.setCssProps({ "--lm-icon-font": family });
			el.setText(icon.char);
			return;
		}
		case "image": {
			const file = app.metadataCache.getFirstLinkpathDest(icon.path, sourcePath) ?? app.vault.getFileByPath(icon.path);
			if (!file) return fallback(true);
			el.createEl("img", { cls: "lm-icon-image", attr: { src: app.vault.getResourcePath(file), alt: "", draggable: "false" } });
			return;
		}
	}
}

/** One mark: a focusable pin and label, named for screen readers. */
export function drawMark(parent: HTMLElement, landmark: BlockLandmark, index: number, app: App, sourcePath: string): HTMLElement {
	const at = landmark.shape.kind === "point" ? landmark.shape.at : { x: 0, y: 0 };
	const name = landmarkName(landmark);
	const mark = parent.createDiv({
		cls: "lm-mark",
		attr: { tabindex: "0", role: "button", "aria-label": name, "data-index": String(index) },
	});
	mark.setCssProps({ "--lm-mark-x": `${at.x}px`, "--lm-mark-y": `${at.y}px` });
	const pin = mark.createDiv({ cls: "lm-mark-pin", attr: { "aria-hidden": "true" } });
	drawIcon(pin.createSpan({ cls: "lm-mark-icon" }), landmark.icon, app, sourcePath);
	if (landmark.label) mark.createDiv({ cls: "lm-mark-label", text: landmark.label, attr: { "aria-hidden": "true" } });
	return mark;
}
