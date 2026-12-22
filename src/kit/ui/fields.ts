// Generated from anvil-kit 1.15.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * The parts of a settings row every Anvil plugin uses: a color swatch that opens the
 * suite's color picker with the palette, buttons that open the font and picture
 * pickers, a reset button, the actions on a row of something you made, and the
 * "Desktop only" badge. One look and one wording for each, across the suite.
 */

import { App, Modal, Setting, TFile, TextComponent, setIcon, setTooltip } from "obsidian";
import { colorReferencesIn } from "../palette";
import type { PaletteStore } from "../palette-store";
import { ColorPickerModal, resolveColor } from "./color-picker";
import { confirmDelete } from "./confirm";
import { FontPickerModal } from "./font-picker";
import { PictureFileModal } from "./pickers";

/**
 * A color in words: a palette color by its name ("Deep ink"), one the palette no
 * longer has by the color it falls back to, and anything else as written.
 */
export function colorName(value: string, palette: PaletteStore | null): string {
	const refs = colorReferencesIn(value);
	if (refs.length !== 1 || refs[0].start !== 0 || refs[0].end !== value.length) return value;
	const color = palette?.find(refs[0].id);
	return color ? color.name : (refs[0].fallback ?? value);
}

export interface ColorSwatchOptions {
	app: App;
	/** The picker's title: the field's name. */
	title: string;
	/** The color now, or "" for unset. */
	value: string;
	/** What an unset field shows: what it falls back to, as any CSS color. */
	unset: string;
	palette: PaletteStore | null;
	/** Where the palette is managed, for the picker's hint: "Settings → Anvil-Landmarks → Colors". */
	paletteHome?: string;
	pick: (value: string) => void;
	/** Offer the theme's colors in the picker. On unless the value travels to other themes (a calendar file). */
	themeColors?: boolean;
}

/** A swatch made by addColorSwatch: the button, and a way to show a value set elsewhere (a text field beside it). */
export interface ColorSwatch {
	el: HTMLButtonElement;
	set(value: string): void;
}

/**
 * A color swatch, painted by the browser so palette colors and theme variables show as
 * they are, on a checkerboard so a see-through color reads as see-through. Clicking it
 * opens the suite's color picker. Added to a setting's controls, or to any element.
 */
export function addColorSwatch(parent: Setting | HTMLElement, options: ColorSwatchOptions): ColorSwatch {
	const host = parent instanceof Setting ? parent.controlEl : parent;
	const swatch = host.createEl("button", { cls: "anvil-swatch" });
	const fill = swatch.createDiv({ cls: "anvil-swatch-fill" });
	let value = options.value;
	const paint = (): void => {
		fill.setCssProps({ background: value || options.unset });
		swatch.toggleClass("is-unset", !value);
		setTooltip(swatch, value ? `${options.title}: ${colorName(value, options.palette)}` : `${options.title}: not set`);
	};
	paint();
	swatch.addEventListener("click", (evt) => {
		evt.preventDefault();
		const current = resolveColor(value || options.unset, swatch);
		new ColorPickerModal(
			options.app,
			options.title,
			current,
			(next) => {
				value = next;
				paint();
				options.pick(next);
			},
			{ palette: options.palette, paletteHome: options.paletteHome, themeColors: options.themeColors }
		).open();
	});
	return {
		el: swatch,
		set: (next) => {
			value = next;
			paint();
		},
	};
}

export interface ColorTextOptions extends Omit<ColorSwatchOptions, "value" | "pick" | "unset"> {
	value: string;
	placeholder?: string;
	/** What an empty field shows in the swatch. */
	unset?: string;
	/** Called with the color typed or picked. */
	set: (value: string) => void;
}

/**
 * A color typed in a text field, any CSS color, with the kit's swatch beside it: the
 * swatch opens the suite's color picker and its pick goes into the field; typing
 * repaints the swatch.
 */
export function addColorTextField(setting: Setting, options: ColorTextOptions): TextComponent {
	const text = new TextComponent(setting.controlEl).setValue(options.value);
	if (options.placeholder) text.setPlaceholder(options.placeholder);
	text.inputEl.setAttr("aria-label", options.title);
	const swatch = addColorSwatch(setting, {
		...options,
		unset: options.unset ?? "transparent",
		pick: (picked) => {
			text.setValue(picked);
			options.set(picked);
		},
	});
	text.onChange((typed) => {
		swatch.set(typed.trim());
		options.set(typed);
	});
	return text;
}

/** A reset button, shown only while there's something to reset. Its tooltip says what it goes back to. */
export function addResetButton(setting: Setting, label: string, shown: boolean, reset: () => void): void {
	setting.addExtraButton((b) => {
		b.setIcon("rotate-ccw").setTooltip(label).onClick(reset);
		b.extraSettingsEl.toggleClass("anvil-hidden", !shown);
	});
}

/** A button opening the suite's font picker. `families` lists the fonts imported with Anvil-Tools. */
export function addFontButton(setting: Setting, app: App, families: () => string[], current: string, pick: (family: string) => void): void {
	setting.addExtraButton((b) =>
		b
			.setIcon("type")
			.setTooltip("Choose a font")
			.onClick(() => new FontPickerModal(app, families, pick, current).open())
	);
}

/** A button opening the picture picker. */
export function addPictureButton(setting: Setting, app: App, pick: (file: TFile) => void): void {
	setting.addExtraButton((b) =>
		b
			.setIcon("image")
			.setTooltip("Choose a picture")
			.onClick(() => new PictureFileModal(app, "Find a picture in this vault", pick).open())
	);
}

export interface RowActions {
	edit?: () => void;
	duplicate?: () => void;
	export?: () => void;
	/** Deleting asks first, by the item's name; `detail` says what happens to what uses it. */
	delete?: { app: App; name: string; detail?: string; run: () => void | Promise<void> };
}

/**
 * The actions on a row of something you made (a layout, a style, a calendar, a unit):
 * pencil, copy, download and trash icons with the tooltips Edit, Duplicate, Export
 * and Delete, in that order everywhere. Delete asks first.
 */
export function addRowActions(setting: Setting, actions: RowActions): void {
	if (actions.edit) setting.addExtraButton((b) => b.setIcon("pencil").setTooltip("Edit").onClick(() => actions.edit?.()));
	if (actions.duplicate) setting.addExtraButton((b) => b.setIcon("copy").setTooltip("Duplicate").onClick(() => actions.duplicate?.()));
	if (actions.export) setting.addExtraButton((b) => b.setIcon("download").setTooltip("Export").onClick(() => actions.export?.()));
	const del = actions.delete;
	if (del) {
		setting.addExtraButton((b) =>
			b
				.setIcon("trash-2")
				.setTooltip("Delete")
				.onClick(async () => {
					if (await confirmDelete(del.app, del.name, del.detail)) await del.run();
				})
		);
	}
}

export interface CommitTextOptions {
	value: string;
	placeholder?: string;
	/** Its accessible name, when the row's name doesn't say it. */
	label?: string;
	/**
	 * Takes the text when the field is left, or Enter is pressed: not while it's typed,
	 * so a half-typed name never renames anything. A problem returned is said under the
	 * row and the field keeps what was typed.
	 */
	commit: (value: string) => Promise<string | null | void> | string | null | void;
}

/**
 * A text field taken when it's left, for names that rename things (properties, folders,
 * prefixes). What's wrong is said in the row, in red, until it's put right.
 */
export function addCommitText(setting: Setting, options: CommitTextOptions): void {
	setting.addText((text) => {
		let taken = options.value;
		text.setValue(taken);
		if (options.placeholder) text.setPlaceholder(options.placeholder);
		if (options.label) text.inputEl.setAttr("aria-label", options.label);
		const problemEl = setting.descEl.createDiv({ cls: "anvil-field-problem anvil-hidden" });
		const take = async (): Promise<void> => {
			const value = text.getValue();
			if (value.trim() === taken.trim()) return;
			const problem = await options.commit(value);
			problemEl.setText(problem ?? "");
			problemEl.toggleClass("anvil-hidden", !problem);
			if (!problem) taken = value;
		};
		text.inputEl.addEventListener("blur", () => void take());
		text.inputEl.addEventListener("keydown", (event) => {
			if (event.key === "Enter") {
				event.preventDefault();
				text.inputEl.blur();
			} else if (event.key === "Escape") {
				text.setValue(taken);
			}
		});
	});
}

/** The "Desktop only" badge, before a setting's name or a tool's. */
export function addDesktopOnlyBadge(nameEl: HTMLElement): void {
	nameEl.prepend(createSpan({ cls: "anvil-desktop-only", text: "Desktop only" }));
}

/** A help icon's contents: a line for its tooltip, and the window it opens. */
export interface HelpEntry {
	title: string;
	summary: string;
	details?: string[];
	/** The CSS property a field sets, said in its help. */
	css?: string;
	examples?: Array<{ code: string; note: string }>;
}

/**
 * A "?" beside a setting's name: hover for its summary, click or Enter for the full
 * help. Long explanations go here instead of under the field (SUITE.md, Voice).
 */
export function addHelpIcon(app: App, nameEl: HTMLElement, entry: HelpEntry, hint?: string): void {
	const button = nameEl.createSpan({
		cls: "anvil-help-icon",
		attr: { role: "button", tabindex: "0", "aria-label": `About ${entry.title}` },
	});
	setIcon(button, "help-circle");
	setTooltip(button, hint ?? entry.summary, { delay: 250 });
	const open = (evt: Event): void => {
		// The row itself is clickable in places: don't let this reach it.
		evt.stopPropagation();
		evt.preventDefault();
		new HelpModal(app, entry).open();
	};
	button.addEventListener("click", open);
	button.addEventListener("keydown", (evt) => {
		if (evt.key === "Enter" || evt.key === " ") open(evt);
	});
}

/** A setting whose description has to stay in view: a value it shows, or a problem to fix. */
export const KEEP_DESCRIPTION = "anvil-desc-shown";

/**
 * In an editor, every setting's description becomes a "?" beside its name, with the
 * description as its tooltip, so a long list reads as names. Rows added later, and
 * descriptions changed later, follow. A row keeps its description in view with the
 * KEEP_DESCRIPTION class, and so does a row with no name to put the "?" beside, or
 * one whose name already has a help icon of its own. Returns a function that stops it.
 */
export function descriptionsAsHelp(container: HTMLElement): () => void {
	const apply = (): void => {
		for (const item of Array.from(container.querySelectorAll<HTMLElement>(".setting-item"))) {
			const nameEl = item.querySelector<HTMLElement>(":scope > .setting-item-info > .setting-item-name");
			const descEl = item.querySelector<HTMLElement>(":scope > .setting-item-info > .setting-item-description");
			if (!nameEl || !descEl) continue;
			let icon = nameEl.querySelector<HTMLElement>(":scope > .anvil-hint-icon");
			const text = descEl.textContent?.trim() ?? "";
			const named = Array.from(nameEl.childNodes).some((n) => n !== icon && (n.textContent?.trim() ?? "") !== "");
			const ownHelp = nameEl.querySelector(":scope > .anvil-help-icon:not(.anvil-hint-icon)") !== null;
			const hint = text !== "" && named && !ownHelp && !item.hasClass(KEEP_DESCRIPTION);
			if (item.hasClass("anvil-desc-hinted") !== hint) item.toggleClass("anvil-desc-hinted", hint);
			if (!hint) {
				icon?.remove();
				continue;
			}
			if (!icon) {
				icon = nameEl.createSpan({ cls: "anvil-help-icon anvil-hint-icon", attr: { tabindex: "0" } });
				setIcon(icon, "help-circle");
			}
			if (icon.getAttribute("aria-label") !== text) setTooltip(icon, text, { delay: 250 });
		}
	};
	apply();
	// Our own changes come back through here once, and change nothing the second time.
	const observer = new MutationObserver(apply);
	observer.observe(container, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class"] });
	return () => observer.disconnect();
}

/** A help entry in full: what it does, more detail, the CSS it sets and examples. */
class HelpModal extends Modal {
	constructor(
		app: App,
		private entry: HelpEntry
	) {
		super(app);
	}

	onOpen(): void {
		const { entry } = this;
		this.titleEl.setText(entry.title);
		this.contentEl.addClass("anvil-help");
		this.contentEl.createEl("p", { text: entry.summary });
		for (const paragraph of entry.details ?? []) this.contentEl.createEl("p", { cls: "anvil-help-detail", text: paragraph });
		if (entry.css) this.contentEl.createEl("p", { cls: "anvil-help-css", text: `Sets the CSS ${entry.css}.` });
		if (!entry.examples?.length) return;
		this.contentEl.createEl("p", { cls: "anvil-help-examples-title", text: "Examples" });
		const list = this.contentEl.createEl("ul", { cls: "anvil-help-examples" });
		for (const example of entry.examples) {
			const item = list.createEl("li");
			item.createEl("code", { text: example.code });
			item.createSpan({ cls: "anvil-help-note", text: `: ${example.note}` });
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
