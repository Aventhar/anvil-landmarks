/**
 * Landmarks' color fields: the kit's swatch (anvil-kit's addColorSwatch), opening the
 * suite's color picker with the shared palette. The palette store is set once by the
 * plugin, as the look and measuring settings are, so callers needn't pass it.
 */

import { Setting } from "obsidian";
import { PaletteStore } from "./kit/palette-store";
import { ColorSwatchOptions, addColorSwatch as kitColorSwatch, colorName as kitColorName } from "./kit/ui/fields";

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
	return kitColorName(value, store);
}

/** A color swatch in a setting's controls, or any element, opening the picker. */
export function addColorSwatch(parent: Setting | HTMLElement, options: Omit<ColorSwatchOptions, "palette" | "paletteHome">): HTMLButtonElement {
	return kitColorSwatch(parent, { ...options, palette: store, paletteHome: PALETTE_HOME }).el;
}
