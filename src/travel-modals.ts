/**
 * The settings window for a travel mode: its name, icon, speed, hours of travel a day
 * and cost on open ground. See DESIGN.md, "Travel time".
 */

import { sameValue } from "./kit/same";
import { App, Modal, Setting, TextComponent } from "obsidian";
import { TravelModeDef, readSpeed, timeUnitsFor } from "./measure/travel";
import { UnitDef, Units } from "./measure/units";
import { readIcon } from "./scene/values";
import { iconText } from "./scene/write";
import type { LandmarkIcon } from "./scene/types";
import { costText, readCost } from "./measure/terrain";
import { EditForm, editForm } from "./kit/ui/windows";
import { descriptionsAsHelp } from "./kit/ui/fields";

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
		descriptionsAsHelp(this.contentEl);
		this.titleEl.setText(this.mode ? `Edit ${this.mode.name}` : "New travel mode");
		const draft: TravelModeDef = this.mode ? { ...this.mode } : { name: "", icon: "", speed: "", hoursPerDay: null };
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
		let form: EditForm | null = null;
		const check = (): void => form?.edited();
		let iconInput: TextComponent | null = null;
		let first: HTMLInputElement | null = null;
		new Setting(this.contentEl)
			.setName("Name")
			.setDesc(
				this.mode
					? "As scenes list it: On foot, Horse, Riverboat. Scenes that list it by a name it had still find it."
					: "As scenes list it: On foot, Horse, Riverboat."
			)
			.addText((t) => {
				first = t.inputEl;
				t.setValue(draft.name)
					.setPlaceholder("On foot")
					.onChange((v) => {
						draft.name = v.trim();
						check();
					});
			});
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
		const state = (): unknown => ({ draft, groundWritten });
		const started = JSON.parse(JSON.stringify(state())) as unknown;
		form = editForm(this, {
			problem,
			changed: () => !sameValue(JSON.parse(JSON.stringify(state())), started),
			message: this.mode ? `${this.mode.name} has changes that aren't saved.` : "This new travel mode isn't saved.",
			primary: this.mode ? "Save" : "Add",
			first,
			save: () => {
				const ground = groundWritten ? readCost(groundWritten) : null;
				delete draft.ground;
				if (ground && "cost" in ground && ground.cost !== 1) draft.ground = ground.cost;
				this.done({ ...draft });
			},
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** "×2, Horse ×3, Riverboat impassable": a terrain's cost, and modes' own. */
export function terrainSummary(terrain: { cost: Parameters<typeof costText>[0]; modes: Record<string, Parameters<typeof costText>[0]> }): string {
	return [costText(terrain.cost), ...Object.entries(terrain.modes).map(([mode, cost]) => `${mode} ${costText(cost)}`)].join(", ");
}
