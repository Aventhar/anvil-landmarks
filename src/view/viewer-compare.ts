/**
 * The scene viewer's compare mode: two sides, each a view or a layer, with a divider dragged across.
 */

import { setIcon } from "obsidian";
import { clampDivider, compareChoices, CompareSide, CompareSpec, defaultSides, dividerOnPicture, findSide, sameSide, sideName } from "../compare/compare";
import { setActive } from "./viewer-shared";
import type { SceneViewer } from "./viewer";

/** Before / after: two sides of the scene with a divider between. */
export class ViewerCompare {
	/** Before / after: the two sides, and the divider's place as a share of the view's width. */
	compare: { left: CompareSide; right: CompareSide; at: number } | null = null;
	/** The right side's layers, over the left's (which are the usual layers). */
	compareEl: HTMLElement | null = null;
	/** The boxes each side is clipped in: the left side's holds the usual layers while comparing. */
	clipEls: { left: HTMLElement; right: HTMLElement } | null = null;
	private compareBarEl: HTMLElement | null = null;
	private dividerEl: HTMLElement | null = null;
	compareButton: HTMLElement | null = null;
	/** Why a comparison asked for couldn't open, said with the layers' problems. */
	compareProblem = "";

	constructor(private viewer: SceneViewer) {}

	/**
	 * Before / after: two sides with a divider between, dragged across the scene. Sides
	 * asked for by name that the scene doesn't have are said, and the first two choices
	 * used instead.
	 */
	startCompare(asked?: CompareSpec): void {
		if (this.viewer.options.editing || !this.viewer.areaEl) return;
		const { scene } = this.viewer.options;
		const choices = compareChoices(scene);
		if (choices.length < 2) return;
		let [left, right] = defaultSides(scene);
		this.compareProblem = "";
		if (asked) {
			const found = [findSide(scene, asked.left), findSide(scene, asked.right)];
			const missing = [asked.left, asked.right].filter((_, i) => !found[i]);
			if (missing.length) this.compareProblem = `To compare, the scene has no view or layer called ${missing.map((m) => `"${m}"`).join(" or ")}.`;
			left = found[0] ?? left;
			right = found[1] ?? right;
		}
		this.compare = { left, right, at: this.compare?.at ?? 0.5 };
		this.drawCompareControls();
		setActive(this.compareButton, true);
		this.viewer.drawLayers();
	}

	stopCompare(): void {
		this.compare = null;
		this.compareProblem = "";
		this.compareBarEl?.remove();
		this.compareBarEl = null;
		this.dividerEl?.remove();
		this.dividerEl = null;
		setActive(this.compareButton, false);
		this.viewer.drawLayers();
	}

	/** The divider, and the bar choosing each side, over the picture. */
	private drawCompareControls(): void {
		const compare = this.compare;
		if (!compare) return;
		const { scene } = this.viewer.options;
		const choices = compareChoices(scene);

		this.compareBarEl?.remove();
		const bar = (this.compareBarEl = this.viewer.areaEl.createDiv({ cls: "lm-compare-bar", attr: { role: "group", "aria-label": "Compare" } }));
		const pick = (which: "left" | "right"): void => {
			const select = bar.createEl("select", { cls: "dropdown", attr: { "aria-label": which === "left" ? "Left side" : "Right side" } });
			choices.forEach((side, i) => {
				select.createEl("option", { text: sideName(side), value: String(i) });
				if (sameSide(side, compare[which])) select.value = String(i);
			});
			select.addEventListener("change", () => {
				const side = choices[Number(select.value)];
				if (!side || !this.compare) return;
				this.compare[which] = side;
				this.viewer.drawLayers();
			});
		};
		pick("left");
		const swap = bar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "Swap the sides" } });
		setIcon(swap, "arrow-left-right");
		swap.addEventListener("click", () => {
			if (!this.compare) return;
			[this.compare.left, this.compare.right] = [this.compare.right, this.compare.left];
			this.drawCompareControls();
			this.viewer.drawLayers();
		});
		pick("right");
		const close = bar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "Stop comparing" } });
		setIcon(close, "x");
		close.addEventListener("click", () => this.stopCompare());

		if (this.dividerEl) return;
		const divider = (this.dividerEl = this.viewer.areaEl.createDiv({ cls: "lm-compare-divider" }));
		const handle = divider.createDiv({
			cls: "lm-compare-handle",
			attr: { role: "slider", tabindex: "0", "aria-label": "Divider: drag to compare", "aria-valuemin": "0", "aria-valuemax": "100" },
		});
		setIcon(handle, "chevrons-left-right");
		const moveTo = (at: number): void => {
			if (!this.compare) return;
			this.compare.at = clampDivider(at);
			this.clipCompare();
		};
		let dragging: number | null = null;
		divider.addEventListener("pointerdown", (event) => {
			event.preventDefault();
			event.stopPropagation();
			dragging = event.pointerId;
			divider.setPointerCapture(event.pointerId);
			divider.addClass("is-dragging");
		});
		divider.addEventListener("pointermove", (event) => {
			if (dragging !== event.pointerId) return;
			const rect = this.viewer.viewportEl.getBoundingClientRect();
			moveTo((event.clientX - rect.left) / rect.width);
		});
		const drop = (event: PointerEvent): void => {
			if (dragging !== event.pointerId) return;
			dragging = null;
			divider.removeClass("is-dragging");
		};
		divider.addEventListener("pointerup", drop);
		divider.addEventListener("pointercancel", drop);
		handle.addEventListener("keydown", (event) => {
			const at = this.compare?.at ?? 0.5;
			const step = event.shiftKey ? 0.1 : 0.02;
			const keys: Record<string, number> = { ArrowLeft: at - step, ArrowRight: at + step, Home: 0, End: 1 };
			if (!(event.key in keys)) return;
			event.preventDefault();
			event.stopPropagation();
			moveTo(keys[event.key]);
		});
		this.clipCompare();
	}

	/** Clips each side's layers at the divider, as the camera moves or the divider does. */
	clipCompare(): void {
		if (!this.viewer.stageEl) return;
		const compare = this.compare;
		if (!compare || !this.viewer.picture) {
			this.viewer.stageEl.setCssProps({ "--lm-compare-x": "" });
			return;
		}
		const view = this.viewer.view();
		const x = Math.min(this.viewer.picture.width, Math.max(0, dividerOnPicture(compare.at, view.width, this.viewer.camera)));
		this.viewer.stageEl.setCssProps({ "--lm-compare-x": `${x}px` });
		this.dividerEl?.setCssProps({ "--lm-compare-at": `${compare.at * 100}%` });
		this.dividerEl?.querySelector(".lm-compare-handle")?.setAttribute("aria-valuenow", String(Math.round(compare.at * 100)));
	}
}
