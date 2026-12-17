/**
 * The look's fields, shared by Settings (the vault's look) and the scene editor (a
 * scene's, over the vault's). Each field left unset follows what's under it: the
 * vault's look for a scene, the theme for the vault. Rows are given as name,
 * description and a render, so Settings can list them as definitions and the editor
 * draw them as Settings.
 */

import { addColorSwatch, colorName } from "./color-field";
import { App, Notice, Setting } from "obsidian";
import { FontPickerModal, fontLabel } from "./kit";
import { LABEL_SIZE_MAX, LABEL_SIZE_MIN, LabelsShown, Look, PinSize, readLookValue } from "./look";

export interface LookRow {
	name: string;
	desc: string;
	render(setting: Setting): void;
}

export interface LookFieldsOptions {
	app: App;
	/** The look being changed: the vault's, or a scene's. */
	look: Look;
	/** For a scene's look, the vault's, which its unset fields follow; null for the vault's own. */
	under: Look | null;
	/** The Import fonts tool's families, offered first in the font picker. */
	fonts: () => string[];
	/** Called after each change; `redraw` when the rows should be drawn again to show it. */
	changed: (redraw: boolean) => void;
}

/** What the theme gives for each color left unset all the way down, as CSS draws it. */
const THEME_CSS = {
	color: "var(--interactive-accent)",
	labelColor: "var(--text-normal)",
	labelBackground: "var(--background-primary)",
};

const PIN_NAMES: Record<PinSize, string> = { small: "Small", medium: "Medium", large: "Large" };
const LABEL_NAMES: Record<LabelsShown, string> = { always: "Always", pointed: "When pointed at", never: "Never" };

/** What the theme gives, for each field left unset all the way down. */
const THEME = {
	color: "the theme's accent color",
	labelColor: "the theme's text color",
	labelBackground: "the theme's background",
	labelFont: "the theme's interface font",
	labelSize: "the theme's small text",
};

export function lookRows(options: LookFieldsOptions): LookRow[] {
	const { look, under, changed } = options;
	const scene = under !== null;
	/** What an unset field follows, in words. */
	const follows = (field: keyof typeof THEME, describe: (value: string) => string = (v) => v): string => {
		const value = under?.[field];
		if (value !== undefined && value !== null && value !== "") return `the vault's look: ${describe(String(value))}`;
		return THEME[field];
	};
	const inherited = (value: string): string => (scene ? `Vault's (${value})` : value);

	const colorRow = (field: "color" | "labelColor", name: string, what: string): LookRow => ({
		name,
		desc: look[field] ? `${what} ${colorName(look[field])}.` : `${what} following ${follows(field, colorName)}.`,
		render: (setting) => {
			addColorSwatch(setting, {
				app: options.app,
				title: name,
				value: look[field],
				unset: under?.[field] || THEME_CSS[field],
				pick: (value) => {
					look[field] = value;
					changed(true);
				},
			});
			setting.addExtraButton((b) =>
				b
					.setIcon("rotate-ccw")
					.setTooltip(scene ? "Back to the vault's" : "Back to the theme's")
					.setDisabled(!look[field])
					.onClick(() => {
						look[field] = "";
						changed(true);
					})
			);
		},
	});

	const background = look.labelBackground;
	return [
		{
			name: "Pin size",
			desc: "Pins and their icons, the same size on screen at any zoom.",
			render: (setting) => {
				setting.addDropdown((d) => {
					if (scene) d.addOption("", inherited(PIN_NAMES[under?.pin ?? "medium"]));
					for (const [key, label] of Object.entries(PIN_NAMES)) d.addOption(key, label);
					d.setValue(look.pin ?? (scene ? "" : "medium")).onChange((value) => {
						look.pin = (value || null) as PinSize | null;
						changed(false);
					});
				});
			},
		},
		colorRow("color", "Color", "Pins, dots, and areas' and paths' outlines:"),
		{
			name: "Labels",
			desc: "When landmarks' labels show. Pointed at also covers focused, selected and open; popups always show the name.",
			render: (setting) => {
				setting.addDropdown((d) => {
					if (scene) d.addOption("", inherited(LABEL_NAMES[under?.labels ?? "always"]));
					for (const [key, label] of Object.entries(LABEL_NAMES)) d.addOption(key, label);
					d.setValue(look.labels ?? (scene ? "" : "always")).onChange((value) => {
						look.labels = (value || null) as LabelsShown | null;
						changed(false);
					});
				});
			},
		},
		{
			name: "Lift when pointed at",
			desc: "Pins grow a little and cast a deeper shadow when pointed at.",
			render: (setting) => {
				if (!scene) {
					setting.addToggle((t) =>
						t.setValue(look.lift !== false).onChange((on) => {
							look.lift = on ? null : false;
							changed(false);
						})
					);
					return;
				}
				setting.addDropdown((d) => {
					d.addOption("", inherited(under?.lift === false ? "Off" : "On"));
					d.addOption("on", "On");
					d.addOption("off", "Off");
					d.setValue(look.lift === null ? "" : look.lift ? "on" : "off").onChange((value) => {
						look.lift = value === "" ? null : value === "on";
						changed(false);
					});
				});
			},
		},
		colorRow("labelColor", "Label color", "Labels' text:"),
		{
			name: "Label background",
			desc:
				background === "none"
					? "None: labels sit straight on the picture, with a faint halo to read by."
					: background
						? `Behind labels: ${colorName(background)}.`
						: `Behind labels: following ${follows("labelBackground", (v) => (v === "none" ? "none" : colorName(v)))}.`,
			render: (setting) => {
				const underBackground = under?.labelBackground;
				addColorSwatch(setting, {
					app: options.app,
					title: "Label background",
					value: background === "none" ? "" : background,
					unset: background === "none" || underBackground === "none" ? "transparent" : underBackground || THEME_CSS.labelBackground,
					pick: (value) => {
						look.labelBackground = value;
						changed(true);
					},
				});
				setting.addExtraButton((b) =>
					b
						.setIcon("ban")
						.setTooltip("No background")
						.setDisabled(background === "none")
						.onClick(() => {
							look.labelBackground = "none";
							changed(true);
						})
				);
				setting.addExtraButton((b) =>
					b
						.setIcon("rotate-ccw")
						.setTooltip(scene ? "Back to the vault's" : "Back to the theme's")
						.setDisabled(!background)
						.onClick(() => {
							look.labelBackground = "";
							changed(true);
						})
				);
			},
		},
		{
			name: "Label font",
			desc: look.labelFont
				? `${fontLabel(look.labelFont)}. Fonts from Anvil-Tools' Import fonts tool come first.`
				: `Following ${follows("labelFont", fontLabel)}. Fonts from Anvil-Tools' Import fonts tool come first.`,
			render: (setting) => {
				setting.addButton((b) =>
					b.setButtonText(look.labelFont ? fontLabel(look.labelFont) : "Choose…").onClick(() => {
						new FontPickerModal(options.app, options.fonts, (value) => {
							look.labelFont = value;
							changed(true);
						}).open();
					})
				);
				setting.addExtraButton((b) =>
					b
						.setIcon("rotate-ccw")
						.setTooltip(scene ? "Back to the vault's" : "Back to the theme's")
						.setDisabled(!look.labelFont)
						.onClick(() => {
							look.labelFont = "";
							changed(true);
						})
				);
			},
		},
		{
			name: "Label size",
			desc: `In pixels, from ${LABEL_SIZE_MIN} to ${LABEL_SIZE_MAX}. Empty follows ${follows("labelSize", (v) => `${v} px`)}.`,
			render: (setting) => {
				setting.addText((t) => {
					t.inputEl.type = "number";
					t.inputEl.min = String(LABEL_SIZE_MIN);
					t.inputEl.max = String(LABEL_SIZE_MAX);
					t.setPlaceholder(under?.labelSize ? String(under.labelSize) : "13")
						.setValue(look.labelSize ? String(look.labelSize) : "")
						.onChange((value) => {
							if (!value.trim()) {
								look.labelSize = null;
								changed(false);
								return;
							}
							const read = readLookValue("labelSize", value);
							if ("problem" in read) return;
							look.labelSize = read.value as number;
							changed(false);
						});
					t.inputEl.addEventListener("blur", () => {
						const value = t.getValue().trim();
						if (value && "problem" in readLookValue("labelSize", value)) {
							new Notice(`A label size should be from ${LABEL_SIZE_MIN} to ${LABEL_SIZE_MAX} pixels.`);
							t.setValue(look.labelSize ? String(look.labelSize) : "");
						}
					});
				});
			},
		},
	];
}

/** Draws the rows as Settings, for the scene editor. */
export function drawLookRows(el: HTMLElement, rows: LookRow[]): void {
	for (const row of rows) {
		const setting = new Setting(el).setName(row.name).setDesc(row.desc);
		row.render(setting);
	}
}
