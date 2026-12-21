// Generated from anvil-kit 1.12.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Buttons a person can put in their own order: a toolbar's, dragged one onto another.
 * Each button to move carries `data-anvil-item` with an id unique in its toolbar; other
 * children (a hint, a group's label) stay where they are. The order is kept for the
 * vault under the toolbar's key, and every toolbar drawn with that key follows it,
 * such as each scene's in Anvil-Landmarks.
 *
 * Where dragging can't be done (phones, tablets, the keyboard), a button's menu moves
 * it left or right, or puts the toolbar back as it was; so do Alt and the arrow keys.
 */

import { App, Menu } from "obsidian";
import { arrangeOrder, movedOrder } from "../order";

const STORAGE_PREFIX = "anvil-order:";

interface Movable {
	bar: HTMLElement;
	arrange(): void;
}

/** Toolbars drawn, by key, so a change shows in each; dropped once taken off the page. */
const drawn = new Map<string, Set<Movable>>();

function readOrder(app: App, key: string): string[] {
	const saved: unknown = app.loadLocalStorage(STORAGE_PREFIX + key);
	return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
}

function itemsOf(bar: HTMLElement): HTMLElement[] {
	return Array.from(bar.children).filter((el): el is HTMLElement => (el as HTMLElement).dataset?.anvilItem !== undefined);
}

const idOf = (el: HTMLElement): string => el.dataset.anvilItem ?? "";

/** Whether the toolbar runs down rather than across. */
function runsDown(bar: HTMLElement): boolean {
	return bar.win.getComputedStyle(bar).flexDirection.startsWith("column");
}

function changed(app: App, key: string): void {
	for (const movable of Array.from(drawn.get(key) ?? [])) {
		if (movable.bar.isConnected) movable.arrange();
		else drawn.get(key)?.delete(movable);
	}
}

/**
 * Lets a toolbar's buttons be put in another order. Call once its buttons are drawn,
 * in their own order: that's the order **Reset toolbar order** goes back to.
 */
export function makeReorderable(app: App, bar: HTMLElement, key: string): void {
	const own = itemsOf(bar).map(idOf);
	let dragging: HTMLElement | null = null;

	const arrange = (): void => {
		const items = itemsOf(bar);
		const byId = new Map(items.map((el) => [idOf(el), el]));
		const present = own.filter((id) => byId.has(id)).concat(items.map(idOf).filter((id) => !own.includes(id)));
		const order = arrangeOrder(present, readOrder(app, key));
		// Into the places the buttons hold now, so anything else in the bar stays put.
		const marks = items.map((el) => {
			const mark = bar.doc.createComment("");
			el.replaceWith(mark);
			return mark;
		});
		marks.forEach((mark, i) => mark.replaceWith(byId.get(order[i]) ?? items[i]));
	};

	const shown = (): string[] => itemsOf(bar).map(idOf);
	const move = (id: string, target: string, after: boolean): void => {
		if (id === target) return;
		app.saveLocalStorage(STORAGE_PREFIX + key, movedOrder(shown(), readOrder(app, key), id, target, after));
		changed(app, key);
	};
	const step = (el: HTMLElement, by: -1 | 1): void => {
		const visible = itemsOf(bar).filter((item) => item.isShown());
		const at = visible.indexOf(el);
		const target = visible[at + by];
		if (at >= 0 && target) move(idOf(el), idOf(target), by > 0);
	};
	const clear = (): void => {
		for (const item of itemsOf(bar)) item.removeClass("is-drop-before", "is-drop-after");
	};

	for (const item of itemsOf(bar)) {
		item.addClass("anvil-reorder-item");
		item.draggable = true;
		item.addEventListener("dragstart", (evt) => {
			dragging = item;
			evt.dataTransfer?.setData("text/plain", item.getAttr("aria-label") ?? idOf(item));
			if (evt.dataTransfer) evt.dataTransfer.effectAllowed = "move";
			item.addClass("is-dragging");
			// A drag here isn't a pan or a selection on what the toolbar sits over.
			evt.stopPropagation();
		});
		item.addEventListener("dragend", () => {
			dragging = null;
			item.removeClass("is-dragging");
			clear();
		});
		const after = (evt: DragEvent): boolean => {
			const rect = item.getBoundingClientRect();
			return runsDown(bar) ? evt.clientY > rect.top + rect.height / 2 : evt.clientX > rect.left + rect.width / 2;
		};
		item.addEventListener("dragover", (evt) => {
			if (!dragging || dragging === item) return;
			evt.preventDefault();
			if (evt.dataTransfer) evt.dataTransfer.dropEffect = "move";
			const later = after(evt);
			clear();
			item.addClass(later ? "is-drop-after" : "is-drop-before");
		});
		item.addEventListener("dragleave", () => item.removeClass("is-drop-before", "is-drop-after"));
		item.addEventListener("drop", (evt) => {
			if (!dragging || dragging === item) return;
			evt.preventDefault();
			clear();
			move(idOf(dragging), idOf(item), after(evt));
			dragging = null;
		});
		item.addEventListener("keydown", (evt) => {
			if (!evt.altKey || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(evt.key)) return;
			evt.preventDefault();
			evt.stopPropagation();
			step(item, evt.key === "ArrowLeft" || evt.key === "ArrowUp" ? -1 : 1);
			item.focus();
		});
		item.addEventListener("contextmenu", (evt) => {
			evt.preventDefault();
			evt.stopPropagation();
			const down = runsDown(bar);
			const menu = new Menu();
			menu.addItem((m) => m.setTitle(down ? "Move up" : "Move left").setIcon(down ? "arrow-up" : "arrow-left").onClick(() => step(item, -1)));
			menu.addItem((m) => m.setTitle(down ? "Move down" : "Move right").setIcon(down ? "arrow-down" : "arrow-right").onClick(() => step(item, 1)));
			menu.addSeparator();
			menu.addItem((m) =>
				m
					.setTitle("Reset toolbar order")
					.setIcon("rotate-ccw")
					.onClick(() => {
						app.saveLocalStorage(STORAGE_PREFIX + key, null);
						changed(app, key);
					})
			);
			menu.showAtMouseEvent(evt);
		});
	}

	const movable: Movable = { bar, arrange };
	const toolbars = drawn.get(key) ?? new Set<Movable>();
	drawn.set(key, toolbars);
	// Toolbars drawn again leave their old selves behind: forget those off the page.
	for (const old of Array.from(toolbars)) if (!old.bar.isConnected) toolbars.delete(old);
	toolbars.add(movable);
	arrange();
}
