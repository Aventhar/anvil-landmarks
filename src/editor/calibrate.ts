/**
 * Calibrating a scene: the line drawn along something of known length, and the
 * question of how long it really is. See DESIGN.md, "Calibrating".
 */

import { App, Modal, Setting } from "obsidian";
import { Calibration, Point, Scale } from "../scene/types";
import { Units, readEquals } from "../measure/units";
import { descriptionsAsHelp } from "../kit/ui/fields";

/** The scale a calibration gives: the line's length in pixels equals its real length. */
export function scaleFrom(calibration: Calibration): Scale {
	const pixels = Math.round(Math.hypot(calibration.to.x - calibration.from.x, calibration.to.y - calibration.from.y) * 100) / 100;
	return { pixels, amount: calibration.amount, unit: calibration.unit };
}

/** Asks how long the line drawn really is: "200 m". Null when the question is closed unanswered. */
export function askLength(app: App, units: Units, from: Point, to: Point): Promise<{ amount: number; unit: string } | null> {
	return new Promise((resolve) => new LengthModal(app, units, Math.hypot(to.x - from.x, to.y - from.y), resolve).open());
}

class LengthModal extends Modal {
	private answer: { amount: number; unit: string } | null = null;

	constructor(
		app: App,
		private units: Units,
		private pixels: number,
		private resolve: (length: { amount: number; unit: string } | null) => void
	) {
		super(app);
	}

	onOpen(): void {
		descriptionsAsHelp(this.contentEl);
		this.titleEl.setText("How long is this line?");
		this.contentEl.createEl("p", {
			text: `The line is ${Math.round(this.pixels)} pixels long on the picture. Its real length gives the scene its scale.`,
		});
		let typed: { amount: number; unit: string } | null = null;
		let go: (() => void) | null = null;
		const length = new Setting(this.contentEl).setName("Length").setDesc("A number and a unit, such as 200 m or 36 ft.");
		length.addText((t) => {
			t.setPlaceholder("200 m");
			t.onChange((value) => {
				typed = readEquals(value);
				t.inputEl.toggleClass("lm-invalid", value.trim() !== "" && !typed);
				const unknown = typed && !this.units.find(typed.unit);
				length.setDesc(
					!typed
						? "A number and a unit, such as 200 m or 36 ft."
						: unknown
							? `${typed.unit} isn't a unit this vault knows: the scene will measure in it, but can't show it in other units. Add it in Settings to convert it.`
							: "A number and a unit, such as 200 m or 36 ft."
				);
			});
			t.inputEl.addEventListener("keydown", (event) => {
				if (event.key === "Enter") {
					event.preventDefault();
					go?.();
				}
			});
			t.inputEl.win.setTimeout(() => t.inputEl.focus(), 0);
		});
		go = () => {
			if (!typed) return;
			this.answer = typed;
			this.close();
		};
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => b.setButtonText("Calibrate").setCta().onClick(() => go?.()));
	}

	onClose(): void {
		this.contentEl.empty();
		this.resolve(this.answer);
	}
}
