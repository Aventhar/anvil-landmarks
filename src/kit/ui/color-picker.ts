// Generated from anvil-kit 1.16.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Picking a color, the same way in every Anvil plugin: the suite's palette first
 * (picking one links the setting to it), then the theme's colors, then a mixer with
 * the alpha Obsidian's own color control lacks. A color being mixed can be saved to
 * the palette under a name, for every Anvil plugin to offer.
 *
 * Moved from Anvil-Layouts. Hex is what the mixer writes, never what a field requires:
 * a color field stays free text, so var(), rgb(), hsl() and names are kept as typed.
 * Its styles come with the kit's tokens: classes start with anvil-color-.
 */

import { App, Modal, Notice, Setting } from "obsidian";
import { Rgba, formatHex, parseColor, toInputHex } from "../colors";
import { PaletteColor, paletteReference } from "../palette";
import type { PaletteStore } from "../palette-store";

/**
 * Resolves anything the browser understands (var(--text-muted), rebeccapurple, hsl())
 * by asking it. The probe has to be in the document for a custom property to have a
 * value at all, so it's attached to the element the color belongs near.
 */
export function resolveColor(value: string, context: HTMLElement): Rgba | null {
	const direct = parseColor(value);
	if (direct) return direct;
	const probe = context.createDiv();
	probe.hide();
	probe.setCssProps({ color: value });
	// Resolved through the probe's own window: in a popout the element belongs to a
	// different document, and the global getComputedStyle is the wrong one to ask.
	const computed = context.win.getComputedStyle(probe).color;
	probe.detach();
	return parseColor(computed);
}

/**
 * Obsidian's own colors, in the terms an author thinks in rather than by variable
 * name. These keep content readable in light and dark mode alike.
 */
export const THEME_COLORS: Array<[string, string]> = [
	["var(--text-normal)", "Normal text"],
	["var(--text-muted)", "Muted text"],
	["var(--text-faint)", "Faint text"],
	["var(--text-accent)", "Accent"],
	["var(--text-error)", "Error red"],
	["var(--background-primary)", "Page background"],
	["var(--background-secondary)", "Panel background"],
	["var(--background-modifier-border)", "Border"],
	["transparent", "Transparent"],
];

export interface ColorPickerOptions {
	/** The suite's palette, offered first, and saved to. Without it, no palette. */
	palette?: PaletteStore | null;
	/** Where the palette is managed, for the hint when it's empty: "Settings → Anvil-Layouts → Colors". */
	paletteHome?: string;
	/** Offer the theme's colors. On unless a field can't use them. */
	themeColors?: boolean;
}

export class ColorPickerModal extends Modal {
	private color: Rgba;

	constructor(
		app: App,
		private title: string,
		/** The color now, in any form; what can't be read starts the mixer at black. */
		initial: Rgba | string | null,
		private onPick: (value: string) => void,
		private options: ColorPickerOptions = {}
	) {
		super(app);
		const start = typeof initial === "string" ? parseColor(initial) : initial;
		this.color = { ...(start ?? { r: 0, g: 0, b: 0, a: 1 }) };
	}

	onOpen(): void {
		this.titleEl.setText(this.title);
		this.contentEl.addClass("anvil-color-modal");
		const { palette } = this.options;
		const colors: PaletteColor[] = palette?.colors() ?? [];

		if (palette) {
			// Your own named colors come first: picking one links the setting to it, so
			// changing the color changes this too, in every Anvil plugin.
			const yours = new Setting(this.contentEl).setName("Your colors");
			if (colors.length === 0) {
				yours.setDesc(
					`Save a color below to reuse it everywhere${this.options.paletteHome ? `, or name colors under ${this.options.paletteHome}` : ""}. Every Anvil plugin offers them.`
				);
			} else {
				yours.setDesc("Linked: change one and everything using it follows, in every Anvil plugin.");
				const row = yours.controlEl.createDiv({ cls: "anvil-color-swatches" });
				for (const color of colors) {
					const swatch = row.createEl("button", { cls: "anvil-color-swatch", attr: { "aria-label": color.name, title: color.name } });
					swatch.createDiv({ cls: "anvil-color-swatch-fill" }).setCssProps({ background: color.value });
					swatch.addEventListener("click", () => {
						this.onPick(paletteReference(color));
						this.close();
					});
				}
			}
		}

		// Above the mixer on purpose: a theme color is almost always the better answer,
		// as it follows the reader's light or dark mode where a fixed color can't.
		if (this.options.themeColors !== false) {
			new Setting(this.contentEl)
				.setName("Theme color")
				.setDesc("Follows the reader's theme. Picks immediately.")
				.addDropdown((dd) => {
					dd.addOption("", "Choose…");
					for (const [value, label] of THEME_COLORS) dd.addOption(value, label);
					dd.setValue("").onChange((v) => {
						if (!v) return;
						this.onPick(v);
						this.close();
					});
				});
		}

		const preview = this.contentEl.createDiv({ cls: "anvil-color-preview" });
		const fill = preview.createDiv({ cls: "anvil-color-preview-fill" });
		const readout = this.contentEl.createDiv({ cls: "anvil-color-readout" });
		const refresh = (): void => {
			fill.setCssProps({ background: formatHex(this.color) });
			readout.setText(formatHex(this.color));
		};

		new Setting(this.contentEl).setName("Color").addColorPicker((picker) =>
			picker.setValue(toInputHex(this.color)).onChange((hex) => {
				const next = parseColor(hex);
				if (!next) return;
				// The native control knows nothing about alpha, so keep ours.
				this.color = { ...next, a: this.color.a };
				refresh();
			})
		);

		new Setting(this.contentEl)
			.setName("Opacity")
			.setDesc("100 is fully opaque. Below that, whatever sits behind shows through.")
			.addSlider((slider) =>
				slider
					.setLimits(0, 100, 1)
					.setValue(Math.round(this.color.a * 100))
					.onChange((v) => {
						this.color.a = v / 100;
						refresh();
					})
			);

		if (palette && !palette.readOnly) {
			let name = "";
			new Setting(this.contentEl)
				.setName("Save to your colors")
				.setDesc("Name this color to use it here and keep it in the palette every Anvil plugin offers.")
				.addText((t) =>
					t.setPlaceholder("Deep ink").onChange((v) => {
						name = v;
					})
				)
				.addButton((b) =>
					b.setButtonText("Save and use").onClick(async () => {
						if (!name.trim()) {
							new Notice("Give the color a name to save it.");
							return;
						}
						try {
							const saved = await palette.add(name, formatHex(this.color));
							this.onPick(paletteReference(saved));
							this.close();
						} catch (err) {
							new Notice(err instanceof Error ? err.message : "The color couldn't be saved.");
						}
					})
				);
		}

		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) =>
				b
					.setButtonText("Use this color")
					.setCta()
					.onClick(() => {
						this.onPick(formatHex(this.color));
						this.close();
					})
			);

		refresh();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export interface PaletteRowOptions {
	/** What the row says under the name: where the color is used, say. */
	desc?: string;
	/**
	 * Asked before deleting; return false to keep the color. Settings using it keep
	 * their look either way, through their fallbacks.
	 */
	confirmDelete?: () => boolean | Promise<boolean>;
	/** After a rename or delete, to redraw the list. */
	changed?: () => void;
}

/**
 * One palette color in a settings list: its name, its color, its value as text, and
 * Delete. The same row in every plugin's settings, all changing the one palette.
 */
export function drawPaletteRow(setting: Setting, palette: PaletteStore, color: PaletteColor, options: PaletteRowOptions = {}): void {
	if (options.desc) setting.setDesc(options.desc);
	const locked = palette.readOnly;
	setting.addText((t) => {
		t.setValue(color.name).setDisabled(locked);
		t.inputEl.setAttr("aria-label", "Color name");
		t.inputEl.addEventListener("change", () => {
			void palette.rename(color.id, t.getValue()).then(() => options.changed?.());
		});
	});
	let valueBox: { setValue(v: string): unknown } | null = null;
	setting.addColorPicker((picker) => {
		// The native picker only knows #rrggbb; anything else stays in the box beside.
		if (/^#[0-9a-f]{6}$/i.test(color.value)) picker.setValue(color.value);
		picker.setDisabled(locked).onChange((hex) => {
			palette.setValue(color.id, hex);
			valueBox?.setValue(hex);
		});
	});
	setting.addText((t) => {
		valueBox = t;
		t.setValue(color.value).setDisabled(locked);
		t.inputEl.setAttr("aria-label", "Color value");
		t.inputEl.addClass("anvil-color-value");
		t.inputEl.addEventListener("change", () => palette.setValue(color.id, t.getValue()));
	});
	setting.addExtraButton((btn) =>
		btn
			.setIcon("trash-2")
			.setTooltip("Delete")
			.setDisabled(locked)
			.onClick(async () => {
				if (options.confirmDelete && !(await options.confirmDelete())) return;
				await palette.remove(color.id);
				options.changed?.();
			})
	);
}

/** What deleting a palette color asks, in every plugin. */
export const PALETTE_DELETE_DETAIL = "Everything using it, in every Anvil plugin, keeps its look: the color is written into each place it was used.";
