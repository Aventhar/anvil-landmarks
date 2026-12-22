/**
 * The scene editor's tree pane: the scene's settings, its views and tours, its layers and
 * overlays top first, and its landmarks, as the scene sidebar lists them. Selecting a row shows
 * its settings in the Selected pane.
 */

import { Menu, setIcon } from "obsidian";
import { gridText } from "../scene/write";
import { presetMenu } from "../grid-modals";
import { deleteLayer, deleteOverlay, landmarkGroups, landmarkName, layerIcon, layerLocked, moveLayer, Selection, shapeIcon, validSelection } from "./draft";
import { fogText } from "../fog/fog";
import { freeTourName } from "../tour/tour";
import { deleteView, freeViewName, saveView, shownView } from "../scene/views";
import { plural } from "../kit/text";
import type { SceneEditor } from "./editor";

/** The tree pane: the scene, its views, tours, layers, overlays and landmarks. */
export class EditorTree {
	constructor(private editor: SceneEditor) {}

	renderTree(): void {
		const el = this.editor.treeEl;
		el.empty();
		const state = this.editor.state;
		if (!state) return;
		const { draft, selection } = state;
		const rows: HTMLElement[] = [];

		const row = (parent: HTMLElement, opts: { icon: string; name: string; label?: string; selection: Selection; muted?: boolean }): HTMLElement => {
			const selected = JSON.stringify(opts.selection) === JSON.stringify(selection);
			const r = parent.createDiv({ cls: "lm-tree-row" });
			r.toggleClass("is-selected", selected);
			r.toggleClass("is-muted", opts.muted === true);
			setIcon(r.createSpan({ cls: "lm-tree-icon" }), opts.icon);
			r.createSpan({ cls: "lm-tree-name", text: opts.name });
			if (opts.label) r.createSpan({ cls: "lm-tree-label", text: opts.label });
			r.tabIndex = selected ? 0 : -1;
			r.setAttr("role", "treeitem");
			r.setAttr("aria-selected", selected ? "true" : "false");
			r.addEventListener("click", (evt) => {
				if ((evt.target as HTMLElement).closest(".lm-tree-actions")) return;
				this.editor.select(opts.selection);
			});
			r.addEventListener("keydown", (evt) => {
				if (evt.target !== r) return;
				if (evt.key === "Enter" || evt.key === " ") {
					evt.preventDefault();
					this.editor.select(opts.selection);
					this.focusSelectedRow();
				} else if (evt.key === "ArrowDown" || evt.key === "ArrowUp") {
					evt.preventDefault();
					const next = rows[rows.indexOf(r) + (evt.key === "ArrowDown" ? 1 : -1)];
					if (next) {
						r.tabIndex = -1;
						next.tabIndex = 0;
						next.focus();
					}
				}
			});
			rows.push(r);
			return r;
		};

		el.createDiv({ cls: "lm-editor-pane-title", text: "Scene" });
		// The scene's own settings, its picture beside them.
		row(el, { icon: "settings-2", name: "Scene settings", label: draft.picture, selection: { kind: "scene" } });

		const layersHead = el.createDiv({ cls: "lm-tree-heading lm-tree-heading-actions", text: "Layers" });
		const addGrid = layersHead.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": "Add a grid" } });
		setIcon(addGrid, "grid");
		addGrid.addEventListener("click", () => presetMenu(this.editor.host.data.gridPresets, addGrid, (preset) => this.editor.addGrid(preset)));
		const addPicture = layersHead.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": "Add a picture layer, a drawing or fog" } });
		setIcon(addPicture, "image-plus");
		addPicture.addEventListener("click", () => {
			const menu = new Menu();
			menu.addItem((i) => i.setTitle("A picture layer…").setIcon("image").onClick(() => this.editor.addPictureLayer()));
			menu.addItem((i) => i.setTitle("A drawing").setIcon("pen-tool").onClick(() => this.editor.drawing.addDrawingLayer()));
			menu.addItem((i) => i.setTitle("Fog, to clear as you explore").setIcon("cloud-fog").onClick(() => this.editor.drawing.addFogLayer()));
			const box = addPicture.getBoundingClientRect();
			menu.showAtPosition({ x: box.left, y: box.bottom }, addPicture.doc);
		});
		// Top layer first, as it's drawn over the rest: the scene sidebar's order.
		{
			[...draft.layers].reverse().forEach((layer) => {
				const index = draft.layers.indexOf(layer);
				const r = row(el, {
					icon: layerIcon(layer),
					name: layer.name,
					label:
						layer.content.kind === "group"
							? "Landmarks only"
							: layer.content.kind === "grid"
								? gridText(layer.content.grid)
								: layer.content.kind === "fog"
									? fogText(layer.content)
									: layer.content.file,
					selection: { kind: "layer", index },
					muted: layer.hidden,
				});
				const actions = r.createDiv({ cls: "lm-tree-actions" });
				this.toggleButton(actions, layer.hidden ? "eye-off" : "eye", layer.hidden ? "Show the layer" : "Hide the layer", !layer.hidden, () => {
					layer.hidden = !layer.hidden;
					this.editor.changed(true);
					this.editor.renderSelected();
				});
				this.toggleButton(actions, layer.locked ? "lock" : "unlock", layer.locked ? "Unlock the layer" : "Lock the layer", layer.locked, () => {
					layer.locked = !layer.locked;
					this.editor.changed(true);
					this.editor.renderSelected();
				});
				this.actionButton(actions, "chevron-up", "Move up, over the layer above", index === draft.layers.length - 1, () => {
					if (moveLayer(draft, index, 1)) this.selectAfterMove(index + 1);
				});
				this.actionButton(actions, "chevron-down", "Move down, under the layer below", index === 0, () => {
					if (moveLayer(draft, index, -1)) this.selectAfterMove(index - 1);
				});
				this.actionButton(actions, "trash-2", layer.locked ? "Locked: unlock it to delete it" : "Delete the layer. Its landmarks stay, on the picture.", layer.locked, () => {
					deleteLayer(draft, index);
					state.selection = validSelection(draft, { kind: "scene" });
					this.editor.changed(true, false);
					this.editor.renderAll();
				});
			});
		}

		const overlaysHead = el.createDiv({ cls: "lm-tree-heading lm-tree-heading-actions", text: "Overlays" });
		const addOverlay = overlaysHead.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": "Add an overlay" } });
		setIcon(addOverlay, "plus");
		addOverlay.addEventListener("click", () => {
			const menu = new Menu();
			menu.addItem((i) => i.setTitle("A picture…").setIcon("image").onClick(() => this.editor.addOverlay("image")));
			menu.addItem((i) =>
				i
					.setTitle("The scale bar")
					.setIcon("ruler")
					.setDisabled(draft.overlays.some((o) => o.content.kind === "scale-bar"))
					.onClick(() => this.editor.addOverlay("scale-bar"))
			);
			const box = addOverlay.getBoundingClientRect();
			menu.showAtPosition({ x: box.left, y: box.bottom }, addOverlay.doc);
		});
		draft.overlays.forEach((overlay, index) => {
			const r = row(el, {
				icon: overlay.content.kind === "scale-bar" ? "ruler" : "image",
				name: overlay.name,
				label: overlay.corner,
				selection: { kind: "overlay", index },
				muted: overlay.hidden,
			});
			const actions = r.createDiv({ cls: "lm-tree-actions" });
			this.toggleButton(actions, overlay.hidden ? "eye-off" : "eye", overlay.hidden ? "Show it" : "Hide it", !overlay.hidden, () => {
				overlay.hidden = !overlay.hidden;
				this.editor.changed(true);
				this.editor.renderSelected();
			});
			this.toggleButton(actions, overlay.locked ? "lock" : "unlock", overlay.locked ? "Unlock it" : "Lock it in place", overlay.locked, () => {
				overlay.locked = !overlay.locked;
				this.editor.changed(true);
				this.editor.renderSelected();
			});
			this.actionButton(actions, "trash-2", overlay.locked ? "Locked: unlock it to delete it" : "Delete the overlay", overlay.locked, () => {
				deleteOverlay(draft, index);
				state.selection = validSelection(draft, { kind: "scene" });
				this.editor.changed(true, false);
				this.editor.renderAll();
			});
		});
		if (!draft.overlays.length) el.createDiv({ cls: "lm-editor-hint", text: "Pictures and the scale bar, fixed to the view." });

		const viewsHead = el.createDiv({ cls: "lm-tree-heading lm-tree-heading-actions", text: "Views" });
		const addView = viewsHead.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": "Save what's shown as a view" } });
		setIcon(addView, "plus");
		addView.addEventListener("click", () => {
			const name = freeViewName(draft);
			saveView(draft, name);
			state.selection = { kind: "view", name };
			this.editor.changed(true, false);
			this.editor.renderAll();
		});
		const shown = shownView(draft);
		for (const name of Object.keys(draft.views)) {
			const layers = draft.views[name].length;
			const r = row(el, {
				icon: "scan-eye",
				name,
				label: name === shown ? "Shown" : plural(layers, "layer"),
				selection: { kind: "view", name },
			});
			const actions = r.createDiv({ cls: "lm-tree-actions" });
			this.actionButton(actions, "eye", "Show it", name === shown, () => this.editor.viewFields.showViewNow(name));
			this.actionButton(actions, "trash-2", "Delete the view. Its layers and overlays stay.", false, () => {
				deleteView(draft, name);
				state.selection = validSelection(draft, state.selection, state.notes);
				this.editor.changed(true, false);
				this.editor.renderAll();
			});
		}
		if (!Object.keys(draft.views).length) {
			el.createDiv({ cls: "lm-editor-hint", text: "Named sets of layers and overlays to show, switched from the scene sidebar. Show what you want, then save it." });
		}

		const toursHead = el.createDiv({ cls: "lm-tree-heading lm-tree-heading-actions", text: "Tours" });
		const addTour = toursHead.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": "Add a tour" } });
		setIcon(addTour, "plus");
		addTour.addEventListener("click", () => {
			draft.tours.push({ name: freeTourName(draft), zoom: null, stops: [] });
			state.selection = { kind: "tour", index: draft.tours.length - 1 };
			this.editor.changed(true, false);
			this.editor.renderAll();
		});
		draft.tours.forEach((tour, index) => {
			const stops = tour.stops.length;
			const r = row(el, { icon: "route", name: tour.name, label: plural(stops, "stop"), selection: { kind: "tour", index } });
			const actions = r.createDiv({ cls: "lm-tree-actions" });
			this.actionButton(actions, "trash-2", "Delete the tour. Its landmarks stay.", false, () => {
				draft.tours.splice(index, 1);
				state.selection = validSelection(draft, { kind: "scene" });
				this.editor.changed(true, false);
				this.editor.renderAll();
			});
		});
		if (!draft.tours.length) el.createDiv({ cls: "lm-editor-hint", text: "Landmarks visited in order, with Back and Next." });

		// Top layer's landmarks first, as layers are listed; those on the picture last.
		const groups = landmarkGroups(draft, state.notes).reverse();
		if (groups.length) {
			el.createDiv({ cls: "lm-tree-heading", text: "Landmarks" });
			for (const group of groups) {
				const box = el.createDiv({ cls: "lm-tree-group" });
				box.createDiv({ cls: "lm-tree-group-title", text: group.layer ? `On ${group.layer}` : "On the picture" });
				for (const index of group.indexes) {
					const landmark = draft.landmarks[index];
					const r = row(box, { icon: shapeIcon(landmark), name: landmarkName(landmark), selection: { kind: "landmark", index } });
					const actions = r.createDiv({ cls: "lm-tree-actions" });
					const locked = layerLocked(draft, landmark.layer);
					this.actionButton(actions, "trash-2", locked ? "On a locked layer" : "Delete the landmark", locked, () => this.editor.deleteLandmark({ kind: "block", index }));
				}
				for (const index of group.notes) {
					const note = state.notes[index];
					const r = row(box, {
						icon: "file-text",
						name: landmarkName(note.landmark),
						label: note.created ? "New note" : "Note",
						selection: { kind: "note", index },
					});
					const actions = r.createDiv({ cls: "lm-tree-actions" });
					const locked = layerLocked(draft, note.landmark.layer);
					this.actionButton(actions, "x", locked ? "On a locked layer" : "Take it off the scene. The note stays.", locked, () => this.editor.deleteLandmark({ kind: "note", index }));
				}
			}
		} else {
			el.createDiv({ cls: "lm-editor-hint", text: "No landmarks yet." });
		}

		const problems = this.editor.noteProblems();
		if (problems.length) {
			const box = el.createEl("details", { cls: "lm-editor-problems" });
			box.createEl("summary", {
				text: `${problems.length === 1 ? "1 note names" : `${problems.length} notes name`} this scene but can't be placed on it.`,
			});
			const list = box.createEl("ul");
			for (const problem of problems) {
				const item = list.createEl("li");
				const link = item.createEl("a", { text: problem.note.replace(/\.md$/, ""), href: "#" });
				link.addEventListener("click", (evt) => {
					evt.preventDefault();
					const file = this.editor.app.vault.getFileByPath(problem.note);
					if (file) this.editor.host.openNote(file);
				});
				item.appendText(` ${problem.message}`);
			}
		}
	}

	private selectAfterMove(index: number): void {
		if (!this.editor.state) return;
		this.editor.state.selection = { kind: "layer", index };
		this.editor.changed(true, false);
		this.renderTree();
		this.editor.renderSelected();
	}

	private focusSelectedRow(): void {
		this.editor.treeEl.querySelector<HTMLElement>(".lm-tree-row.is-selected")?.focus();
	}

	private actionButton(parent: HTMLElement, icon: string, label: string, disabled: boolean, action: () => void): void {
		const b = parent.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": label } });
		setIcon(b, icon);
		b.disabled = disabled;
		b.addEventListener("click", (evt) => {
			evt.stopPropagation();
			action();
			this.editor.reclaimFocus();
		});
	}

	/** A switch in a row, shown pressed when on. */
	private toggleButton(parent: HTMLElement, icon: string, label: string, on: boolean, action: () => void): void {
		const b = parent.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": label, "aria-pressed": on ? "true" : "false" } });
		setIcon(b, icon);
		b.addEventListener("click", (evt) => {
			evt.stopPropagation();
			action();
			this.editor.reclaimFocus();
		});
	}
}
