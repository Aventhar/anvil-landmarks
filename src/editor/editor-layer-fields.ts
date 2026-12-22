/**
 * The scene editor's Selected pane for a layer (a picture, drawing, grid or fog) and for an
 * overlay (a picture or the scale bar fixed to the view).
 */

import { renameInBase } from "../scene/view-settings";
import { angleField } from "../angle-field";
import { Notice, Setting } from "obsidian";
import { Corner } from "../scene/types";
import { withRecentColor } from "../drawing/model";
import { drawingFields } from "./drawing-pane";
import { presetFrom } from "../grid-presets";
import { GridPresetModal } from "../grid-modals";
import { gridFields, GridTarget } from "../grid-fields";
import { zoomField } from "../zoom-field";
import { addPictureButton } from "../kit/ui/fields";
import { CORNERS, DEFAULT_OVERLAY_WIDTH, DEFAULT_SCALE_BAR_WIDTH } from "../overlays";
import { renameLayer, renameOverlay } from "./draft";
import { FOG_COLOR } from "../fog/fog";
import { lockedFields } from "../locked-fields";
import { addColorSwatch } from "../color-field";
import { EditorState } from "./editor";
import type { SceneEditor } from "./editor";

/** The Selected pane for a layer or an overlay. */
export class LayerFields {
	constructor(private editor: SceneEditor) {}

	/** An overlay's settings: its picture, its corner and place, its size, and whether it shows. */
	overlayFields(el: HTMLElement, index: number): void {
		const state = this.editor.state as EditorState;
		const { draft } = state;
		const overlay = draft.overlays[index];
		const bar = overlay.content.kind === "scale-bar";
		el.createDiv({ cls: "lm-editor-pane-title", text: bar ? "Scale bar" : "Overlay" });
		new Setting(el)
			.setName("Name")
			.setDesc("How the tree and the scene sidebar list it. Views name the overlay: renaming it renames it there too.")
			.addText((t) => {
				t.setValue(overlay.name);
				t.inputEl.addEventListener("change", () => {
					const name = t.getValue().trim();
					if (name === overlay.name) return;
					if (!name || draft.overlays.some((o, i) => i !== index && o.name === name)) {
						new Notice("An overlay needs a name no other overlay has.");
						t.setValue(overlay.name);
						return;
					}
					const old = overlay.name;
					renameOverlay(draft, index, name);
					renameInBase(draft, "overlay", old, name);
					this.editor.changed(true);
				});
			});
		this.editor.viewFields.viewTargetField(el);
		this.editor.viewFields.ownSettingsRow(el, "overlay", overlay.name);
		if (overlay.locked) el.createDiv({ cls: "lm-editor-hint", text: "Locked: it stays where it is. Unlock it below to move or change it." });
		const fixed = lockedFields(el, overlay.locked);
		const content = overlay.content;
		if (content.kind === "image") {
			const picture = new Setting(fixed)
				.setName("Picture")
				.setDesc("Any picture in the vault, raster or SVG: a compass rose, a legend, a logo.")
				.addText((t) => {
					t.setValue(content.file);
					t.inputEl.addEventListener("change", () => {
						const value = t.getValue().trim();
						if (!value || value === content.file) return;
						content.file = value;
						this.editor.changed(true, false);
					});
				});
			addPictureButton(picture, this.editor.app, (file) => {
				content.file = file.path;
				this.editor.changed(true, false);
				this.editor.renderSelected();
			});
		} else if (!draft.scale) {
			fixed.createDiv({ cls: "lm-editor-hint", text: "The scale bar shows once the scene has a scale: set one in the scene's settings." });
		}
		new Setting(fixed)
			.setName("Corner")
			.setDesc("The corner of the picture, as it shows in the view, that it keeps its place from. Or drag it on the picture.")
			.addDropdown((d) => {
				for (const corner of CORNERS) d.addOption(corner, corner[0].toUpperCase() + corner.slice(1));
				d.setValue(overlay.corner).onChange((value) => {
					overlay.corner = value as Corner;
					this.editor.changed(true);
				});
			});
		new Setting(fixed)
			.setName("In from the corner")
			.setDesc("Across, then up or down, in pixels on screen.")
			.addText((t) => {
				t.inputEl.type = "number";
				t.inputEl.setAttribute("aria-label", "Across");
				t.setValue(String(overlay.offset.x)).onChange((value) => {
					const n = Number(value);
					if (value.trim() === "" || !Number.isFinite(n) || n < 0) return;
					overlay.offset = { ...overlay.offset, x: Math.round(n) };
					this.editor.changed(false, false);
				});
			})
			.addText((t) => {
				t.inputEl.type = "number";
				t.inputEl.setAttribute("aria-label", "Up or down");
				t.setValue(String(overlay.offset.y)).onChange((value) => {
					const n = Number(value);
					if (value.trim() === "" || !Number.isFinite(n) || n < 0) return;
					overlay.offset = { ...overlay.offset, y: Math.round(n) };
					this.editor.changed(false, false);
				});
			});
		new Setting(fixed)
			.setName(bar ? "Longest" : "Width")
			.setDesc(
				bar
					? `How long the bar can grow, in pixels on screen: it shows the longest round length that fits. Empty for ${DEFAULT_SCALE_BAR_WIDTH}.`
					: `In pixels on screen, the same at any zoom; its height follows. Empty for ${DEFAULT_OVERLAY_WIDTH}.`
			)
			.addText((t) => {
				t.inputEl.type = "number";
				t.inputEl.min = "8";
				t.setPlaceholder(String(bar ? DEFAULT_SCALE_BAR_WIDTH : DEFAULT_OVERLAY_WIDTH))
					.setValue(overlay.width ? String(overlay.width) : "")
					.onChange((value) => {
						const n = Number(value);
						overlay.width = value.trim() && Number.isFinite(n) && n >= 8 ? Math.round(n) : null;
						this.editor.changed(false, false);
					});
			});
		if (!bar) {
			angleField(fixed, {
				desc: "Degrees clockwise, about its middle: a compass rose to match a map that isn't drawn north up. Or drag the round handle on its top edge.",
				value: overlay.turned ?? 0,
				set: (degrees) => {
					if (degrees) overlay.turned = degrees;
					else delete overlay.turned;
					this.editor.changed(false, false);
				},
			});
		}
		new Setting(el)
			.setName("Hidden")
			.setDesc("Kept in the scene, but not shown. The scene sidebar shows and hides it too.")
			.addToggle((t) =>
				t.setValue(overlay.hidden).onChange((on) => {
					overlay.hidden = on;
					this.editor.changed(true);
				})
			);
		new Setting(el)
			.setName("Locked")
			.setDesc("Keeps it where it is: it can't be dragged, changed or deleted by accident. It can still be shown and hidden.")
			.addToggle((t) =>
				t.setValue(overlay.locked).onChange((on) => {
					overlay.locked = on;
					this.editor.changed(true);
					this.editor.renderSelected();
				})
			);
	}

	layerFields(el: HTMLElement, index: number): void {
		const state = this.editor.state as EditorState;
		const { draft } = state;
		const layer = draft.layers[index];
		el.createDiv({ cls: "lm-editor-pane-title", text: "Layer" });

		new Setting(el)
			.setName("Name")
			.setDesc("Views and landmarks name the layer: renaming it renames it there too.")
			.addText((t) => {
				t.setValue(layer.name);
				t.inputEl.addEventListener("change", () => {
					if (t.getValue().trim() === layer.name) return;
					const old = layer.name;
					if (renameLayer(draft, index, t.getValue())) {
						renameInBase(draft, "layer", old, layer.name);
						this.editor.changed(true);
					} else {
						new Notice("A layer needs a name no other layer has.");
						t.setValue(layer.name);
					}
				});
			});

		this.editor.viewFields.viewTargetField(el);
		this.editor.viewFields.ownSettingsRow(el, "layer", layer.name);
		if (layer.locked) {
			el.createDiv({ cls: "lm-editor-hint", text: "Locked: it stays in place, and so do its landmarks. Unlock it below to change it." });
		}
		const fixed = lockedFields(el, layer.locked);
		if (layer.content.kind === "image" || layer.content.kind === "drawing") {
			const content = layer.content;
			const file = new Setting(fixed)
				.setName(content.kind === "drawing" ? "Drawing" : "Picture")
				.setDesc("A file in the vault, by name or path.")
				.addText((t) => {
					t.setValue(content.file);
					t.inputEl.addEventListener("change", () => {
						const value = t.getValue().trim();
						if (!value || value === content.file) return;
						content.file = value;
						this.editor.changed();
					});
				});
			if (content.kind === "image") {
				addPictureButton(file, this.editor.app, (picked) => {
					content.file = picked.path;
					this.editor.changed();
					this.editor.renderSelected();
				});
				new Setting(fixed)
					.setName("On top")
					.setDesc("Drawn over areas and paths, under the pins: for a border, a mount or a printed map's edge, a picture with see-through parts.")
					.addToggle((t) =>
						t.setValue(content.onTop === true).onChange((on) => {
							content.onTop = on || undefined;
							this.editor.changed(false, false);
						})
					);
				new Setting(fixed)
					.setName("Stretch over the picture")
					.setDesc("Covers the whole picture, whatever the file's own size.")
					.addToggle((t) =>
						t.setValue(content.stretched === true).onChange((on) => {
							content.stretched = on || undefined;
							if (on) {
								layer.at = { x: 0, y: 0 };
								layer.size = null;
							}
							this.editor.changed(false, false);
						})
					);
			}
		}
		if (layer.content.kind === "drawing") {
			drawingFields(el, {
				app: this.editor.app,
				layer,
				drawing: this.editor.drawing.drawingOf(layer),
				picked: this.editor.drawing.pickedShape,
				style: this.editor.drawing.drawStyle,
				text: this.editor.drawing.drawText,
				changed: (step, redraw) => {
					if (step) this.editor.changed(false, false);
					this.editor.viewer?.refreshLayers();
					if (redraw) this.editor.renderSelected();
				},
				deletePicked: () => this.editor.drawing.deletePickedShape(),
				draw: () => this.editor.drawing.setSketchTool("freehand"),
				recent: this.editor.host.data.recentColors,
				usedColor: (color) => {
					this.editor.host.data.recentColors = withRecentColor(this.editor.host.data.recentColors, color);
					void this.editor.host.save();
				},
			});
		}

		const content = layer.content;
		if (content.kind === "fog") {
			fixed.createDiv({
				cls: "lm-editor-hint",
				text: "Fog covers the layers under it and the landmarks in it, until they're cleared: from the scene itself, with the toolbar's fog button. A view that hides this layer sees everything, for the one running the game. Here it shows faintly, so you can work under it.",
			});
			const color = new Setting(fixed).setName("Color").setDesc("Near black, unless you choose.");
			addColorSwatch(color, {
				app: this.editor.app,
				title: "Fog color",
				value: content.color,
				unset: FOG_COLOR,
				pick: (value) => {
					content.color = value;
					this.editor.changed(false, false);
				},
			});
			new Setting(fixed)
				.setName("Soft edges")
				.setDesc("How far the fog fades at its edges, in picture pixels. 0 for sharp edges.")
				.addSlider((sl) =>
					sl
						.setLimits(0, 120, 4)
						.setValue(content.soft)
						.onChange((value) => {
							content.soft = value;
							this.editor.changed(false, false);
						})
				);
			new Setting(fixed)
				.setName("Cleared areas")
				.setDesc("Area landmarks cleared, by name, one to a line.")
				.addTextArea((t) => {
					t.setValue(content.cleared.join("\n"));
					t.inputEl.rows = Math.max(2, Math.min(8, content.cleared.length + 1));
					t.inputEl.addEventListener("change", () => {
						content.cleared = t
							.getValue()
							.split("\n")
							.map((line) => line.trim())
							.filter(Boolean);
						this.editor.changed(false, false);
					});
				});
			if (content.file) fixed.createDiv({ cls: "lm-editor-hint", text: `Brushed ground is kept in ${content.file}.` });
		}
		if (content.kind === "grid") {
			const target: GridTarget = {
				grid: content.grid,
				style: content.style,
				get opacity() {
					return layer.opacity;
				},
				set opacity(value: number) {
					layer.opacity = value;
				},
			};
			gridFields(fixed, target, {
				app: this.editor.app,
				offset: true,
				changed: (redraw) => {
					this.editor.changed(false, true);
					if (redraw) this.editor.renderSelected();
				},
			});
			fixed.createDiv({
				cls: "lm-editor-hint",
				text: content.grid.unit
					? "To match a grid printed on the picture, drag the first handle onto one of its corners, and the second to the next one along: this grid's size stays, and the scene's scale is set from it."
					: "To match a grid printed on the picture, drag the first handle onto one of its corners, and the second to the next one along: the size follows.",
			});
			new Setting(el)
				.setName("Save as a preset")
				.setDesc("Keep this grid's cells and style, to add to other scenes.")
				.addButton((b) =>
					b.setButtonText("Save…").onClick(() => {
						const start = presetFrom(layer, layer.name === "Grid" ? "" : layer.name);
						const { data } = this.editor.host;
						new GridPresetModal(
							this.editor.app,
							null,
							data.gridPresets,
							(preset) => {
								data.gridPresets.push(preset);
								void this.editor.host.save().then(() => new Notice(`Saved the grid preset ${preset.name}.`));
							},
							start
						).open();
					})
				);
		} else {
			new Setting(fixed)
				.setName("Opacity")
				.addSlider((s) =>
					s
						.setLimits(0, 1, 0.05)
						.setValue(layer.opacity)
						.onChange((value) => {
							layer.opacity = value;
							this.editor.changed(false, false);
						})
				);
		}
		zoomField(el, "layer", layer.zoom, (range) => {
			layer.zoom = range;
			this.editor.changed(true, false);
		});
		new Setting(el)
			.setName("Hidden")
			.setDesc("Hidden until shown, or until a view shows it.")
			.addToggle((t) =>
				t.setValue(layer.hidden).onChange((value) => {
					layer.hidden = value;
					this.editor.changed(true);
				})
			);
		new Setting(el)
			.setName("Locked")
			.setDesc("Keeps it in place: its picture or grid, and its landmarks, can't be moved, changed or deleted by accident. It can still be shown and hidden.")
			.addToggle((t) =>
				t.setValue(layer.locked).onChange((value) => {
					layer.locked = value;
					this.editor.changed(true);
					this.editor.renderSelected();
				})
			);
	}
}
