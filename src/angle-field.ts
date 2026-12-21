/**
 * A "Turned" field: a slider to drag round, and a box to type an exact angle, kept in
 * step. Degrees clockwise, from -180 to 180. Shared by a grid's settings and a picture
 * overlay's, in the scene editor and the scene sidebar.
 */

import { Notice, Setting, SliderComponent, TextComponent } from "obsidian";
import { normalAngle } from "./scene/values";
import { num } from "./scene/write";

export interface AngleFieldOptions {
	name?: string;
	desc: string;
	value: number;
	/** Called as the slider moves and once a typed angle is read; `done` when it has settled. */
	set: (degrees: number, done: boolean) => void;
}

export function angleField(el: HTMLElement, options: AngleFieldOptions): Setting {
	let slider: SliderComponent | null = null;
	let box: TextComponent | null = null;
	// Set from a typed angle: the slider follows without calling back.
	let following = false;
	const text = (n: number): string => (n ? num(n) : "");
	const setting = new Setting(el).setName(options.name ?? "Turned").setDesc(options.desc);
	setting.controlEl.addClass("lm-angle-field");
	setting.addSlider((s) => {
		slider = s;
		s.setLimits(-180, 180, 1)
			.setValue(options.value)
			.setInstant(true)
			.onChange((value) => {
				if (following) return;
				box?.setValue(text(value));
				options.set(normalAngle(value), false);
			});
		// Written once the slider is let go, not at every step.
		s.sliderEl.addEventListener("change", () => options.set(normalAngle(s.getValue()), true));
	});
	setting.addText((t) => {
		box = t;
		t.inputEl.addClass("lm-angle-input");
		t.inputEl.setAttribute("aria-label", "Degrees clockwise");
		t.setValue(text(options.value)).setPlaceholder("0");
		t.inputEl.addEventListener("change", () => {
			const n = Number(t.getValue().trim().replace(/°$/, "") || "0");
			if (!Number.isFinite(n)) {
				new Notice("Turned is a number of degrees, such as 12 or -30.");
				t.setValue(text(slider?.getValue() ?? options.value));
				return;
			}
			const degrees = normalAngle(n);
			t.setValue(text(degrees));
			following = true;
			slider?.setValue(Math.round(degrees));
			following = false;
			options.set(degrees, true);
		});
	});
	return setting;
}
