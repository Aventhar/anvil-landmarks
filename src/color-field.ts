/**
 * Landmarks' color fields: a swatch, painted by the browser so palette colors and
 * theme variables show as they are, that opens the suite's color picker (anvil-kit's
 * ColorPickerModal) with the shared palette. The palette store is set once by the
 * plugin, as the look and measuring settings are.
 */

import { App, Setting } from "obsidian";
import { PaletteStore } from "./kit/palette-store";
import { colorReferencesIn } from "./kit/palette";
import { ColorPickerModal, resolveColor } from "./kit/ui/color-picker";

let store: PaletteStore | null = null;

export function setColorPalette(palette: PaletteStore | null): void {
	store = palette;
}

/** Where the palette is kept, for the picker's hint. */
const PALETTE_HOME = "Settings → Anvil-Landmarks → Colors";

/**
 * A color in words: a palette color by its name ("Deep ink"), one the palette no
 * longer has by the color it falls back to, and anything else as written.
 */
export function colorName(value: string): string {
	const refs = colorReferencesIn(value);
	if (refs.length !== 1 || refs[0].start !== 0 || refs[0].end !== value.length) return value;
	const color = store?.find(refs[0].id);
	return color ? color.name : (refs[0].fallback ?? value);
}

export interface ColorSwatchOptions {
	app: App;
	/** The picker's title: the field's name. */
	title: string;
	/** The color now, or "" for unset. */
	value: string;
	/** What an unset field shows: what it falls back to. */
	unset: string;
	pick: (value: string) => void;
}

/** A color swatch in a setting's controls, opening the picker. */
export function addColorSwatch(setting: Setting, options: ColorSwatchOptions): void {
	const swatch = setting.controlEl.createEl("button", {
		cls: "lm-color-swatch",
		attr: { "aria-label": `Pick ${options.title.toLowerCase()}`, title: options.value ? colorName(options.value) : "" },
	});
	const fill = swatch.createDiv({ cls: "lm-color-swatch-fill" });
	let value = options.value;
	const paint = (): void => {
		fill.setCssProps({ background: value || options.unset });
		swatch.setAttr("title", value ? colorName(value) : "");
	};
	paint();
	swatch.addEventListener("click", (evt) => {
		evt.preventDefault();
		const current = resolveColor(value || options.unset, swatch);
		const picked = (next: string): void => {
			value = next;
			paint();
			options.pick(next);
		};
		new ColorPickerModal(options.app, options.title, current, picked, { palette: store, paletteHome: PALETTE_HOME }).open();
	});
}
