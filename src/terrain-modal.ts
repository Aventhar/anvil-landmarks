/**
 * Adding or changing a terrain in settings: its name, its cost, its color, and what it
 * costs each travel mode that differs. See DESIGN.md, "Terrain costs".
 */

import { sameValue } from "./kit/same";
import { guardUnsaved } from "./kit/ui/unsaved";
import { App, Modal, Setting, ButtonComponent } from "obsidian";
import { Cost, TerrainDef, costText, readCost } from "./measure/terrain";
import { TravelModeDef } from "./measure/travel";
import { addColorSwatch } from "./color-field";

export class TerrainModal extends Modal {
	constructor(
		app: App,
		private terrain: TerrainDef | null,
		private others: TerrainDef[],
		private modes: TravelModeDef[],
		private done: (terrain: TerrainDef) => void
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(this.terrain ? `Edit ${this.terrain.name}` : "New terrain");
		const draft: TerrainDef = this.terrain
			? { ...this.terrain, modes: { ...this.terrain.modes } }
			: { name: "", cost: 1, color: "", modes: {} };
		let costWritten = this.terrain ? costText(this.terrain.cost) : "";
		const modeWritten = new Map(this.modes.map((m) => [m.name, ownCost(draft, m.name)]));
		const problemEl = this.contentEl.createDiv({ cls: "lm-unit-problem" });
		const problem = (): string => {
			if (!draft.name) return "Give it a name.";
			if (this.others.some((t) => t.name.toLowerCase() === draft.name.toLowerCase())) return `There's already a terrain called ${draft.name}.`;
			if (!costWritten) return "Give its cost, such as ×2, or impassable.";
			const read = readCost(costWritten);
			if ("problem" in read) return `The cost ${read.problem}`;
			for (const [mode, written] of modeWritten) {
				if (!written) continue;
				const own = readCost(written);
				if ("problem" in own) return `${mode}'s cost ${own.problem}`;
			}
			return "";
		};
		let save: ((enabled: boolean) => void) | null = null;
		const check = (): void => {
			const text = problem();
			problemEl.setText(text);
			save?.(text === "");
		};
		new Setting(this.contentEl)
			.setName("Name")
			.setDesc("As areas and roads name it: Forest, Swamp, Road.")
			.addText((t) =>
				t
					.setValue(draft.name)
					.setPlaceholder("Forest")
					.onChange((v) => {
						draft.name = v.trim();
						check();
					})
			);
		new Setting(this.contentEl)
			.setName("Cost")
			.setDesc("How many times longer it takes than open ground: ×2 for forest, ×0.5 for a road. Or impassable, for what can't be crossed.")
			.addText((t) =>
				t
					.setValue(costWritten)
					.setPlaceholder("×2")
					.onChange((v) => {
						costWritten = v.trim();
						check();
					})
			);
		new Setting(this.contentEl)
			.setName("Color")
			.setDesc("Its areas and roads take it, unless they have a color of their own.")
			.then((setting) =>
				addColorSwatch(setting, {
					app: this.app,
					title: "Terrain color",
					value: draft.color,
					unset: "var(--interactive-accent)",
					pick: (value) => (draft.color = value),
				})
			);
		if (this.modes.length) {
			new Setting(this.contentEl).setHeading().setName("For each travel mode").setDesc("Empty for the cost above. A horse may find forest harder; a riverboat crosses water.");
			for (const mode of this.modes) {
				new Setting(this.contentEl).setName(`${mode.icon ? `${mode.icon} ` : ""}${mode.name}`).addText((t) =>
					t
						.setValue(modeWritten.get(mode.name) ?? "")
						.setPlaceholder("Same")
						.onChange((v) => {
							modeWritten.set(mode.name, v.trim());
							check();
						})
				);
			}
		}
		// Closed by its X, Escape or a click outside with changes: asks first.
		const state = (): unknown => ({ draft, costWritten, modeWritten: [...modeWritten] });
		const started = JSON.parse(JSON.stringify(state())) as unknown;
		let saveButton: ButtonComponent | null = null;
		const guard = guardUnsaved(this, {
			changed: () => !sameValue(JSON.parse(JSON.stringify(state())), started),
			save: () => saveButton?.buttonEl.click(),
			message: this.terrain ? `${this.terrain.name} has changes that aren't saved.` : "This new terrain isn't saved.",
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
				b.setButtonText(this.terrain ? "Save" : "Add")
					.setCta()
					.onClick(() => {
						if (problem()) return check();
						const read = readCost(costWritten);
						if ("cost" in read) draft.cost = read.cost;
						// Modes not in settings keep their costs; the ones shown take what's written.
						const modes: Record<string, Cost> = {};
						for (const [name, cost] of Object.entries(draft.modes)) {
							if (!this.modes.some((m) => m.name.toLowerCase() === name.toLowerCase())) modes[name] = cost;
						}
						for (const [name, written] of modeWritten) {
							const own = written ? readCost(written) : null;
							if (own && "cost" in own) modes[name] = own.cost;
						}
						this.done({ ...draft, modes });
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

/** A mode's own cost for a terrain, as written, or "" when it has none. */
function ownCost(terrain: TerrainDef, mode: string): string {
	const own = Object.entries(terrain.modes).find(([name]) => name.toLowerCase() === mode.toLowerCase());
	return own ? costText(own[1]) : "";
}
