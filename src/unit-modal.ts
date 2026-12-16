/**
 * Adding or changing one of the user's own units: its name, plural, symbol, and what
 * it equals, or nothing for a unit of its own. See DESIGN.md, "Units".
 */

import { App, Modal, Setting } from "obsidian";
import { LENGTHS, UnitDef, Units, readEquals, timeBase } from "./measure/units";

/** What the dialog says for a unit of length and one of time. */
const WORDS = {
	length: {
		add: "A unit of your own",
		name: ["How it's named, one of it: league, span, hex.", "league"],
		plural: "leagues",
		symbol: "Written after a number, as in 3 lea. Empty to write the name out.",
		equals: [
			"What one of it is, such as 3 mi, or another of your units. Empty for a unit of its own, for an invented world: it converts only to units defined from it.",
			"3 mi",
		],
	},
	time: {
		add: "A unit of time of your own",
		name: ["How it's named, one of it: watch, turn, tenday.", "watch"],
		plural: "watches",
		symbol: "Written after a number. Empty to write the name out, as in 3 watches.",
		equals: ["What one of it is, such as 4 h, 10 min or 10 days.", "4 h"],
	},
} as const;

export class UnitModal extends Modal {
	constructor(
		app: App,
		/** The unit to change, or null to add one. */
		private unit: UnitDef | null,
		/** The other units, to check the name against. */
		private others: UnitDef[],
		private done: (unit: UnitDef) => void,
		private kind: "length" | "time" = "length"
	) {
		super(app);
	}

	onOpen(): void {
		const words = WORDS[this.kind];
		this.titleEl.setText(this.unit ? `Change ${this.unit.name}` : words.add);
		const draft: UnitDef = this.unit ? { ...this.unit } : { name: "", plural: "", symbol: "", equals: null };
		let equalsText = draft.equals ? `${draft.equals.amount} ${draft.equals.unit}` : "";
		const problemEl = this.contentEl.createDiv({ cls: "lm-unit-problem" });

		const problem = (): string => {
			if (!draft.name.trim()) return "Give it a name.";
			if (equalsText.trim() && !readEquals(equalsText)) return `What it equals should be a number and a unit, such as ${words.equals[1]}.`;
			draft.equals = equalsText.trim() ? readEquals(equalsText) : null;
			if (this.kind === "time" && !draft.equals) return `Say what it equals, such as ${words.equals[1]}.`;
			const units = new Units([...this.others, draft], this.kind === "time" ? timeBase() : LENGTHS);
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
			.setDesc(words.name[0])
			.addText((t) =>
				t
					.setValue(draft.name)
					.setPlaceholder(words.name[1])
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
					.setPlaceholder(words.plural)
					.onChange((v) => {
						draft.plural = v.trim();
						check();
					})
			);
		new Setting(this.contentEl)
			.setName("Symbol")
			.setDesc(words.symbol)
			.addText((t) =>
				t.setValue(draft.symbol).onChange((v) => {
					draft.symbol = v.trim();
					check();
				})
			);
		new Setting(this.contentEl)
			.setName("Equals")
			.setDesc(words.equals[0])
			.addText((t) =>
				t
					.setValue(equalsText)
					.setPlaceholder(words.equals[1])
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
