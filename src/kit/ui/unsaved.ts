// Generated from anvil-kit 1.15.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Windows that change something and save it ask before they lose changes. Closing one
 * by its X, Escape or a click outside, with changes not saved, asks Save, Discard or
 * Keep editing; its own Cancel and Save close it without asking.
 */

import { App, Modal, Setting } from "obsidian";

export type UnsavedChoice = "save" | "discard" | "keep";

/**
 * Save, Discard or Keep editing. Closing the question any other way (Escape, a click
 * outside) keeps editing: nothing is lost by asking again.
 */
export function askUnsaved(app: App, message: string): Promise<UnsavedChoice> {
	return new Promise((resolve) => new UnsavedModal(app, message, resolve).open());
}

class UnsavedModal extends Modal {
	private choice: UnsavedChoice = "keep";

	constructor(
		app: App,
		private message: string,
		private resolve: (choice: UnsavedChoice) => void
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("anvil-unsaved-modal");
		this.titleEl.setText("Unsaved changes");
		this.contentEl.createEl("p", { text: this.message });
		const pick = (choice: UnsavedChoice): void => {
			this.choice = choice;
			this.close();
		};
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Keep editing").onClick(() => pick("keep")))
			.addButton((b) => b.setButtonText("Discard").setDestructive().onClick(() => pick("discard")))
			.addButton((b) => b.setButtonText("Save").setCta().onClick(() => pick("save")));
	}

	onClose(): void {
		this.contentEl.empty();
		this.resolve(this.choice);
	}
}

export interface UnsavedGuardOptions {
	/** Whether the window holds changes not yet saved. */
	changed(): boolean;
	/**
	 * What the window's own Save does. It closes the window when it saves (after
	 * `leave()`), or leaves it open, as when something needs fixing first.
	 */
	save(): void | Promise<void>;
	/** The question's words: "This calendar has changes that aren't saved." */
	message: string;
}

export interface UnsavedGuard {
	/** Lets the window close without asking: call it before Cancel or Save closes it. */
	leave(): void;
}

/**
 * Has a window ask before closing with changes. Call it in the window's constructor
 * or onOpen; its Cancel and Save call `leave()` before they close it.
 */
export function guardUnsaved(modal: Modal, options: UnsavedGuardOptions): UnsavedGuard {
	const close = modal.close.bind(modal);
	let leaving = false;
	let asking = false;
	modal.close = (): void => {
		if (leaving || !options.changed()) {
			close();
			return;
		}
		if (asking) return;
		asking = true;
		void askUnsaved(modal.app, options.message).then(async (choice) => {
			asking = false;
			if (choice === "keep") return;
			if (choice === "save") {
				await options.save();
				return;
			}
			leaving = true;
			close();
		});
	};
	return {
		leave: () => {
			leaving = true;
		},
	};
}
