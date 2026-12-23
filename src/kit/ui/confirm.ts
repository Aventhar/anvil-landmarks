// Generated from anvil-kit 1.17.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Questions with a yes and a no, as every Anvil plugin asks them: a window in the
 * theme, never the system's `confirm()`, which blocks Obsidian and looks foreign.
 * Delete always asks first (SUITE.md, Voice).
 */

import { App, Modal, Setting } from "obsidian";

export interface ConfirmOptions {
	title: string;
	message: string;
	/** The button that goes ahead: "Replace". */
	confirm: string;
	/** Whether going ahead loses something: its button is shown as a warning. */
	destructive?: boolean;
}

/** A yes-or-no question. Closing it any other way than its button is no. */
export function askConfirm(app: App, options: ConfirmOptions): Promise<boolean> {
	return new Promise((resolve) => new ConfirmModal(app, options, resolve).open());
}

/**
 * "Delete Forest?" with a Delete button shown as a warning. `detail` says what
 * happens to what uses it; without one, the window says it can't be undone.
 */
export function confirmDelete(app: App, name: string, detail?: string): Promise<boolean> {
	return askConfirm(app, {
		title: `Delete ${name}?`,
		message: detail ?? "This can't be undone.",
		confirm: "Delete",
		destructive: true,
	});
}

class ConfirmModal extends Modal {
	private answer = false;

	constructor(
		app: App,
		private options: ConfirmOptions,
		private resolve: (yes: boolean) => void
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(this.options.title);
		this.modalEl.addClass("anvil-confirm-modal");
		this.contentEl.createEl("p", { text: this.options.message });
		let cancel: HTMLElement | null = null;
		let confirm: HTMLElement | null = null;
		new Setting(this.contentEl)
			.addButton((b) => {
				cancel = b.buttonEl;
				b.setButtonText("Cancel").onClick(() => this.close());
			})
			.addButton((b) => {
				confirm = b.buttonEl;
				b.setButtonText(this.options.confirm).onClick(() => {
					this.answer = true;
					this.close();
				});
				if (this.options.destructive) b.setDestructive();
				else b.setCta();
			});
		// Enter answers: yes for a harmless question, no for one that loses something.
		const focus = this.options.destructive ? cancel : confirm;
		this.modalEl.win.setTimeout(() => (focus as HTMLElement | null)?.focus(), 0);
	}

	onClose(): void {
		this.contentEl.empty();
		this.resolve(this.answer);
	}
}
