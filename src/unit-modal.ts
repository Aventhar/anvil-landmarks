/**
 * Adding or changing one of the user's own units: its name, plural, symbol, and what
 * it equals, or nothing for a unit of its own. See DESIGN.md, "Units".
 */

import { sameValue } from "./kit/same";
import { App, Modal, Setting } from "obsidian";
import { EditForm, editForm } from "./kit/ui/windows";
import { BUILT_IN_UNITS, UnitDef, UnitTweak, UnitTweaks, Units, builtInTimes, describeUnit, lengths, pluralOf, readEquals, timeBase } from "./measure/units";
import { descriptionsAsHelp } from "./kit/ui/fields";

/** What the dialog says for a unit of length and one of time. */
const WORDS = {
	length: {
		add: "New unit",
		name: ["How it's named, one of it: league, span, hex.", "league"],
		plural: "leagues",
		symbol: "Written after a number, as in 3 lea. Empty to write the name out.",
		equals: [
			"What one of it is, such as 3 mi, or another of your units. Empty for a unit of its own, for an invented world: it converts only to units defined from it.",
			"3 mi",
		],
	},
	time: {
		add: "New unit of time",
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
		descriptionsAsHelp(this.contentEl);
		const words = WORDS[this.kind];
		this.titleEl.setText(this.unit ? `Edit ${this.unit.name}` : words.add);
		const draft: UnitDef = this.unit ? { ...this.unit } : { name: "", plural: "", symbol: "", equals: null };
		let equalsText = draft.equals ? `${draft.equals.amount} ${draft.equals.unit}` : "";

		const problem = (): string => {
			if (!draft.name.trim()) return "Give it a name.";
			if (equalsText.trim() && !readEquals(equalsText)) return `What it equals should be a number and a unit, such as ${words.equals[1]}.`;
			draft.equals = equalsText.trim() ? readEquals(equalsText) : null;
			if (this.kind === "time" && !draft.equals) return `Say what it equals, such as ${words.equals[1]}.`;
			const units = new Units([...this.others, draft], this.kind === "time" ? timeBase() : lengths());
			const found = units.problems.find((p) => p.name === draft.name.trim());
			return found ? `${draft.name.trim()} ${found.problem}` : "";
		};
		let form: EditForm | null = null;
		const check = (): void => form?.edited();
		let first: HTMLInputElement | null = null;

		new Setting(this.contentEl)
			.setName("Name")
			.setDesc(this.unit ? `${words.name[0]} Scenes written with a name it had still read.` : words.name[0])
			.addText((t) => {
				first = t.inputEl;
				t.setValue(draft.name)
					.setPlaceholder(words.name[1])
					.onChange((v) => {
						draft.name = v.trim();
						check();
					});
			});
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
		const state = (): unknown => ({ name: draft.name, plural: draft.plural, symbol: draft.symbol, equalsText });
		const started = JSON.parse(JSON.stringify(state())) as unknown;
		form = editForm(this, {
			problem,
			changed: () => !sameValue(JSON.parse(JSON.stringify(state())), started),
			message: this.unit ? `${this.unit.name} has changes that aren't saved.` : `This new ${this.kind === "time" ? "unit of time" : "unit"} isn't saved.`,
			primary: this.unit ? "Save" : "Add",
			first,
			save: () => this.done({ ...draft, equals: equalsText.trim() ? readEquals(equalsText) : null }),
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/**
 * The built-in units, to see, and to write your way: "metre" for "meter", or a unit
 * left out of the menus. Their symbols and sizes are fixed, as scenes are written with
 * them; the built-in name and plural still read.
 */
export class BuiltInUnitsModal extends Modal {
	constructor(
		app: App,
		private kind: "length" | "time",
		private tweaks: UnitTweaks,
		/** The user's own units of this kind, whose names a new name mustn't take. */
		private own: UnitDef[],
		private done: (tweaks: UnitTweaks) => void
	) {
		super(app);
	}

	onOpen(): void {
		descriptionsAsHelp(this.contentEl);
		const time = this.kind === "time";
		this.titleEl.setText(time ? "Edit built-in units of time" : "Edit built-in units");
		this.modalEl.addClass("lm-builtin-units");
		const draft: UnitTweaks = JSON.parse(JSON.stringify(this.tweaks)) as UnitTweaks;
		const defs = time ? builtInTimes().defs : BUILT_IN_UNITS;
		this.contentEl.createEl("p", {
			cls: "setting-item-description",
			text: time
				? "Name a unit your way: a day of travel as a march, say. The built-in names still read, and a day is a travel mode's hours of travel."
				: "Write a unit your way, such as metre for meter, or leave it out of the units measurements can be shown in. Symbols and sizes are fixed, as scenes are written with them; the built-in names still read.",
		});
		let form: EditForm | null = null;
		let first: HTMLInputElement | null = null;
		const problem = (): string => {
			const taken = new Map<string, string>();
			const claim = (text: string, unit: string): string => {
				const key = text.trim().toLowerCase();
				if (!key) return "";
				const other = taken.get(key);
				if (other && other !== unit) return `${text.trim()} is already a name of ${other}.`;
				taken.set(key, unit);
				return "";
			};
			for (const def of defs) {
				const tweak = draft[def.name];
				const name = tweak?.name.trim() || def.name;
				for (const text of [name, tweak?.plural || (tweak?.name.trim() ? `${name}s` : pluralOf(def)), def.symbol]) {
					const found = claim(text, def.name);
					if (found) return found;
				}
			}
			for (const def of this.own) {
				const found = claim(def.name, def.name) || claim(pluralOf(def), def.name) || claim(def.symbol, def.name);
				if (found) return `${found} Rename one of them.`;
			}
			return "";
		};
		const check = (): void => form?.edited();
		const tweakOf = (name: string): UnitTweak => (draft[name] ??= { name: "", plural: "", hidden: false });

		for (const def of defs) {
			const setting = new Setting(this.contentEl)
				.setName(`${def.name}${def.symbol ? ` (${def.symbol})` : ""}`)
				.setDesc(def.equals ? describeUnit(def) : time ? "The unit the others come to." : "The unit the others come to: 1 m.");
			setting.addText((t) => {
				first ??= t.inputEl;
				t.setPlaceholder(def.name)
					.setValue(draft[def.name]?.name ?? "")
					.onChange((v) => {
						tweakOf(def.name).name = v.trim();
						check();
					});
				t.inputEl.setAttribute("aria-label", `${def.name}, written as`);
			});
			setting.addText((t) => {
				t.setPlaceholder(pluralOf(def))
					.setValue(draft[def.name]?.plural ?? "")
					.onChange((v) => {
						tweakOf(def.name).plural = v.trim();
						check();
					});
				t.inputEl.setAttribute("aria-label", `${def.name}, plural`);
			});
			if (!time) {
				setting.addToggle((t) => {
					t.setTooltip("Offered for showing measurements in")
						.setValue(!draft[def.name]?.hidden)
						.onChange((on) => {
							tweakOf(def.name).hidden = !on;
						});
				});
			}
		}

		const state = (): unknown => Object.fromEntries(Object.entries(draft).filter(([, t]) => t.name || t.plural || t.hidden));
		const started = JSON.parse(JSON.stringify(state())) as unknown;
		form = editForm(this, {
			problem,
			changed: () => !sameValue(JSON.parse(JSON.stringify(state())), started),
			message: "The built-in units have changes that aren't saved.",
			primary: "Save",
			first,
			save: () => {
				const kept: UnitTweaks = {};
				for (const [name, tweak] of Object.entries(draft)) if (tweak.name || tweak.plural || tweak.hidden) kept[name] = tweak;
				this.done(kept);
			},
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
