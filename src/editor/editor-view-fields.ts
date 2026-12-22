/**
 * The scene editor's Selected pane for a view (which layers and overlays show, and their own
 * settings) and for a tour (its stops, in order).
 */

import { differsInView, editView, sameAsEveryView, useForEveryView } from "../scene/view-settings";
import { Notice, Setting } from "obsidian";
import { KEEP_DESCRIPTION } from "../kit/ui/fields";
import { zoomLevelText } from "../scene/write";
import { readZoomLevel } from "../scene/values";
import { landmarkAt } from "../view/landmarks";
import { landmarkName } from "./draft";
import { moveStop, newStop, renameTour, stopName, stopTarget } from "../tour/tour";
import { findFocus } from "../window-plan";
import { renameView, saveView, setViewChoosesOverlays, setViewLayer, setViewOverlay } from "../scene/views";
import { EditorState } from "./editor";
import type { SceneEditor } from "./editor";

/** The Selected pane for a view or a tour. */
export class ViewFields {
	constructor(private editor: SceneEditor) {}

	/** Shows a view on the canvas: its layers, and its overlays if it chooses them. */
	showViewNow(name: string): void {
		this.editViewNow(name);
	}

	/**
	 * Edits a view: shows it on the canvas, and settings changed from now on are its own.
	 * An empty name edits the scene's own settings, for every view.
	 */
	private editViewNow(name: string): void {
		const state = this.editor.state;
		if (!state || (name && !(name in state.draft.views))) return;
		state.draft = editView(state.draft, name);
		this.editor.changed(true);
		this.editor.renderAll();
		this.editor.viewer?.refreshLayers();
	}

	/** Whose settings a layer's or overlay's changes are: the view being edited, or every view. */
	viewTargetField(el: HTMLElement): void {
		const draft = this.editor.state?.draft;
		if (!draft || !Object.keys(draft.views).length) return;
		const view = draft.editing?.view ?? "";
		new Setting(el)
			.setName("Settings for")
			.setDesc(
				view
					? `Settings changed here are ${view}'s own, and show only in ${view}. Showing, hiding and locking are for every view.`
					: "Settings changed here are the scene's own, for every view, except where a view sets its own."
			)
			.addDropdown((d) => {
				d.addOption("", "Every view");
				for (const name of Object.keys(draft.views)) d.addOption(name, name);
				d.setValue(view).onChange((value) => this.editViewNow(value));
			});
	}

	/** In a layer's or overlay's settings, while editing a view that gives it settings of its own. */
	ownSettingsRow(el: HTMLElement, kind: "layer" | "overlay", name: string): void {
		const draft = this.editor.state?.draft;
		const view = draft?.editing?.view;
		if (!draft || !view || !differsInView(draft, kind, name)) return;
		const done = (): void => {
			this.editor.changed(true);
			this.editor.renderSelected();
			this.editor.viewer?.refreshLayers();
		};
		new Setting(el)
			.setName(`${view}'s own settings`)
			.setDesc(`${view} shows this ${kind} with settings of its own.`)
			.addButton((b) =>
				b.setButtonText("Same as every view").onClick(() => {
					sameAsEveryView(draft, kind, name);
					done();
				})
			)
			.addButton((b) =>
				b.setButtonText("Use for every view").onClick(() => {
					useForEveryView(draft, kind, name);
					done();
				})
			);
	}


	/** A view: its name, and the layers and overlays it shows. */
	viewFields(el: HTMLElement, name: string): void {
		const state = this.editor.state as EditorState;
		const { draft } = state;
		el.createDiv({ cls: "lm-editor-pane-title", text: "View" });
		new Setting(el)
			.setName("Name")
			.setDesc("How the scene sidebar lists it, and the name a window's view: gives.")
			.addText((t) => {
				t.setValue(name);
				t.inputEl.addEventListener("change", () => {
					const next = t.getValue().trim();
					if (next === name) return;
					if (!renameView(draft, name, next)) {
						new Notice("A view needs a name no other view has.");
						t.setValue(name);
						return;
					}
					state.selection = { kind: "view", name: next };
					this.editor.changed(true);
					// The fields below name the view: draw them again under its new name.
					this.editor.renderSelected();
				});
			});
		new Setting(el)
			.setName("Show it")
			.setDesc("Shows its layers on the picture and hides the rest, as the sidebar does; or set it from what's shown now.")
			.addButton((b) => b.setButtonText("Show it").onClick(() => this.showViewNow(name)))
			.addButton((b) =>
				b.setButtonText("Set from what's shown").onClick(() => {
					saveView(draft, name);
					this.editor.changed(true);
					this.editor.renderSelected();
				})
			);

		el.createDiv({ cls: "lm-editor-subheading", text: "Layers it shows" });
		if (!draft.layers.length) el.createDiv({ cls: "lm-editor-hint", text: "No layers yet. A view with none shows just the picture and its landmarks." });
		for (const layer of [...draft.layers].reverse()) {
			new Setting(el).setName(layer.name).addToggle((t) =>
				t.setValue(draft.views[name]?.includes(layer.name) ?? false).onChange((on) => {
					setViewLayer(draft, name, layer.name, on);
					this.editor.changed(true);
				})
			);
		}

		if (!draft.overlays.length) return;
		const chooses = name in draft.viewOverlays;
		new Setting(el)
			.setName("Chooses its overlays")
			.setDesc(chooses ? "Shows the overlays below and hides the rest." : "Off, showing it leaves the overlays as they are.")
			.addToggle((t) =>
				t.setValue(chooses).onChange((on) => {
					setViewChoosesOverlays(draft, name, on);
					this.editor.changed(true, false);
					this.editor.renderSelected();
				})
			);
		if (!chooses) return;
		for (const overlay of draft.overlays) {
			new Setting(el).setName(overlay.name).addToggle((t) =>
				t.setValue(draft.viewOverlays[name]?.includes(overlay.name) ?? false).onChange((on) => {
					setViewOverlay(draft, name, overlay.name, on);
					this.editor.changed(true);
				})
			);
		}
	}

	/** A tour: its name, its zoom, and its stops in order. */
	tourFields(el: HTMLElement, index: number): void {
		const state = this.editor.state as EditorState;
		const { draft } = state;
		const tour = draft.tours[index];
		el.createDiv({ cls: "lm-editor-pane-title", text: "Tour" });
		new Setting(el)
			.setName("Name")
			.setDesc("How the scene lists it, and the name a window's tour: gives.")
			.addText((t) => {
				t.setValue(tour.name);
				t.inputEl.addEventListener("change", () => {
					if (t.getValue().trim() === tour.name) return;
					if (!renameTour(draft, tour, t.getValue())) {
						new Notice("A tour needs a name no other tour has.");
						t.setValue(tour.name);
						return;
					}
					this.editor.changed(true);
				});
			});
		const zoomField = (setting: Setting, value: number | null, set: (zoom: number | null) => void, placeholder: string): void => {
			setting.addText((t) => {
				t.setPlaceholder(placeholder).setValue(value === null ? "" : zoomLevelText(value));
				t.inputEl.addClass("lm-tour-zoom");
				t.onChange((text) => {
					const read = text.trim() ? readZoomLevel(text) : null;
					const valid = read === null || "value" in read;
					t.inputEl.toggleClass("lm-invalid", !valid);
					if (!valid) return;
					set(read && "value" in read ? read.value : null);
					this.editor.changed(false, false);
				});
			});
		};
		zoomField(
			new Setting(el).setName("Zoom").setDesc("Each stop is shown at this zoom, unless it has its own. Empty keeps the zoom as it is."),
			tour.zoom,
			(zoom) => (tour.zoom = zoom),
			"Keep it"
		);

		el.createDiv({ cls: "lm-editor-subheading", text: "Stops" });
		const notes = this.editor.canvasNotes();
		tour.stops.forEach((stop, i) => {
			const ref = findFocus(draft, notes, stopTarget(stop.landmark));
			const landmark = ref ? landmarkAt(draft, notes, ref) : null;
			const setting = new Setting(el)
				.setName(`${i + 1}. ${landmark ? landmarkName(landmark) : stop.landmark}`)
				.setDesc(landmark ? "" : "Not a landmark on this scene: the tour goes past it.");
			setting.settingEl.addClass("lm-tour-stop-row", KEEP_DESCRIPTION);
			zoomField(setting, stop.zoom, (zoom) => (stop.zoom = zoom), "Zoom");
			const move = (by: -1 | 1): void => {
				if (!moveStop(tour, i, by)) return;
				this.editor.changed(true);
				this.editor.renderSelected();
			};
			setting
				.addExtraButton((b) => b.setIcon("arrow-up").setTooltip("Earlier").setDisabled(i === 0).onClick(() => move(-1)))
				.addExtraButton((b) => b.setIcon("arrow-down").setTooltip("Later").setDisabled(i === tour.stops.length - 1).onClick(() => move(1)))
				.addExtraButton((b) =>
					b
						.setIcon("trash-2")
						.setTooltip("Take the stop out")
						.onClick(() => {
							tour.stops.splice(i, 1);
							this.editor.changed(true);
							this.editor.renderSelected();
						})
				);
			const words = el.createEl("textarea", { cls: "lm-tour-words", attr: { rows: "2", placeholder: "Words to show at this stop", "aria-label": `Words at stop ${i + 1}` } });
			words.value = stop.text;
			words.addEventListener("input", () => {
				stop.text = words.value.trim();
				this.editor.changed(false, false);
			});
		});
		if (!tour.stops.length) el.createDiv({ cls: "lm-editor-hint", text: "No stops yet. Add landmarks in the order to visit them." });

		const choices: Array<{ name: string; label: string }> = [];
		draft.landmarks.forEach((l) => {
			const name = stopName(l);
			if (name) choices.push({ name, label: landmarkName(l) });
		});
		state.notes.forEach((n) => {
			if (!n.removed) choices.push({ name: stopName(n.landmark, n.landmark.note), label: `${landmarkName(n.landmark)} (note)` });
		});
		new Setting(el)
			.setName("Add a stop")
			.setDesc(choices.length ? "Landmarks without a label or an id can't be stops: name them first." : "Add landmarks with labels first.")
			.addDropdown((d) => {
				d.addOption("", "Choose a landmark…");
				choices.forEach((c, n) => {
					d.addOption(String(n), c.label);
				});
				d.onChange((value) => {
					const choice = choices[Number(value)];
					if (value === "" || !choice) return;
					tour.stops.push(newStop(choice.name));
					this.editor.changed(true);
					this.editor.renderSelected();
				});
			});
	}
}
