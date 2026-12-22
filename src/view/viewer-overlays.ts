/**
 * The scene viewer's overlays: pictures and the scale bar, fixed to the view rather than the picture,
 * dragged to a new place, stretched and turned by their handles.
 */

import { Point, Scene } from "../scene/types";
import { measuring } from "../measure/current";
import { formatNumber, sceneRuler } from "../measure/measure";
import { normalAngle } from "../scene/values";
import { findPicture } from "./picture";
import { Box, DEFAULT_OVERLAY_WIDTH, DEFAULT_SCALE_BAR_WIDTH, placeFromBox, scaleBar, shiftInside } from "../overlays";
import { DRAG_START } from "./viewer-shared";
import type { SceneViewer } from "./viewer";

/** Room the scale bar keeps beside its longest length: its padding, and half its handle. */
const BAR_PADDING = 12;

/** What the overlays are drawn from. */
const overlaysKey = (scene: Scene, selected: number | null | undefined): string => JSON.stringify([scene.overlays, scene.scale, scene.units, selected]);

/** Overlays over the view: pictures and the scale bar, moved, stretched and turned by their handles. */
export class ViewerOverlays {
	/** The overlays last drawn, to draw them again only when they change. */
	private drawnOverlays = "";
	/** The scale bar, drawn again as the zoom changes. */
	private scaleBarEl: HTMLElement | null = null;

	constructor(private viewer: SceneViewer) {}

	/**
	 * Draws the overlays again when they've changed: each picture and the scale bar at
	 * its corner. In the editor they can be dragged to a new place.
	 */
	drawOverlays(force = false): void {
		if (!this.viewer.overlaysEl) return;
		const { scene, app, sourcePath, editing, selectedOverlay } = this.viewer.options;
		const key = overlaysKey(scene, selectedOverlay);
		if (!force && key === this.drawnOverlays) return;
		this.drawnOverlays = key;
		this.viewer.overlaysEl.empty();
		this.scaleBarEl = null;
		this.viewer.overlaysEl.toggleClass("is-editing", editing !== undefined);
		// Outside the editor, an unlocked overlay can be dragged where the scene can be changed.
		const movable = editing === undefined && this.viewer.options.overlayMoved !== undefined;
		scene.overlays.forEach((overlay, index) => {
			if (overlay.hidden) return;
			const [vertical, horizontal] = overlay.corner.split(" ");
			const el = this.viewer.overlaysEl.createDiv({ cls: `lm-overlay is-${vertical} is-${horizontal}`, attr: { "data-overlay": String(index) } });
			el.setCssProps({ "--lm-overlay-x": `${overlay.offset.x}px`, "--lm-overlay-y": `${overlay.offset.y}px` });
			el.toggleClass("is-selected", editing !== undefined && selectedOverlay === index);
			el.toggleClass("is-locked", editing !== undefined && overlay.locked);
			el.toggleClass("is-movable", movable && !overlay.locked);
			const label = editing && overlay.locked ? `${overlay.name}: locked` : `${overlay.name}: drag to move it`;
			if (editing || (movable && !overlay.locked)) {
				el.setAttribute("aria-label", label);
				// Above it, away from the stretch handle on its lower edge.
				el.setAttribute("data-tooltip-position", "top");
			}
			if (overlay.content.kind === "image") {
				const file = findPicture(app, overlay.content.file, sourcePath);
				if (!file) {
					el.addClass("is-missing");
					el.setText(editing ? `${overlay.content.file} isn't in the vault` : "");
					return;
				}
				el.dataset.fullWidth = String(overlay.width ?? DEFAULT_OVERLAY_WIDTH);
				el.setCssProps({ "--lm-overlay-width": `${el.dataset.fullWidth}px`, "--lm-overlay-turn": `${overlay.turned ?? 0}deg` });
				const img = el.createEl("img", { cls: "lm-overlay-image", attr: { src: app.vault.getResourcePath(file), alt: overlay.name, draggable: "false" } });
				// Its size is known once it's loaded.
				img.addEventListener("load", () => this.keepInside(el), { once: true });
				this.addStretchHandle(el, overlay.locked);
				if (this.viewer.options.overlayTurned && !overlay.locked) {
					el.dataset.turned = String(overlay.turned ?? 0);
					el.createDiv({ cls: "lm-overlay-turn", attr: { "aria-label": "Drag to turn; hold Shift for steps of 15°", "data-tooltip-position": "top" } });
				}
				return;
			}
			el.addClass("lm-scale-bar");
			el.dataset.width = String(overlay.width ?? DEFAULT_SCALE_BAR_WIDTH);
			el.dataset.locked = String(overlay.locked);
			el.setCssProps({ "--lm-scale-bar-max": `${el.dataset.width}px` });
			this.scaleBarEl = el;
		});
		this.drawScaleBar();
		this.keepAllInside();
	}

	/** Keeps every overlay wholly inside the view, as it's drawn and as the view changes size. */
	keepAllInside(): void {
		this.viewer.overlaysEl?.querySelectorAll<HTMLElement>(".lm-overlay").forEach((el) => this.keepInside(el));
	}

	/**
	 * Keeps an overlay wholly inside the view, without changing its place in the note: a
	 * picture too big for the view is shown smaller, and one past an edge is moved in.
	 */
	private keepInside(el: HTMLElement): void {
		const area = this.viewer.overlaysEl.getBoundingClientRect();
		if (area.width <= 0 || area.height <= 0) return;
		el.setCssProps({ "--lm-overlay-nudge-x": "0px", "--lm-overlay-nudge-y": "0px" });
		const full = Number(el.dataset.fullWidth);
		if (full > 0 && el.querySelector("img")) {
			el.setCssProps({ "--lm-overlay-width": `${full}px` });
			const shown = this.bounds(el, area);
			const fits = shown.width > 0 && shown.height > 0 ? Math.min(1, area.width / shown.width, area.height / shown.height) : 1;
			if (fits < 1) el.setCssProps({ "--lm-overlay-width": `${Math.max(16, Math.floor(full * fits))}px` });
		}
		const shift = shiftInside(this.bounds(el, area), area);
		if (shift.x || shift.y) el.setCssProps({ "--lm-overlay-nudge-x": `${shift.x}px`, "--lm-overlay-nudge-y": `${shift.y}px` });
	}

	/** Where an overlay shows within the view, a turned picture's corners and all. */
	private bounds(el: HTMLElement, area: DOMRect): Box {
		const rects = [el.getBoundingClientRect()];
		const img = el.querySelector("img");
		if (img) rects.push(img.getBoundingClientRect());
		const shown = rects.filter((r) => r.width > 0 || r.height > 0);
		if (!shown.length) return { x: rects[0].left - area.left, y: rects[0].top - area.top, width: 0, height: 0 };
		const left = Math.min(...shown.map((r) => r.left));
		const top = Math.min(...shown.map((r) => r.top));
		const right = Math.max(...shown.map((r) => r.right));
		const bottom = Math.max(...shown.map((r) => r.bottom));
		return { x: left - area.left, y: top - area.top, width: right - left, height: bottom - top };
	}

	/** The scale bar at this zoom: a round length that fits, in the scene's unit. */
	drawScaleBar(): void {
		const el = this.scaleBarEl;
		if (!el) return;
		el.empty();
		const ruler = sceneRuler(this.viewer.options.scene, measuring().units);
		// No longer than the view has room for.
		const room = this.viewer.overlaysEl.clientWidth;
		const longest = room > 0 ? Math.max(40, Math.min(Number(el.dataset.width), room - BAR_PADDING)) : Number(el.dataset.width);
		el.setCssProps({ "--lm-scale-bar-max": `${longest}px` });
		const bar = ruler.scaled && this.viewer.picture ? scaleBar(ruler.perPixel, this.viewer.camera.zoom, longest) : null;
		el.toggleClass("is-empty", !bar);
		if (!bar) {
			if (this.viewer.options.editing) el.setText(ruler.scaled ? "" : "Scale bar: the scene needs a scale");
			this.keepInside(el);
			return;
		}
		el.createDiv({ cls: "lm-scale-bar-line" }).setCssProps({ "--lm-scale-bar-width": `${bar.width}px` });
		el.createDiv({ cls: "lm-scale-bar-text", text: `${formatNumber(bar.amount, "auto")} ${ruler.written}` });
		const locked = el.dataset.locked === "true";
		// The bar only shows round lengths, so it can stay the same as it's stretched: a guide out to the handle shows the stretch itself, and keeps the handle in reach.
		if (this.viewer.options.overlayStretched && !locked) el.createDiv({ cls: "lm-scale-bar-reach" });
		this.addStretchHandle(el, locked);
		this.keepInside(el);
	}

	/**
	 * In the editor: a handle on an overlay's far side, away from its corner, to stretch
	 * it. A picture's handle is at its edge; the scale bar's marks the longest it can
	 * grow, and the bar shows the longest round length within it as it's dragged.
	 */
	private addStretchHandle(el: HTMLElement, locked: boolean): void {
		if (!this.viewer.options.overlayStretched || locked) return;
		el.createDiv({ cls: "lm-overlay-stretch", attr: { "aria-label": "Drag to stretch", "data-tooltip-position": "top" } });
	}

	/** In the editor: dragging an overlay to a new place, kept from the nearest corner. */
	listenToOverlays(): void {
		let drag: { el: HTMLElement; index: number; pointer: number; from: Point; box: DOMRect; shown: Box; area: DOMRect; moved: boolean } | null = null;
		let stretch: { el: HTMLElement; index: number; pointer: number; from: number; width: number; most: number; sign: number; bar: boolean } | null = null;
		// How far a drag moves it: no further than the view's edges.
		const moveWithin = (event: PointerEvent): Point => {
			if (!drag) return { x: 0, y: 0 };
			const { shown, area, from } = drag;
			const along = (d: number, start: number, size: number, room: number): number => Math.max(-start, Math.min(d, room - size - start));
			return { x: along(event.clientX - from.x, shown.x, shown.width, area.width), y: along(event.clientY - from.y, shown.y, shown.height, area.height) };
		};
		let turn: { el: HTMLElement; index: number; pointer: number; middle: Point; from: number; turned: number } | null = null;
		this.viewer.registerDomEvent(this.viewer.overlaysEl, "pointerdown", (event: PointerEvent) => {
			if (!this.viewer.options.overlayMoved || event.button !== 0) return;
			const target = event.target as HTMLElement | null;
			const el = target?.closest<HTMLElement>(".lm-overlay");
			if (!el) return;
			event.preventDefault();
			event.stopPropagation();
			const capture = (): void => {
				try {
					el.setPointerCapture(event.pointerId);
				} catch {
					// Nothing to do.
				}
			};
			if (target?.closest(".lm-overlay-turn")) {
				const box = el.getBoundingClientRect();
				const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
				const from = (Math.atan2(event.clientY - middle.y, event.clientX - middle.x) * 180) / Math.PI;
				turn = { el, index: Number(el.dataset.overlay), pointer: event.pointerId, middle, from, turned: Number(el.dataset.turned) || 0 };
				el.addClass("is-turning");
				capture();
				return;
			}
			if (target?.closest(".lm-overlay-stretch")) {
				const bar = el.hasClass("lm-scale-bar");
				const width = bar ? Number(el.dataset.width) : (el.querySelector("img")?.offsetWidth ?? DEFAULT_OVERLAY_WIDTH);
				// It grows away from its corner, as far as the view's edges.
				const area = this.viewer.overlaysEl.getBoundingClientRect();
				const shown = this.bounds(el, area);
				const right = el.hasClass("is-right");
				const roomX = right ? shown.x + shown.width : area.width - shown.x;
				const roomY = el.hasClass("is-bottom") ? shown.y + shown.height : area.height - shown.y;
				const most = bar
					? roomX - BAR_PADDING
					: shown.width > 0 && shown.height > 0
						? Math.floor(width * Math.min(roomX / shown.width, roomY / shown.height))
						: roomX;
				// Anchored on the right, it grows leftward: dragging left stretches it.
				stretch = { el, index: Number(el.dataset.overlay), pointer: event.pointerId, from: event.clientX, width, most, sign: right ? -1 : 1, bar };
				el.addClass("is-stretching");
				capture();
				return;
			}
			const area = this.viewer.overlaysEl.getBoundingClientRect();
			drag = { el, index: Number(el.dataset.overlay), pointer: event.pointerId, from: { x: event.clientX, y: event.clientY }, box: el.getBoundingClientRect(), shown: this.bounds(el, area), area, moved: false };
			try {
				el.setPointerCapture(event.pointerId);
			} catch {
				// Nothing to do.
			}
		});
		const stretchedTo = (event: PointerEvent): number => {
			if (!stretch) return 0;
			return Math.round(Math.max(stretch.bar ? 40 : 16, Math.min(stretch.most, stretch.width + stretch.sign * (event.clientX - stretch.from))));
		};
		// Turned as the pointer goes round its middle; with Shift, in steps of 15°.
		const turnedTo = (event: PointerEvent): number => {
			if (!turn) return 0;
			const now = (Math.atan2(event.clientY - turn.middle.y, event.clientX - turn.middle.x) * 180) / Math.PI;
			const degrees = turn.turned + now - turn.from;
			return normalAngle(event.shiftKey ? Math.round(degrees / 15) * 15 : Math.round(degrees));
		};
		this.viewer.registerDomEvent(this.viewer.overlaysEl, "pointermove", (event: PointerEvent) => {
			if (turn && event.pointerId === turn.pointer) {
				turn.el.setCssProps({ "--lm-overlay-turn": `${turnedTo(event)}deg` });
				this.keepInside(turn.el);
				return;
			}
			if (stretch && event.pointerId === stretch.pointer) {
				const width = stretchedTo(event);
				if (stretch.bar) {
					stretch.el.dataset.width = String(width);
					stretch.el.setCssProps({ "--lm-scale-bar-max": `${width}px` });
					this.drawScaleBar();
				} else stretch.el.setCssProps({ "--lm-overlay-width": `${width}px` });
				return;
			}
			if (!drag || event.pointerId !== drag.pointer || drag.el.hasClass("is-locked")) return;
			if (!drag.moved && Math.hypot(event.clientX - drag.from.x, event.clientY - drag.from.y) < DRAG_START) return;
			drag.moved = true;
			drag.el.addClass("is-dragging");
			const moved = moveWithin(event);
			drag.el.setCssProps({ "--lm-overlay-drag-x": `${moved.x}px`, "--lm-overlay-drag-y": `${moved.y}px` });
		});
		const release = (event: PointerEvent): void => {
			if (turn && event.pointerId === turn.pointer) {
				const { el, index } = turn;
				const turned = turnedTo(event);
				turn = null;
				el.removeClass("is-turning");
				if (event.type === "pointerup") {
					if (!this.viewer.options.editing) {
						// Left at its new turn while the note is written.
						const overlay = this.viewer.options.scene.overlays[index];
						if (overlay) overlay.turned = turned;
						this.drawOverlays(true);
					}
					this.viewer.options.overlayTurned?.(index, turned);
				} else this.drawOverlays(true);
				return;
			}
			if (stretch && event.pointerId === stretch.pointer) {
				const { el, index } = stretch;
				const width = stretchedTo(event);
				stretch = null;
				el.removeClass("is-stretching");
				// Called off, or the editor redraws it as it was.
				if (event.type === "pointerup") {
					if (!this.viewer.options.editing) {
						// Left at its new size while the note is written.
						const overlay = this.viewer.options.scene.overlays[index];
						if (overlay) overlay.width = width;
						this.drawOverlays(true);
					}
					this.viewer.options.overlayStretched?.(index, width);
				} else this.drawOverlays(true);
				return;
			}
			if (!drag || event.pointerId !== drag.pointer) return;
			const { el, index, moved, box } = drag;
			const by = moveWithin(event);
			drag = null;
			el.removeClass("is-dragging");
			el.setCssProps({ "--lm-overlay-drag-x": "0px", "--lm-overlay-drag-y": "0px" });
			if (event.type !== "pointerup") return;
			if (!moved) {
				if (this.viewer.options.editing) this.viewer.options.overlayMoved?.(index, null);
				return;
			}
			const area = this.viewer.overlaysEl.getBoundingClientRect();
			const x = box.left - area.left + by.x;
			const y = box.top - area.top + by.y;
			const place = placeFromBox({ x, y, width: box.width, height: box.height }, { width: area.width, height: area.height });
			if (!this.viewer.options.editing) {
				// Left where it was dropped while the note is written; the editor redraws its own.
				const overlay = this.viewer.options.scene.overlays[index];
				if (overlay) {
					overlay.corner = place.corner;
					overlay.offset = place.offset;
				}
				this.drawOverlays(true);
			}
			this.viewer.options.overlayMoved?.(index, place);
		};
		this.viewer.registerDomEvent(this.viewer.overlaysEl, "pointerup", release);
		this.viewer.registerDomEvent(this.viewer.overlaysEl, "pointercancel", release);
	}

	/** Shows a picture overlay at a turn while it's being set, before the note is written. */
	previewOverlayTurn(name: string, degrees: number): void {
		const index = this.viewer.options.scene.overlays.findIndex((o) => o.name === name);
		const el = this.viewer.overlaysEl?.querySelector<HTMLElement>(`.lm-overlay[data-overlay="${index}"]`);
		if (!el) return;
		el.setCssProps({ "--lm-overlay-turn": `${degrees}deg` });
		this.keepInside(el);
	}
}
