/**
 * Fields that would move or change something locked: shown, dimmed, and out of reach
 * (inert, so neither the mouse nor the keyboard gets in) until it's unlocked.
 */
export function lockedFields(parent: HTMLElement, locked: boolean): HTMLElement {
	const el = parent.createDiv({ cls: "lm-fields" });
	if (locked) {
		el.addClass("is-locked");
		el.inert = true;
	}
	return el;
}
