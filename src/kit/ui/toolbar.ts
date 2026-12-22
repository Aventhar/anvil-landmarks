// Generated from anvil-kit 1.15.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Toolbar buttons drawn the same way in every Anvil viewer (Landmarks' scenes,
 * Chronicles' blocks, Layouts' blocks): an icon, a tooltip, words beside the icon when
 * a button shows a choice, an "on" look for a toggle, and an id for the order the
 * person drags the buttons into (ui/reorder.ts).
 */

import { setIcon, setTooltip } from "obsidian";

/** Where a viewer's toolbar sits: over the picture, or in a strip above or below it. */
export type ToolbarPlace = "over" | "above" | "below";

export const TOOLBAR_PLACES: readonly ToolbarPlace[] = ["over", "above", "below"];

export interface ToolButton {
	/** Kept in the saved order: never change one once released. */
	id: string;
	/** A Lucide icon name. */
	icon: string;
	/** The tooltip and accessible name: what pressing it does. */
	label: string;
	run: (evt: MouseEvent) => void;
	/** Words shown beside the icon, such as the view now showing. */
	text?: string;
	/** For a toggle: whether it's on now. */
	active?: boolean;
}

/** Adds a button to a toolbar. `anvil-tool` styles it; `has-text` and `is-active` as asked. */
export function toolButton(bar: HTMLElement, tool: ToolButton): HTMLButtonElement {
	const b = bar.createEl("button", { cls: "clickable-icon anvil-tool", attr: { "aria-label": tool.label } });
	b.dataset.anvilItem = tool.id;
	setTooltip(b, tool.label);
	if (tool.text) {
		b.addClass("has-text");
		b.createSpan({ cls: "anvil-tool-text", text: tool.text });
	}
	setIcon(b.createSpan({ cls: "anvil-tool-icon" }), tool.icon);
	if (tool.active !== undefined) {
		b.toggleClass("is-active", tool.active);
		b.setAttr("aria-pressed", String(tool.active));
	}
	b.addEventListener("click", (evt) => {
		evt.preventDefault();
		evt.stopPropagation();
		tool.run(evt);
	});
	return b;
}
