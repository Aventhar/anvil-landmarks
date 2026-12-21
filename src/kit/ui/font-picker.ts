// Generated from anvil-kit 1.12.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Choosing a font from everywhere one can come from: Obsidian's font settings, the
 * Import fonts tool, fonts loaded in Obsidian (its own, themes', snippets', other plugins'),
 * the computer's own on request, or any name typed. Each is shown in itself.
 *
 * Shared by the Anvil plugins, so a font is chosen the same way everywhere. Its
 * styles come with the kit's tokens: classes start with anvil-font-.
 */

import { App, Notice, Platform, SuggestModal } from "obsidian";

export interface FontChoice {
	/** What is saved: a family name, or var(--font-…) for one of Obsidian's settings. */
	value: string;
	label: string;
	/** Where it comes from, shown beside it. */
	source: string;
	/** Not a font, but the button that asks for the computer's fonts. */
	asksForComputerFonts?: boolean;
}

/** Obsidian's own font settings, which follow whatever the user picks there. */
export const OBSIDIAN_FONT_SETTINGS: FontChoice[] = [
	{ value: "var(--font-text)", label: "Text font", source: "Obsidian's setting" },
	{ value: "var(--font-interface)", label: "Interface font", source: "Obsidian's setting" },
	{ value: "var(--font-monospace)", label: "Monospace font", source: "Obsidian's setting" },
];

/** How a saved font value is named to people. */
export function fontLabel(value: string): string {
	return OBSIDIAN_FONT_SETTINGS.find((f) => f.value === value)?.label ?? value;
}

/** Faces registered only to preview or probe a file, never to be chosen. */
const PRIVATE_FAMILY = /^(anvil-tools-(preview|probe)|anvil-layouts-(preview|probe)|al-preview)/i;

/** Families loaded in this window, without quotes, once each. */
export function loadedFamilies(doc: Document): string[] {
	const seen = new Set<string>();
	doc.fonts.forEach((face) => {
		const family = face.family.replace(/^["']|["']$/g, "").trim();
		if (family && !PRIVATE_FAMILY.test(family)) seen.add(family);
	});
	return [...seen].sort((a, b) => a.localeCompare(b));
}

interface LocalFont {
	family: string;
}

/** The computer's fonts, once asked for: the browser lets a page ask only while it's seen. */
let computerFonts: string[] | null = null;

async function askForComputerFonts(win: Window): Promise<string[]> {
	const query = (win as unknown as { queryLocalFonts?: () => Promise<LocalFont[]> }).queryLocalFonts;
	if (!query) throw new Error("This device doesn't let Obsidian list its fonts.");
	const fonts: LocalFont[] = await query.call(win);
	return [...new Set(fonts.map((f) => f.family))].sort((a, b) => a.localeCompare(b));
}

/** Whether the computer's fonts can be asked for here. */
function canAskForComputerFonts(win: Window): boolean {
	return Platform.isDesktopApp && "queryLocalFonts" in win;
}

export class FontPickerModal extends SuggestModal<FontChoice> {
	constructor(
		app: App,
		/** Families of Anvil-Tools' Import fonts tool, labeled as such. Empty without it. */
		private anvilFamilies: () => string[],
		private onPick: (value: string) => void,
		private initialQuery = ""
	) {
		super(app);
		this.setPlaceholder("Find a font, or type any font's name");
		this.modalEl.addClass("anvil-font-picker");
	}

	onOpen(): void {
		void super.onOpen();
		if (this.initialQuery) {
			this.inputEl.value = this.initialQuery;
			this.inputEl.dispatchEvent(new Event("input"));
		}
	}

	private choices(): FontChoice[] {
		const anvil = new Set(this.anvilFamilies());
		const choices: FontChoice[] = [...OBSIDIAN_FONT_SETTINGS];
		for (const family of [...anvil].sort((a, b) => a.localeCompare(b))) {
			choices.push({ value: family, label: family, source: "Import fonts tool" });
		}
		const listed = new Set(anvil);
		for (const family of loadedFamilies(this.modalEl.doc)) {
			if (listed.has(family)) continue;
			listed.add(family);
			choices.push({ value: family, label: family, source: "Loaded in Obsidian" });
		}
		if (computerFonts) {
			for (const family of computerFonts) {
				if (listed.has(family)) continue;
				listed.add(family);
				choices.push({ value: family, label: family, source: "This computer" });
			}
		}
		return choices;
	}

	getSuggestions(query: string): FontChoice[] {
		const q = query.trim().toLowerCase();
		const all = this.choices();
		const found = q ? all.filter((c) => c.label.toLowerCase().includes(q) || c.source.toLowerCase().includes(q)) : all;
		const typed = query.trim();
		if (typed && !all.some((c) => c.label.toLowerCase() === typed.toLowerCase())) {
			found.push({ value: typed, label: typed, source: "Typed: used if this device has it" });
		}
		if (!computerFonts && canAskForComputerFonts(this.modalEl.win)) {
			found.push({ value: "", label: "Show my computer's fonts…", source: "", asksForComputerFonts: true });
		}
		return found;
	}

	renderSuggestion(choice: FontChoice, el: HTMLElement): void {
		el.addClass("anvil-font-choice");
		const name = el.createDiv({ cls: "anvil-font-choice-name", text: choice.label });
		if (!choice.asksForComputerFonts) name.setCssProps({ "--anvil-choice-font": choice.value.startsWith("var(") ? choice.value : `"${choice.value.replace(/"/g, "")}"` });
		if (choice.source) el.createDiv({ cls: "anvil-font-choice-source", text: choice.source });
	}

	onChooseSuggestion(choice: FontChoice): void {
		if (!choice.asksForComputerFonts) {
			this.onPick(choice.value);
			return;
		}
		const query = this.inputEl.value;
		void askForComputerFonts(this.modalEl.win)
			.then((fonts) => {
				computerFonts = fonts;
				new FontPickerModal(this.app, this.anvilFamilies, this.onPick, query).open();
			})
			.catch((error: unknown) => {
				new Notice(`Couldn't list this computer's fonts. ${error instanceof Error ? error.message : ""}`);
			});
	}
}
