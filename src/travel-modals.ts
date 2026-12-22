/**
 * Settings dialogs for travel: a travel mode, exporting units and modes to a file,
 * and importing one. See DESIGN.md, "Travel time" and "Units and travel modes live in
 * settings".
 */

import { sameValue } from "./kit/same";
import { guardUnsaved } from "./kit/ui/unsaved";
import { App, FuzzySuggestModal, Modal, Notice, Setting, TFile, TextComponent, normalizePath, ButtonComponent } from "obsidian";
import { TravelModeDef, readSpeed, timeUnitsFor } from "./measure/travel";
import { UnitDef, Units } from "./measure/units";
import { describePreset, readGridPreset } from "./grid-presets";
import { Choice, Definition, Definitions, Incoming, SECTIONS, Section, applyImport, exportText, planImport, readExchange } from "./measure/exchange";
import { readIcon } from "./scene/values";
import { iconText } from "./scene/write";
import type { LandmarkIcon } from "./scene/types";
import { readTerrain, readTravelMode, readUnitDef } from "./settings";
import { costText, readCost } from "./measure/terrain";
import { freePath } from "./anvil-folder";

/** Adding or changing a travel mode: its name, icon, speed and hours of travel a day. */
export class TravelModeModal extends Modal {
	constructor(
		app: App,
		private mode: TravelModeDef | null,
		private others: TravelModeDef[],
		private units: Units,
		private timeUnits: UnitDef[],
		private done: (mode: TravelModeDef) => void,
		/** Opens the glyph picker on an icon. */
		private pickIcon: (current: LandmarkIcon | null, done: (icon: LandmarkIcon) => void) => void
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(this.mode ? `Edit ${this.mode.name}` : "New travel mode");
		const draft: TravelModeDef = this.mode ? { ...this.mode } : { name: "", icon: "", speed: "", hoursPerDay: null };
		const problemEl = this.contentEl.createDiv({ cls: "lm-unit-problem" });
		const problem = (): string => {
			if (!draft.name) return "Give it a name.";
			if (draft.name.includes(":")) return "A name can't have a colon in it: scenes write a speed of their own after one.";
			if (this.others.some((m) => m.name.toLowerCase() === draft.name.toLowerCase())) return `There's already a mode called ${draft.name}.`;
			if (!draft.speed) return "Give its speed, such as 3 mph or 30 mi per day.";
			const read = readSpeed(draft.speed, this.units, timeUnitsFor(this.timeUnits, draft.hoursPerDay));
			if ("problem" in read) return `The speed ${read.problem}`;
			if (draft.icon) {
				const icon = readIcon(draft.icon);
				if ("problem" in icon) return `The icon ${icon.problem}`;
			}
			if (groundWritten) {
				const ground = readCost(groundWritten);
				if ("problem" in ground) return `Its cost on open ground ${ground.problem}`;
			}
			return "";
		};
		let groundWritten = draft.ground !== undefined ? costText(draft.ground) : "";
		let save: ((enabled: boolean) => void) | null = null;
		let iconInput: TextComponent | null = null;
		const check = (): void => {
			const text = problem();
			problemEl.setText(text);
			save?.(text === "");
		};
		new Setting(this.contentEl)
			.setName("Name")
			.setDesc("As scenes list it: On foot, Horse, Riverboat.")
			.addText((t) =>
				t
					.setValue(draft.name)
					.setPlaceholder("On foot")
					.onChange((v) => {
						draft.name = v.trim();
						check();
					})
			);
		new Setting(this.contentEl)
			.setName("Icon")
			.setDesc("Shown beside its time: an emoji, or lucide:footprints. Empty for none.")
			.addText((t) => {
				t.setValue(draft.icon).onChange((v) => {
					draft.icon = v.trim();
					check();
				});
				iconInput = t;
			})
			.addExtraButton((b) =>
				b
					.setIcon("smile-plus")
					.setTooltip("Choose an icon")
					.onClick(() => {
						const read = draft.icon ? readIcon(draft.icon) : null;
						this.pickIcon(read && "value" in read ? read.value : null, (picked) => {
							draft.icon = iconText(picked);
							iconInput?.setValue(draft.icon);
							check();
						});
					})
			);
		new Setting(this.contentEl)
			.setName("Speed")
			.setDesc("In any units: 3 mph, 30 mi per day, 5 knots, 2 hexes per watch.")
			.addText((t) =>
				t
					.setValue(draft.speed)
					.setPlaceholder("3 mph")
					.onChange((v) => {
						draft.speed = v.trim();
						check();
					})
			);
		new Setting(this.contentEl)
			.setName("Hours of travel a day")
			.setDesc("So 3 mph at 8 hours a day counts days of travel, not days of walking without a stop. Empty for round the clock.")
			.addText((t) => {
				t.inputEl.type = "number";
				t.inputEl.min = "1";
				t.inputEl.max = "24";
				t.setValue(draft.hoursPerDay ? String(draft.hoursPerDay) : "").onChange((v) => {
					const n = Number(v);
					draft.hoursPerDay = v.trim() && n > 0 && n <= 24 ? n : null;
					check();
				});
			});
		new Setting(this.contentEl)
			.setName("On open ground")
			.setDesc("Its cost where no terrain is marked. Empty for ×1. Impassable for a boat that keeps to water, or ×2 for a cart off the roads.")
			.addText((t) =>
				t
					.setValue(groundWritten)
					.setPlaceholder("×1")
					.onChange((v) => {
						groundWritten = v.trim();
						check();
					})
			);
		// Closed by its X, Escape or a click outside with changes: asks first.
		const state = (): unknown => ({ draft, groundWritten });
		const started = JSON.parse(JSON.stringify(state())) as unknown;
		let saveButton: ButtonComponent | null = null;
		const guard = guardUnsaved(this, {
			changed: () => !sameValue(JSON.parse(JSON.stringify(state())), started),
			save: () => saveButton?.buttonEl.click(),
			message: this.mode ? `${this.mode.name} has changes that aren't saved.` : "This new travel mode isn't saved.",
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
				b.setButtonText(this.mode ? "Save" : "Add")
					.setCta()
					.onClick(() => {
						if (problem()) return check();
						const ground = groundWritten ? readCost(groundWritten) : null;
						delete draft.ground;
						if (ground && "cost" in ground && ground.cost !== 1) draft.ground = ground.cost;
						this.done({ ...draft });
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

/** Exporting units and modes: a name, and which of them, to a file in the Anvil folder's Exports. */
export class ExportModal extends Modal {
	constructor(
		app: App,
		private definitions: Definitions,
		private folder: string
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText("Export units, travel modes, terrains and grids");
		this.contentEl.createEl("p", {
			text: `Writes a file to ${this.folder} that anyone can import into Anvil-Landmarks, such as "Pathfinder travel" or "My homebrew world".`,
		});
		let name = "";
		const chosen = new Set<Section>(SECTIONS.filter((s) => this.definitions[s.key].length).map((s) => s.key));
		new Setting(this.contentEl)
			.setName("Name")
			.addText((t) => t.setPlaceholder("My homebrew world").onChange((v) => (name = v.trim())));
		for (const { key, many } of SECTIONS) {
			const count = this.definitions[key].length;
			new Setting(this.contentEl)
				.setName(`Your ${many}`)
				.setDesc(count ? this.definitions[key].map((d) => d.name).join(", ") : "None yet.")
				.addToggle((t) =>
					t
						.setValue(chosen.has(key))
						.setDisabled(count === 0)
						.onChange((on) => (on ? chosen.add(key) : chosen.delete(key)))
				);
		}
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) =>
				b
					.setButtonText("Export")
					.setCta()
					.onClick(async () => {
						const file = name.replace(/[\\/:*?"<>|#^[\]]/g, "-").trim();
						if (!file) return new Notice("Give the export a name.");
						if (!chosen.size) return new Notice("Choose something to export.");
						const { vault } = this.app;
						if (!vault.getFolderByPath(this.folder)) await vault.createFolder(this.folder);
						const path = freePath(normalizePath(`${this.folder}/${file}.units.json`), (p) => vault.getAbstractFileByPath(p) !== null);
						await vault.create(path, exportText(this.definitions, [...chosen]));
						new Notice(`Exported to ${path}.`);
						this.close();
					})
			);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** Choosing a `.units.json` file in the vault to import. */
export class ImportFileModal extends FuzzySuggestModal<TFile> {
	constructor(
		app: App,
		private chosen: (file: TFile) => void
	) {
		super(app);
		this.setPlaceholder("Import units, travel modes and terrains from…");
		this.emptyStateText = "No .units.json files in the vault. Exports from Anvil-Landmarks end in .units.json.";
	}

	getItems(): TFile[] {
		return this.app.vault.getFiles().filter((f) => f.name.endsWith(".units.json"));
	}

	getItemText(file: TFile): string {
		return file.path;
	}

	onChooseItem(file: TFile): void {
		this.chosen(file);
	}
}

/**
 * Reads a file and imports it: what's new is added and what's the same skipped; for
 * what has the same name but differs, the user chooses, in a list, before anything
 * changes.
 */
export async function importFile(app: App, file: TFile, mine: Definitions, apply: (definitions: Definitions) => Promise<void>): Promise<void> {
	const read = readExchange(await app.vault.read(file), { unit: readUnitDef, mode: readTravelMode, terrain: readTerrain, grid: readGridPreset });
	if ("problem" in read) {
		new Notice(`${file.name} ${read.problem}`);
		return;
	}
	const plan = planImport(mine, read.definitions);
	if (!plan.length) {
		new Notice(`${file.name} has nothing in it to import.`);
		return;
	}
	const finish = async (choices: Map<Incoming, Choice>): Promise<void> => {
		const result = applyImport(mine, plan, choices);
		await apply(result.definitions);
		const parts = [
			result.added ? `added ${result.added}` : "",
			result.replaced ? `replaced ${result.replaced}` : "",
			result.skipped ? `kept ${result.skipped} as you had ${result.skipped === 1 ? "it" : "them"}` : "",
		].filter(Boolean);
		new Notice(`Imported ${file.name}: ${parts.join(", ") || "nothing changed"}.`);
	};
	if (!plan.some((p) => p.status === "different")) return finish(new Map());
	new ImportChoicesModal(app, file.name, plan, (choices) => void finish(choices)).open();
}

/** The things a file holds that differ from yours under the same name: keep yours, take theirs, or keep both. */
class ImportChoicesModal extends Modal {
	private choices = new Map<Incoming, Choice>();
	private done = false;

	constructor(
		app: App,
		private fileName: string,
		private plan: Incoming[],
		private finish: (choices: Map<Incoming, Choice>) => void
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(`Import ${this.fileName}`);
		const added = this.plan.filter((p) => p.status === "new").length;
		const same = this.plan.filter((p) => p.status === "same").length;
		this.contentEl.createEl("p", {
			text:
				[added ? `${added} new, to be added.` : "", same ? `${same} the same as yours, skipped.` : ""].filter(Boolean).join(" ") +
				" These have the same name as yours but differ. For each, keep yours, take the file's, or keep both, the file's under another name.",
		});
		for (const incoming of this.plan.filter((p) => p.status === "different")) {
			const words = SECTIONS.find((s) => s.key === incoming.section);
			new Setting(this.contentEl)
				.setName(incoming.item.name)
				.setDesc(`A ${words?.one ?? "definition"}: ${describe(incoming.item)} in the file.`)
				.addDropdown((d) =>
					d
						.addOptions({ mine: "Keep mine", theirs: "Take the file's", both: "Keep both" })
						.setValue("mine")
						.onChange((v) => this.choices.set(incoming, v as Choice))
				);
		}
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) =>
				b
					.setButtonText("Import")
					.setCta()
					.onClick(() => {
						this.done = true;
						this.close();
					})
			);
	}

	onClose(): void {
		this.contentEl.empty();
		if (this.done) this.finish(this.choices);
	}
}

/** "3 mi", "30 mi per day, 8 h a day": what a definition says, for choosing between two. */
function describe(item: Definition): string {
	if ("grid" in item) return describePreset(item);
	if ("cost" in item) return terrainSummary(item);
	if ("speed" in item) return `${item.speed}${item.hoursPerDay ? `, ${item.hoursPerDay} h a day` : ""}${item.ground !== undefined ? `, ${costText(item.ground)} on open ground` : ""}`;
	return item.equals ? `${item.equals.amount} ${item.equals.unit}` : "a unit of its own";
}

/** "×2, Horse ×3, Riverboat impassable": a terrain's cost, and modes' own. */
export function terrainSummary(terrain: { cost: Parameters<typeof costText>[0]; modes: Record<string, Parameters<typeof costText>[0]> }): string {
	return [costText(terrain.cost), ...Object.entries(terrain.modes).map(([mode, cost]) => `${mode} ${costText(cost)}`)].join(", ");
}
