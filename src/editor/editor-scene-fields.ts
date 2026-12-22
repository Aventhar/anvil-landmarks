/**
 * The scene editor's Selected pane for the scene itself: its picture, id, size and place in the
 * note, its style, how it measures (scale, units, calibrating) and its travel modes.
 */

import { Setting } from "obsidian";
import { cleanSceneId } from "../scene/validate";
import { Point, VIEWER_ALIGNS, ViewerAlign } from "../scene/types";
import { measuring } from "../measure/current";
import { findMode, readSpeed, readTravelItem, timeUnitsFor } from "../measure/travel";
import { askLength, scaleFrom } from "./calibrate";
import { scaleText } from "../scene/write";
import { readScale, readViewSize, viewSizeText } from "../scene/values";
import { blankLook, isBlankLook } from "../look";
import { drawLookRows, lookRows } from "../look-fields";
import { addPictureButton, KEEP_DESCRIPTION } from "../kit/ui/fields";
import { AnvilChroniclesApi, CHRONICLES_API_VERSION, CHRONICLES_PLUGIN_ID } from "../kit/contracts/chronicles";
import { getApi } from "../kit/registry";
import { EditorState } from "./editor";
import type { SceneEditor } from "./editor";

/** The Selected pane for the scene itself: picture, size, style, measuring and travel. */
export class SceneFields {
	constructor(private editor: SceneEditor) {}

	/**
	 * The scene's settings, in the order they're needed: its picture and size, how it
	 * shows in a note, its name for links, then measuring, travel, and its style and box.
	 */
	sceneFields(el: HTMLElement): void {
		const state = this.editor.state as EditorState;
		const { draft } = state;
		el.createDiv({ cls: "lm-editor-pane-title", text: "Scene" });

		const picture = new Setting(el)
			.setName("Picture")
			.setDesc("A picture in the vault, by name or path.")
			.addText((t) => {
				t.setValue(draft.picture);
				// Applied on leaving the box: half a name finds no picture.
				t.inputEl.addEventListener("change", () => {
					const value = t.getValue().trim();
					if (!value || value === draft.picture) return;
					draft.picture = value;
					this.editor.changed();
					this.editor.renderCanvas();
				});
			});
		addPictureButton(picture, this.editor.app, (file) => {
			if (file.path === draft.picture) return;
			draft.picture = file.path;
			this.editor.changed();
			this.editor.renderCanvas();
			this.editor.renderSelected();
		});

		const size = new Setting(el)
			.setClass(KEEP_DESCRIPTION)
			.setName("Size")
			.setDesc(
				draft.size
					? `${draft.size.width} × ${draft.size.height} pixels. Landmarks are placed in these pixels.`
					: "Not recorded yet. Landmarks are placed in the picture's pixels, so the scene records its size."
			);
		void this.editor.pictureSize().then((actual) => {
			if (!actual || (draft.size && draft.size.width === actual.width && draft.size.height === actual.height)) return;
			size.setDesc(
				`${draft.size ? `Recorded as ${draft.size.width} × ${draft.size.height}, but the picture is` : "The picture is"} ${actual.width} × ${actual.height} pixels.`
			);
			size.addButton((b) =>
				b.setButtonText("Use the picture's size").onClick(() => {
					draft.size = actual;
					this.editor.changed(true);
					this.editor.renderSelected();
				})
			);
		});

		const VIEW_SIZE_HINT =
			"How big the scene shows in a note. 800 x 500 keeps that shape, shrinking for a narrower note; 100% x 500 is the note's width, 500 tall. Empty to take the picture's shape.";
		const viewSize = new Setting(el).setName("Viewer size").setDesc(VIEW_SIZE_HINT);
		viewSize.addText((t) => {
			t.setPlaceholder("The picture's shape").setValue(draft.viewSize ? viewSizeText(draft.viewSize) : "");
			t.onChange((value) => {
				const read = value.trim() ? readViewSize(value) : null;
				const valid = read === null || "value" in read;
				t.inputEl.toggleClass("lm-invalid", !valid);
				viewSize.settingEl.toggleClass(KEEP_DESCRIPTION, !valid);
				viewSize.setDesc(valid ? VIEW_SIZE_HINT : `This ${read && "problem" in read ? read.problem : ""}`);
				if (!valid) return;
				draft.viewSize = read && "value" in read ? read.value : null;
				this.editor.changed(false, false);
			});
		});
		new Setting(el)
			.setName("Viewer alignment")
			.setDesc("Where the scene sits in a note when it's narrower than the note.")
			.addDropdown((d) => {
				for (const align of VIEWER_ALIGNS) d.addOption(align, align[0].toUpperCase() + align.slice(1));
				d.setValue(draft.align).onChange((value) => {
					draft.align = value as ViewerAlign;
					this.editor.changed(false, false);
				});
			});

		new Setting(el)
			.setName("Multi-scene link identifier")
			.setDesc(
				"Names this scene after a # in links, as in [[Note#harbor]], for a note with more than one scene. Empty for the note's first scene. Links using an old name stop finding it."
			)
			.addText((t) => {
				t.setPlaceholder("None").setValue(draft.id);
				t.inputEl.addEventListener("change", () => {
					const value = cleanSceneId(t.getValue());
					t.setValue(value);
					if (value === draft.id) return;
					draft.id = value;
					this.editor.changed(false, false);
				});
			});

		this.measuringFields(el);
		this.travelFields(el);
		this.calendarField(el);
		this.lookFields(el);
	}

	/** The scene's own style (its `look`), over the vault's from Settings. */
	private lookFields(el: HTMLElement): void {
		const state = this.editor.state as EditorState;
		const { draft } = state;
		new Setting(el)
			.setName("Style")
			.setHeading()
			.setDesc("How this scene's landmarks look. What's left as the vault's follows Settings, so changing it there changes this scene too.");
		const look = draft.look ? { ...draft.look } : blankLook();
		const landmarksEl = el.createDiv();
		new Setting(el)
			.setName("Box")
			.setHeading()
			.setDesc("The box this scene shows in: its border, a line or a picture, corners, shadow, matte and background. What's left as the vault's follows Settings.");
		const boxEl = el.createDiv();
		const draw = (): void => {
			for (const [part, partEl] of [["landmarks", landmarksEl], ["box", boxEl]] as const) {
				partEl.empty();
				drawLookRows(
					partEl,
					lookRows(
						{
							app: this.editor.app,
							look,
							under: this.editor.host.data.look,
							fonts: () => this.editor.host.fontFamilies(),
							changed: (redraw) => {
								draft.look = isBlankLook(look) ? null : { ...look };
								this.editor.changed(false, false);
								if (redraw) draw();
							},
						},
						part
					)
				);
			}
		};
		draw();
	}

	/** The scene's scale, set by calibrating or typed, and the unit it's measured in. */
	private measuringFields(el: HTMLElement): void {
		const state = this.editor.state as EditorState;
		const { draft } = state;
		const { units } = measuring();
		new Setting(el).setName("Measuring").setHeading();

		const describe = (): string => {
			const cal = draft.calibrated;
			if (draft.scale && cal) {
				return `Calibrated from a line ${Math.round(Math.hypot(cal.to.x - cal.from.x, cal.to.y - cal.from.y))} pixels long that is ${cal.amount} ${cal.unit}, shown dotted on the picture.`;
			}
			if (draft.scale) return "How many picture pixels make how much of a unit. Calibrate to work it out from something you know.";
			return "Without a scale, measuring is in pixels. Calibrate: draw a line along something you know the length of.";
		};
		const scale = new Setting(el).setName("Scale").setDesc(describe());
		scale.addText((t) => {
			t.setPlaceholder("70 px = 5 ft").setValue(draft.scale ? scaleText(draft.scale) : "");
			t.onChange((value) => {
				const text = value.trim();
				const read = text ? readScale(text) : null;
				t.inputEl.toggleClass("lm-invalid", read !== null && "problem" in read);
				if (read && "problem" in read) return;
				draft.scale = read ? read.value : null;
				// A scale typed by hand isn't the one the line gave anymore.
				if (!draft.scale || !draft.calibrated || scaleText(scaleFrom(draft.calibrated)) !== scaleText(draft.scale)) draft.calibrated = null;
				scale.setDesc(describe());
				this.editor.changed(false, false);
			});
		});
		scale.addButton((b) =>
			b.setButtonText("Calibrate…").onClick(() => {
				this.editor.viewer?.calibrate(
					(from, to) => void this.calibrateFrom(from, to),
					() => this.editor.setTool(this.editor.tool)
				);
				this.editor.toolHintEl.setText("Click both ends of something you know the length of. Esc stops.");
			})
		);

		const from = draft.scale ? units.find(draft.scale.unit) : null;
		const family = from ? units.family(from) : [];
		new Setting(el)
			.setName("Measurement units")
			.setDesc(
				!draft.scale
					? "Set a scale first."
					: family.length
						? "The unit measurements are shown in."
						: `${draft.scale.unit} isn't a unit this vault knows, so measurements are shown in it as written. Add it in Settings to convert it.`
			)
			.addDropdown((d) => {
				const options: Record<string, string> = { "": draft.scale ? `As the scale (${draft.scale.unit})` : "As the scale" };
				for (const unit of family) {
					if (unit === from) continue;
					options[unit.def.symbol || unit.def.name] = unit.def.symbol ? `${unit.def.name} (${unit.def.symbol})` : unit.def.name;
				}
				// The scene's units, as written: the scale's own unit is "as the scale".
				const shown = units.find(draft.units);
				const current = !draft.units || (shown && shown === from) ? "" : draft.units;
				if (current && !(current in options) && !family.some((u) => u === shown)) options[current] = `${current} (not available)`;
				d.addOptions(options);
				d.setValue(shown && shown !== from && family.includes(shown) ? shown.def.symbol || shown.def.name : current);
				d.setDisabled(!draft.scale || !family.length);
				d.onChange((value) => {
					draft.units = value;
					this.editor.changed(true, false);
				});
			});
	}

	/**
	 * The scene's travel modes: those in Settings, each on or off for this scene, with
	 * a speed of its own if this scene needs one (horses on rough ground). Modes the
	 * scene names that Settings doesn't have are listed, to remove or to add in Settings.
	 */
	private travelFields(el: HTMLElement): void {
		const state = this.editor.state as EditorState;
		const { draft } = state;
		const { modes, units, timeUnits } = measuring();
		new Setting(el)
			.setName("Travel")
			.setHeading()
			.setDesc(
				draft.scale
					? "How long measured lines and paths take, for each way of traveling this scene uses. Modes are defined in Settings."
					: "Travel times need a scale. Modes are defined in Settings."
			);
		const items = (): Array<{ name: string; speed: string }> => draft.travel.map(readTravelItem);
		const write = (list: Array<{ name: string; speed: string }>): void => {
			draft.travel = list.map((i) => (i.speed ? `${i.name}: ${i.speed}` : i.name));
			this.editor.changed(false, false);
		};
		for (const mode of modes) {
			const index = (): number => items().findIndex((i) => findMode(modes, i.name) === mode);
			const on = index() >= 0;
			const row = new Setting(el)
				.setName(`${mode.icon ? `${mode.icon} ` : ""}${mode.name}`)
				.setDesc(`${mode.speed}${mode.hoursPerDay ? `, ${mode.hoursPerDay} h a day` : ""}.`);
			row.addText((t) => {
				t.setPlaceholder(mode.speed).setValue(on ? items()[index()].speed : "");
				t.setDisabled(!on);
				t.inputEl.setAttribute("aria-label", `${mode.name}'s speed in this scene`);
				t.onChange((value) => {
					const text = value.trim();
					const read = text ? readSpeed(text, units, timeUnitsFor(timeUnits, mode.hoursPerDay)) : null;
					t.inputEl.toggleClass("lm-invalid", read !== null && "problem" in read);
					if (read && "problem" in read) return;
					const list = items();
					const i = index();
					if (i < 0) return;
					// Written with the name in use, should the scene have an old one.
					list[i] = { name: mode.name, speed: text };
					write(list);
				});
			});
			row.addToggle((toggle) =>
				toggle.setValue(on).onChange((value) => {
					const list = items();
					const i = index();
					if (value && i < 0) list.push({ name: mode.name, speed: "" });
					if (!value && i >= 0) list.splice(i, 1);
					write(list);
					this.editor.renderSelected();
				})
			);
		}
		for (const item of items()) {
			if (findMode(modes, item.name)) continue;
			new Setting(el)
				.setName(item.name)
				.setDesc("This scene uses it, but it isn't a travel mode in Settings. Add it there, or take it out here.")
				.addExtraButton((b) =>
					b
						.setIcon("x")
						.setTooltip("Take it out of this scene")
						.onClick(() => {
							write(items().filter((i) => i.name !== item.name));
							this.editor.renderSelected();
						})
				);
		}
	}

	/**
	 * With Anvil-Chronicles, the calendar measured journeys date their arrival in: its
	 * default, or one the scene names. A name it doesn't have stays listed, so it isn't
	 * lost by opening the editor.
	 */
	private calendarField(el: HTMLElement): void {
		const { draft } = this.editor.state as EditorState;
		const api = getApi<AnvilChroniclesApi>(this.editor.app, CHRONICLES_PLUGIN_ID, CHRONICLES_API_VERSION);
		if (!api) return;
		let calendars: string[];
		let fallback: string | null;
		try {
			calendars = api.calendars();
			fallback = api.defaultCalendar();
		} catch {
			return;
		}
		if (!calendars.length && !draft.calendar) return;
		const named = draft.calendar ?? "";
		const found = calendars.find((c) => c.toLowerCase() === named.toLowerCase());
		new Setting(el)
			.setName("Scene default calendar")
			.setDesc("Measured lines and paths say when you'd arrive, in this calendar from Anvil-Chronicles.")
			.addDropdown((d) => {
				d.addOption("", fallback ? `Default (${fallback})` : "Default");
				for (const calendar of calendars) d.addOption(calendar, calendar);
				if (named && !found) d.addOption(named, `${named} (not in Anvil-Chronicles)`);
				d.setValue(found ?? named);
				d.onChange((value) => {
					if (value) draft.calendar = value;
					else delete draft.calendar;
					this.editor.changed(false, false);
				});
			});
	}

	/** The line drawn to calibrate from: its real length asked, and the scale worked out. */
	private async calibrateFrom(from: Point, to: Point): Promise<void> {
		this.editor.setTool(this.editor.tool);
		const length = await askLength(this.editor.app, measuring().units, from, to);
		const state = this.editor.state;
		if (!length || !state) return;
		state.draft.calibrated = { from, to, amount: length.amount, unit: length.unit };
		state.draft.scale = scaleFrom(state.draft.calibrated);
		if (state.draft.units && state.draft.units !== length.unit) {
			const shown = measuring().units.find(state.draft.units);
			const now = measuring().units.find(length.unit);
			if (!shown || !now || shown.root !== now.root) state.draft.units = "";
		}
		this.editor.changed(true, false);
		this.editor.select({ kind: "scene" });
	}
}
