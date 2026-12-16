/**
 * Adding or changing one of the user's own units: its name, plural, symbol, and what
 * it equals, or nothing for a unit of its own. See DESIGN.md, "Units".
 */

import { App, Modal, Setting } from "obsidian";
import { UnitDef, Units, readEquals } from "./measure/units";

export class UnitModal extends Modal {
	constructor(
		app: App,
		/** The unit to change, or null to add one. */
		private unit: UnitDef | null,
		/** The other units, to check the name against. */
		private others: UnitDef[],
		private done: (unit: UnitDef) => void
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(this.unit ? `Change ${this.unit.name}` : "A unit of your own");
		const draft: UnitDef = this.unit ? { ...this.unit } : { name: "", plural: "", symbol: "", equals: null };
		let equalsText = draft.equals ? `${draft.equals.amount} ${draft.equals.unit}` : "";
		const problemEl = this.contentEl.createDiv({ cls: "lm-unit-problem" });

		const problem = (): string => {
			if (!draft.name.trim()) return "Give it a name.";
			if (equalsText.trim() && !readEquals(equalsText)) return "What it equals should be a number and a unit, such as 3 mi.";
			draft.equals = equalsText.trim() ? readEquals(equalsText) : null;
			const units = new Units([...this.others, draft]);
			const found = units.problems.find((p) => p.name === draft.name.trim());
			return found ? `${draft.name.trim()} ${found.problem}` : "";
		};
		let save: ((enabled: boolean) => void) | null = null;
		const check = (): void => {
			const text = problem();
			problemEl.setText(text);
			save?.(text === "");
		};

		new Setting(this.contentEl)
			.setName("Name")
			.setDesc("How it's named, one of it: league, span, hex.")
			.addText((t) =>
				t
					.setValue(draft.name)
					.setPlaceholder("league")
					.onChange((v) => {
						draft.name = v.trim();
						check();
					})
			);
		new Setting(this.contentEl)
			.setName("Plural")
			.setDesc("Empty for the name with an s.")
			.addText((t) =>
				t
					.setValue(draft.plural)
					.setPlaceholder("leagues")
					.onChange((v) => {
						draft.plural = v.trim();
						check();
					})
			);
		new Setting(this.contentEl)
			.setName("Symbol")
			.setDesc("Written after a number, as in 3 lea. Empty to write the name out.")
			.addText((t) =>
				t.setValue(draft.symbol).onChange((v) => {
					draft.symbol = v.trim();
					check();
				})
			);
		new Setting(this.contentEl)
			.setName("Equals")
			.setDesc("What one of it is, such as 3 mi, or another of your units. Empty for a unit of its own, for an invented world: it converts only to units defined from it.")
			.addText((t) =>
				t
					.setValue(equalsText)
					.setPlaceholder("3 mi")
					.onChange((v) => {
						equalsText = v;
						check();
					})
			);
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => {
				b.setButtonText(this.unit ? "Save" : "Add")
					.setCta()
					.onClick(() => {
						if (problem()) return check();
						this.done({ ...draft, equals: equalsText.trim() ? readEquals(equalsText) : null });
						this.close();
					});
				save = (enabled) => b.setDisabled(!enabled);
			});
		check();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
