/**
 * Grid preset dialogs: making or changing one of your own, naming one saved from a
 * scene's grid, and the menu of presets a grid is added from.
 */

import { sameValue } from "./kit/same";
import { guardUnsaved } from "./kit/ui/unsaved";
import { App, Menu, Modal, Setting, ButtonComponent } from "obsidian";
import { GridPreset, allPresets, presetLayer, presetNameTaken } from "./grid-presets";
import { gridFields, GridTarget } from "./grid-fields";
import { gridText } from "./scene/write";

/** Adding or changing one of your own grid presets: its name, cells and style. */
export class GridPresetModal extends Modal {
	constructor(
		app: App,
		private preset: GridPreset | null,
		private own: GridPreset[],
		private done: (preset: GridPreset) => void,
		/** What a new one starts as: a scene's grid saved as a preset. */
		private start: GridPreset | null = null
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(this.preset ? `Edit ${this.preset.name}` : "New grid preset");
		const from = this.preset ?? this.start ?? { name: "", grid: "square 5 ft", color: "", weight: 1, opacity: 0.4, major: null, labels: false, rule: "straight" as const };
		let name = from.name;
		const layer = presetLayer(from, "preset");
		if (layer.content.kind !== "grid") return;
		const target: GridTarget = { grid: layer.content.grid, style: layer.content.style, opacity: layer.opacity };

		const problemEl = this.contentEl.createDiv({ cls: "lm-unit-problem" });
		let save: ((enabled: boolean) => void) | null = null;
		const check = (): void => {
			const text = !name ? "Give it a name." : presetNameTaken(name, this.own, this.preset ?? undefined) ? `There's already a preset called ${name}.` : "";
			problemEl.setText(text);
			save?.(text === "");
		};

		new Setting(this.contentEl)
			.setName("Name")
			.setDesc("As the list of grids shows it: Wilderness hexes, Dungeon squares.")
			.addText((t) =>
				t
					.setValue(name)
					.setPlaceholder("Wilderness hexes")
					.onChange((v) => {
						name = v.trim();
						check();
					})
			);
		const fieldsEl = this.contentEl.createDiv();
		const drawFields = (): void => {
			fieldsEl.empty();
			gridFields(fieldsEl, target, { app: this.app, offset: false, changed: (redraw) => redraw && drawFields() });
		};
		drawFields();
		this.contentEl.append(problemEl);

		// Closed by its X, Escape or a click outside with changes: asks first.
		const state = (): unknown => ({ name, target });
		const started = JSON.parse(JSON.stringify(state())) as unknown;
		let saveButton: ButtonComponent | null = null;
		const guard = guardUnsaved(this, {
			changed: () => !sameValue(JSON.parse(JSON.stringify(state())), started),
			save: () => saveButton?.buttonEl.click(),
			message: this.preset ? `${this.preset.name} has changes that aren't saved.` : "This new grid preset isn't saved.",
		});
		new Setting(this.contentEl)
			.addButton((b) =>
				b.setButtonText("Cancel").onClick(() => {
					guard.leave();
					this.close();
				})
			)
			.addButton((b) => {
				saveButton = b;
				b.setButtonText(this.preset ? "Save" : "Add")
					.setCta()
					.onClick(() => {
						const { grid, style, opacity } = target;
						this.done({
							name,
							grid: gridText({ ...grid, offset: { x: 0, y: 0 }, angle: 0 }),
							color: style.color,
							weight: style.weight,
							opacity,
							major: style.major,
							labels: style.labels,
							rule: style.rule,
						});
						guard.leave();
						this.close();
					});
				save = (enabled) => {
					b.setDisabled(!enabled);
				};
			});
		check();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** A menu of every grid preset, built-in then your own, at a button. */
export function presetMenu(own: GridPreset[], at: HTMLElement, pick: (preset: GridPreset) => void): void {
	const menu = new Menu();
	let wasBuiltIn = true;
	for (const { preset, builtIn } of allPresets(own)) {
		if (wasBuiltIn && !builtIn) menu.addSeparator();
		wasBuiltIn = builtIn;
		menu.addItem((item) =>
			item
				.setTitle(preset.name)
				.setIcon(preset.grid.startsWith("hex") ? "hexagon" : preset.grid.startsWith("dots") ? "grip" : preset.grid.startsWith("triangle") ? "triangle" : "grid")
				.onClick(() => pick(preset))
		);
	}
	const box = at.getBoundingClientRect();
	menu.showAtPosition({ x: box.left, y: box.bottom }, at.doc);
}
