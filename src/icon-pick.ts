/**
 * A landmark's icon and the kit's glyph picker speak of the same things in different
 * words: lucide ↔ icon, emoji ↔ emoji, glyph ↔ character (with its font), image ↔
 * picture ("svg", the tab's first name). Kept apart from Obsidian, so it's tested.
 */

import type { GlyphPick } from "./kit/ui/glyph-picker";
import type { LandmarkIcon } from "./scene/types";

/**
 * Where the picker opens for an icon: on its tab, with it highlighted. `iconId` gives
 * the id Obsidian knows a Lucide name by ("anchor" → "lucide-anchor"). With no icon,
 * it opens on Icons.
 */
export function pickOf(icon: LandmarkIcon | null, iconId: (name: string) => string, font = ""): GlyphPick {
	if (!icon) return { source: "icon", show: "", font };
	switch (icon.kind) {
		case "lucide":
			return { source: "icon", show: iconId(icon.name), font };
		case "emoji":
			return { source: "emoji", show: icon.char, font };
		case "glyph":
			return { source: "character", show: icon.char, font: icon.font };
		case "image":
			return { source: "svg", show: icon.path, font };
	}
}

/** The icon a pick makes, or null when it shows nothing (or a character with no font). */
export function iconOfPick(pick: GlyphPick): LandmarkIcon | null {
	if (!pick.show) return null;
	switch (pick.source) {
		case "icon":
			return { kind: "lucide", name: pick.show.replace(/^lucide-/, "") };
		case "emoji":
			return { kind: "emoji", char: pick.show };
		case "character":
			return pick.font ? { kind: "glyph", font: pick.font, char: pick.show } : null;
		case "svg":
			return { kind: "image", path: pick.show };
	}
}
