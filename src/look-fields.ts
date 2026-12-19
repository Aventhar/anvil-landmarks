/**
 * The look's fields, shared by Settings (the vault's look) and the scene editor (a
 * scene's, over the vault's). Each field left unset follows what's under it: the
 * vault's look for a scene, the theme for the vault. Rows are given as name,
 * description and a render, so Settings can list them as definitions and the editor
 * draw them as Settings. A landmark's own label settings use the label rows, over the
 * scene's look.
 */

import { addColorSwatch, colorName } from "./color-field";
import { App, Notice, Setting } from "obsidian";
import { FontPickerModal, fontLabel } from "./kit";
import {
	BOX_BORDER_MAX,
	BOX_MATTE_MAX,
	BOX_RADIUS_MAX,
	BoxBorderStyle,
	BoxShadow,
	LABEL_SIZE_MAX,
	LABEL_SIZE_MIN,
	LABEL_POSITION_NAMES,
	LabelPosition,
	LabelsShown,
	Look,
	PIN_NAMES,
	PinSize,
	readLookValue,
} from "./look";
import { PictureFileModal } from "./picture-modal";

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
	/** Whose look `under` is, in words: "vault's" unless said. */
	underName?: string;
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
	boxBorderColor: "var(--background-modifier-border)",
	boxBackground: "var(--background-secondary)",
};

const LABEL_NAMES: Record<LabelsShown, string> = { always: "Always", pointed: "When pointed at", clicked: "When clicked", never: "Never" };

/** The label rows' names, shorter under a landmark's Label heading. */
const LABEL_ROW_NAMES: Record<string, string> = {
	Labels: "Shows",
	"Label position": "Position",
	"Label color": "Color",
	"Label background": "Background",
	"Label font": "Font",
	"Label size": "Size",
};

/** What the theme gives, for each field left unset all the way down. */
const THEME = {
	color: "the theme's accent color",
	labelColor: "the theme's text color",
	labelBackground: "the theme's background",
	labelFont: "the theme's interface font",
	labelSize: "the theme's small text",
	boxBorder: "a thin line",
	boxBorderStyle: "solid",
	boxBorderColor: "the theme's border color",
	boxRadius: "the theme's",
	boxShadow: "none",
	boxMatte: "none",
	boxBackground: "the theme's secondary background",
	boxPicture: "none",
	boxPictureSlice: "30",
	boxPictureRepeat: "stretch",
};

const STYLE_NAMES: Record<BoxBorderStyle, string> = { solid: "Solid", dashed: "Dashed", dotted: "Dotted", double: "Double", groove: "Groove", ridge: "Ridge" };
const SHADOW_NAMES: Record<BoxShadow, string> = { none: "None", soft: "Soft", strong: "Strong" };
const REPEAT_NAMES: Record<string, string> = { stretch: "Stretch", repeat: "Repeat", round: "Repeat, fitted", space: "Repeat, spaced" };

/** The look's rows: how landmarks look, or the box the scene shows in. */
export function lookRows(options: LookFieldsOptions, part: "landmarks" | "box" | "label" = "landmarks"): LookRow[] {
	const { look, under, changed } = options;
	const scene = under !== null;
	const underName = options.underName ?? "vault's";
	const back = scene ? `Back to the ${underName}` : "Back to the theme's";
	/** One landmark's own label rows, worded for it. */
	const one = part === "label";
	/** What an unset field follows, in words. */
	const follows = (field: keyof typeof THEME, describe: (value: string) => string = (v) => v): string => {
		const value = under?.[field];
		if (value !== undefined && value !== null && value !== "") return `the ${underName} look: ${describe(String(value))}`;
		return THEME[field];
	};
	const inherited = (value: string): string => (scene ? `${underName.charAt(0).toUpperCase()}${underName.slice(1)} (${value})` : value);

	const reset = (setting: Setting, isSet: boolean, clear: () => void): void => {
		setting.addExtraButton((b) =>
			b
				.setIcon("rotate-ccw")
				.setTooltip(back)
				.setDisabled(!isSet)
				.onClick(() => {
					clear();
					changed(true);
				})
		);
	};

	if (part === "box") return boxRows();
	if (part === "landmarks") return landmarkRows();
	return landmarkRows()
		.filter((row) => row.name in LABEL_ROW_NAMES)
		.map((row) => ({ ...row, name: LABEL_ROW_NAMES[row.name] }));

	function landmarkRows(): LookRow[] {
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
						.setTooltip(back)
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
				desc: one
					? "When this label shows. When pointed at also covers focused, selected and open; when clicked, only while its popup is open or it's selected."
					: "When labels show. When pointed at also covers focused, selected and open; when clicked, only while open or selected. Popups always show the name.",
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
				name: "Label position",
				desc: one
					? "Where this label sits around its pin. With no icon, an area's or path's label sits on its middle unless set here."
					: "Where labels sit around their pins. An area's or path's label with no icon stays on its middle unless the landmark sets its own.",
				render: (setting) => {
					setting.addDropdown((d) => {
						d.addOption("", inherited(under?.labelPosition ? LABEL_POSITION_NAMES[under.labelPosition] : "Bottom"));
						if (!scene) d.selectEl.options[0].text = "Bottom";
						for (const [key, label] of Object.entries(LABEL_POSITION_NAMES)) if (scene || key !== "bottom") d.addOption(key, label);
						d.setValue(look.labelPosition ?? "").onChange((value) => {
							look.labelPosition = (value || null) as LabelPosition | null;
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
			colorRow("labelColor", "Label color", one ? "Its text:" : "Labels' text:"),
			{
				name: "Label background",
				desc:
					background === "none"
						? `None: ${one ? "it sits" : "labels sit"} straight on the picture, with a faint halo to read by.`
						: background
							? `Behind ${one ? "it" : "labels"}: ${colorName(background)}.`
							: `Behind ${one ? "it" : "labels"}: following ${follows("labelBackground", (v) => (v === "none" ? "none" : colorName(v)))}.`,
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
							.setTooltip(back)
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
							.setTooltip(back)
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

	/** The box a scene shows in: its border, a line or a picture, corners, shadow, matte and background. */
	function boxRows(): LookRow[] {
		const pixelsRow = (field: "boxBorder" | "boxRadius" | "boxMatte", name: string, what: string, max: number, placeholder: string): LookRow => ({
			name,
			desc: `${what} In pixels, from 0 to ${max}. Empty follows ${follows(field, (v) => `${v} px`)}.`,
			render: (setting) => {
				setting.addText((t) => {
					t.inputEl.type = "number";
					t.inputEl.min = "0";
					t.inputEl.max = String(max);
					const shown = (): string => (look[field] === null ? "" : String(look[field]));
					t.setPlaceholder(under?.[field] != null ? String(under[field]) : placeholder)
						.setValue(shown())
						.onChange((value) => {
							if (!value.trim()) {
								look[field] = null;
								changed(false);
								return;
							}
							const read = readLookValue(field, value);
							if ("problem" in read) return;
							look[field] = read.value as number;
							changed(false);
						});
					t.inputEl.addEventListener("blur", () => {
						const value = t.getValue().trim();
						if (value && "problem" in readLookValue(field, value)) {
							new Notice(`${name} should be from 0 to ${max} pixels.`);
							t.setValue(shown());
						}
					});
				});
			},
		});

		const boxColorRow = (field: "boxBorderColor" | "boxBackground", name: string, what: string): LookRow => ({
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
				reset(setting, !!look[field], () => (look[field] = ""));
			},
		});

		const choiceRow = (field: "boxBorderStyle" | "boxShadow" | "boxPictureRepeat", name: string, desc: string, names: Record<string, string>, fallback: string): LookRow => ({
			name,
			desc,
			render: (setting) => {
				setting.addDropdown((d) => {
					if (scene) d.addOption("", inherited(names[under?.[field] || fallback]));
					for (const [key, label] of Object.entries(names)) d.addOption(key, label);
					d.setValue(look[field] || (scene ? "" : fallback)).onChange((value) => {
						(look as unknown as Record<string, string | null>)[field] = field === "boxPictureRepeat" ? value : value || null;
						changed(false);
					});
				});
			},
		});

		const picture = look.boxPicture;
		return [
			pixelsRow("boxBorder", "Border", "The line around the box; 0 for none.", BOX_BORDER_MAX, "1"),
			choiceRow("boxBorderStyle", "Border style", "How the line is drawn. Double, groove and ridge want a border of 3 pixels or more.", STYLE_NAMES, "solid"),
			boxColorRow("boxBorderColor", "Border color", "The line:"),
			pixelsRow("boxRadius", "Corner radius", "How round the box's corners are.", BOX_RADIUS_MAX, "8"),
			choiceRow("boxShadow", "Shadow", "A shadow under the box, lifting it off the note. Not in a tab of its own.", SHADOW_NAMES, "none"),
			pixelsRow("boxMatte", "Matte", "Space between the border and the picture, in the box's background.", BOX_MATTE_MAX, "0"),
			boxColorRow("boxBackground", "Background", "Behind the picture, where it doesn't fill the box, and the matte:"),
			{
				name: "Border picture",
				desc: picture
					? `${picture}, cut into corners and edges and drawn as the border, as wide as Border or 24 pixels.`
					: `A picture drawn as the border: an ornate frame, a photo mount, a torn edge. Its corners stay as they are and its edges stretch or repeat. Now ${follows("boxPicture")}.`,
				render: (setting) => {
					setting.addButton((b) =>
						b.setButtonText(picture ? "Change…" : "Choose…").onClick(() => {
							new PictureFileModal(options.app, "A picture to draw as the border", (file) => {
								look.boxPicture = file.path;
								changed(true);
							}).open();
						})
					);
					reset(setting, !!picture, () => (look.boxPicture = ""));
				},
			},
			{
				name: "Border picture's corners",
				desc: `How far in from the picture's edges its corners end: in its own pixels (30), or as a share of it (33%). Empty follows ${follows("boxPictureSlice")}.`,
				render: (setting) => {
					setting.addText((t) => {
						t.setPlaceholder(under?.boxPictureSlice || "30")
							.setValue(look.boxPictureSlice)
							.onChange((value) => {
								const read = value.trim() ? readLookValue("boxPictureSlice", value) : { value: "" };
								t.inputEl.toggleClass("lm-invalid", "problem" in read);
								if ("problem" in read) return;
								look.boxPictureSlice = read.value as string;
								changed(false);
							});
					});
				},
			},
			choiceRow("boxPictureRepeat", "Border picture's edges", "How the picture's edges fill the sides between its corners.", REPEAT_NAMES, "stretch"),
		];
	}
}

/** Draws the rows as Settings, for the scene editor. */
export function drawLookRows(el: HTMLElement, rows: LookRow[]): void {
	for (const row of rows) {
		const setting = new Setting(el).setName(row.name).setDesc(row.desc);
		row.render(setting);
	}
}
