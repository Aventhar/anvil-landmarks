// Generated from anvil-kit 1.17.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Windows as the suite wants them (SUITE.md, Windows): focus starts on the first field,
 * and Enter takes the main button. Moved from Anvil-Landmarks in anvil-kit 1.15.0.
 */

import { ButtonComponent, Modal, Setting } from "obsidian";
import { guardUnsaved } from "./unsaved";

/** Puts the cursor in a window's first field, its text selected, once the window shows. */
export function focusFirst(input: HTMLInputElement): void {
	input.win.setTimeout(() => {
		input.focus();
		input.select();
	}, 0);
}

/**
 * Enter in a window's fields does what its main button does. Not in a text area, on a
 * button (which has its own Enter), or while a list of suggestions is open, whose Enter
 * picks one.
 */
export function enterSubmits(modal: Modal, submit: () => void): void {
	modal.contentEl.addEventListener("keydown", (evt) => {
		if (evt.key !== "Enter" || evt.isComposing || evt.shiftKey) return;
		const target = evt.target as HTMLElement | null;
		if (!target || target.tagName === "TEXTAREA" || target.tagName === "BUTTON") return;
		if (modal.contentEl.doc.querySelector(".suggestion-container")) return;
		evt.preventDefault();
		// Left first, so a field that takes its value when it's left has taken it.
		target.blur();
		submit();
	});
}

export interface EditFormOptions {
	/** Why it can't be saved as it is, or "" when it can. */
	problem: () => string;
	/** Hands over what was made; the window then closes. */
	save: () => void;
	/** Whether the window holds changes not saved, for the unsaved question. */
	changed: () => boolean;
	/** The unsaved question's words: "Forest has changes that aren't saved." */
	message: string;
	/** The main button: "Save", or "Add" for a new one. */
	primary: string;
	/** The first field, given the cursor when the window opens. */
	first?: HTMLInputElement | null;
}

export interface EditForm {
	/** Call when a field changes: what's wrong is said from then on. */
	edited(): void;
}

/**
 * The end of an editing window as the suite wants it (SUITE.md, Windows): what's wrong,
 * said only once something was edited or Save pressed; Cancel, then the main button;
 * Enter takes it; the cursor starts in the first field; closing with changes asks
 * first (guardUnsaved).
 */
export function editForm(modal: Modal, options: EditFormOptions): EditForm {
	let touched = false;
	const problemEl = modal.contentEl.createDiv({ cls: "anvil-field-problem" });
	let primary: ButtonComponent | null = null;
	const refresh = (): void => {
		const problem = touched ? options.problem() : "";
		problemEl.setText(problem);
		problemEl.toggleClass("anvil-hidden", !problem);
		primary?.setDisabled(problem !== "");
	};
	const submit = (): void => {
		touched = true;
		refresh();
		if (options.problem()) return;
		options.save();
		guard.leave();
		modal.close();
	};
	const guard = guardUnsaved(modal, { changed: options.changed, save: submit, message: options.message });
	new Setting(modal.contentEl)
		.addButton((b) =>
			b.setButtonText("Cancel").onClick(() => {
				guard.leave();
				modal.close();
			})
		)
		.addButton((b) => {
			primary = b;
			b.setButtonText(options.primary).setCta().onClick(submit);
		});
	enterSubmits(modal, submit);
	if (options.first) focusFirst(options.first);
	refresh();
	return {
		edited: () => {
			touched = true;
			refresh();
		},
	};
}
