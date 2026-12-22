/**
 * The suite's palette as Landmarks last saw it, for writing colors: a scene or note
 * saved brings its references to palette colors up to date, under today's variable
 * name with today's value as the fallback (anvil-kit's currentReferences). Set by the
 * plugin from its PaletteStore. Plain code, no Obsidian, so writing is tested on its own.
 */

import { PaletteColor, bakeReferences, currentReferences } from "./kit/palette";
import type { GridPreset } from "./grid-presets";
import type { Look } from "./look";

let colors: PaletteColor[] = [];

export function setPaletteColors(next: PaletteColor[]): void {
	colors = next.map((c) => ({ ...c }));
}

export function paletteColors(): PaletteColor[] {
	return colors;
}

/** A color as it should be written: its palette references up to date. "" stays "". */
export function currentColor(value: string): string {
	return value ? currentReferences(value, colors) : value;
}

/**
 * Writes a deleted palette color's value in place of its references in the vault's
 * settings, the look and grid presets, so nothing changes how it looks. Scenes keep
 * their references, which draw their fallbacks. Whether anything changed.
 */
export function bakeColorIn(look: Look, presets: GridPreset[], color: PaletteColor): boolean {
	let changed = false;
	const bake = (value: string): string => {
		const next = bakeReferences(value, color);
		if (next !== value) changed = true;
		return next;
	};
	look.color = bake(look.color);
	look.pinBackground = bake(look.pinBackground);
	look.iconColor = bake(look.iconColor);
	look.labelColor = bake(look.labelColor);
	look.labelBackground = bake(look.labelBackground);
	for (const preset of presets) preset.color = bake(preset.color);
	return changed;
}
