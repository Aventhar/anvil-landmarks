/**
 * The scene viewer's input: pointer, wheel, touch and keys on the viewport. A press only counts
 * as a drag once it has moved a few pixels, so a click that wobbles is still a click.
 */

import { LandmarkShape, Point } from "../scene/types";
import { pan, toPicture, wheelFactor } from "./camera";
import { LandmarkRef, onLockedLayer, onPicture, refFromKey, sameRef } from "./landmarks";
import { anchorOf, translated, withPoint, withPointAdded, withPointRemoved } from "./shapes";
import { DRAG_START, STEP, mouseButtons } from "./viewer-shared";
import { GridHandle } from "./viewer-types";
import type { SceneViewer } from "./viewer";

/** What part of a landmark a press is on: all of it, one of its points, or the middle of a side. */
export type Part = { kind: "whole" } | { kind: "point"; index: number } | { kind: "side"; after: number };

/** A press on the scene, until it's let go: a click, a pan, or a landmark dragged. */
export interface Press {
	id: number;
	start: Point;
	/** The landmark pressed on, or null for the picture. */
	ref: LandmarkRef | null;
	part: Part;
	/** Held as it was pressed: Alt on a point takes it out. */
	alt: boolean;
	moved: boolean;
	/** Dragging the landmark, in the editor, rather than panning. */
	drag: boolean;
	/** The dragged landmark's shape as it is now. */
	shape: LandmarkShape | null;
	/** A grid's line-up handle being dragged, if that's what was pressed. */
	gridHandle: GridHandle | null;
	/** Pressed with the middle or right button, set to pan: it only pans, and is never a click. */
	panOnly: boolean;
}

/** Pointer, wheel and keys on the viewport. */
export class ViewerInput {
	press: Press | null = null;
	/** When a point was last added, so the double-click that follows doesn't zoom. */
	addedAt = 0;
	private pointers = new Map<number, Point>();
	private lastPinch: { distance: number; middle: Point } | null = null;

	constructor(private viewer: SceneViewer) {}

	/** The landmark a pointer or key event is on, if any: its mark, its shape or a handle. */
	private refOf(event: Event): LandmarkRef | null {
		return refFromKey(this.keyOf(event.target));
	}

	private keyOf(target: EventTarget | null): string | undefined {
		const el = (target as Element | null)?.closest?.(".lm-mark, .lm-shape, .lm-handle");
		return el?.getAttribute("data-key") ?? undefined;
	}

	/** The part of a landmark a press is on: a handle's point or side, or the whole of it. */
	private partOf(event: Event): Part {
		const handle = (event.target as Element | null)?.closest?.(".lm-handle");
		const point = handle?.getAttribute("data-point");
		const side = handle?.getAttribute("data-side");
		if (point != null) return { kind: "point", index: Number(point) };
		if (side != null) return { kind: "side", after: Number(side) };
		return { kind: "whole" };
	}

	/** A click (a press that didn't move) on a landmark, or on the picture. */
	private clicked(ref: LandmarkRef | null, point: Point): void {
		const { editing } = this.viewer.options;
		if (this.viewer.addingNote && this.viewer.picture) {
			const at = toPicture(this.viewer.camera, point);
			if (at.x < 0 || at.y < 0 || at.x > this.viewer.picture.width || at.y > this.viewer.picture.height) return;
			this.viewer.armAddNote(false);
			this.viewer.options.addNote?.({ x: Math.round(at.x), y: Math.round(at.y) });
			return;
		}
		const measure = this.viewer.measure.tracing && this.viewer.measure.tracing.purpose !== "add" ? this.viewer.measure.tracing : null;
		if (measure || this.viewer.measure.measureKind) {
			this.viewer.measure.traceAt(measure?.kind ?? this.viewer.measure.measureKind ?? "ruler", point, measure?.purpose ?? "measure");
			return;
		}
		if (this.viewer.fog.fogPanel?.open && this.viewer.fog.fogPanel.session.tool === "areas") {
			this.viewer.fog.clearArea(toPicture(this.viewer.camera, point));
			return;
		}
		if (this.viewer.studyPanel?.clicked(ref, toPicture(this.viewer.camera, point))) return;
		if (editing?.tool() === "draw") {
			this.viewer.sketch.sketchClick(point);
			return;
		}
		if (editing) {
			const tool = editing.tool();
			if (tool === "area" || tool === "path") this.viewer.measure.traceAt(tool, point, "add");
			else if (ref) editing.select(ref);
			else if (tool === "point" && this.viewer.picture) {
				const at = toPicture(this.viewer.camera, point);
				if (at.x < 0 || at.y < 0 || at.x > this.viewer.picture.width || at.y > this.viewer.picture.height) return;
				this.addedAt = Date.now();
				editing.add({ kind: "point", at: this.viewer.snapped(onPicture(at, this.viewer.picture)) });
			} else editing.select(null);
			return;
		}
		if (ref && !sameRef(ref, this.viewer.popup.popupRef)) this.viewer.popup.openPopup(ref);
		else this.viewer.popup.closePopup();
	}

	/** Outside the editor, whether a press on this landmark drags its note to a new place. */
	private movesNote(ref: LandmarkRef | null, part: Part): boolean {
		if (!this.viewer.options.moveNote || this.viewer.options.editing || !ref || ref.kind !== "note" || part.kind !== "whole") return false;
		if (this.viewer.measure.measureKind || this.viewer.measure.tracing || this.viewer.addingNote || this.viewer.studyPanel?.open) return false;
		const landmark = this.viewer.landmark(ref);
		return !!landmark && !onLockedLayer(this.viewer.options.scene, landmark);
	}

	/**
	 * What a press drags, in the editor: a point landmark wherever it's pressed; an area
	 * or path by a handle, or by itself once it's selected, so pressing on a big area
	 * that isn't selected still pans the view. Nothing while tracing.
	 */
	private drags(ref: LandmarkRef | null, part: Part): boolean {
		const editing = this.viewer.options.editing;
		if (!editing || !ref || !this.viewer.movable(ref)) return false;
		const tool = editing.tool();
		if (tool === "area" || tool === "path" || tool === "draw" || this.viewer.measure.measureKind || this.viewer.measure.tracing) return false;
		if (part.kind !== "whole" || this.viewer.landmark(ref)?.shape.kind === "point") return true;
		return sameRef(ref, this.viewer.options.selected);
	}

	/** A dragged landmark let go: the editor reshapes it, or outside it, its note is written. */
	private dropped(ref: LandmarkRef, shape: LandmarkShape): void {
		if (this.viewer.options.editing) {
			this.viewer.options.editing.reshape(ref, shape);
			return;
		}
		const note = ref.kind === "note" ? this.viewer.notes()[ref.index] : undefined;
		if (note) this.viewer.options.moveNote?.(note.note, shape, note.place ?? -1);
	}

	/** A dragged landmark's shape with the pointer at `point`. */
	private dragged(press: Press, point: Point): LandmarkShape | null {
		const shape = press.ref ? this.viewer.landmark(press.ref)?.shape : null;
		if (!shape) return null;
		const at = this.viewer.snapped(onPicture(toPicture(this.viewer.camera, point), this.viewer.picture));
		const { part } = press;
		if (part.kind === "point") return withPoint(shape, part.index, at);
		if (part.kind === "side") return withPointAdded(shape, part.after, at);
		if (shape.kind === "point") return { kind: "point", at };
		const from = toPicture(this.viewer.camera, press.start);
		const to = toPicture(this.viewer.camera, point);
		return translated(shape, to.x - from.x, to.y - from.y, this.viewer.picture);
	}

	listen(): void {
		const viewport = this.viewer.viewportEl;

		this.viewer.registerDomEvent(viewport, "wheel", (event: WheelEvent) => {
			if (!this.viewer.picture) return;
			// In a note, a plain wheel scrolls the note. A trackpad pinch arrives with ctrlKey.
			if (!this.viewer.options.inTab && mouseButtons().wheel !== "always" && !event.ctrlKey && !event.metaKey) return;
			event.preventDefault();
			this.viewer.zoomBy(wheelFactor(event.deltaY, event.deltaMode), this.viewer.local(event));
		}, { passive: false });

		this.viewer.registerDomEvent(viewport, "pointerdown", (event: PointerEvent) => {
			// Grabbing the picture stops a tour's glide where it is.
			this.viewer.stopGlide();
			const panOnly = event.pointerType === "mouse" && event.button !== 0;
			if (panOnly) {
				const setting = event.button === 1 ? mouseButtons().middleButton : event.button === 2 ? mouseButtons().rightButton : "none";
				if (setting === "fit" && this.viewer.picture) {
					event.preventDefault();
					this.viewer.fitPicture();
				}
				if (setting !== "pan" || !this.viewer.picture || this.pointers.size > 0) return;
			}
			const start = this.viewer.local(event);
			if (!panOnly && this.pointers.size === 0 && (this.viewer.fog.fogDown(event, start) || this.viewer.sketch.sketchDown(event, start))) {
				try {
					viewport.setPointerCapture(event.pointerId);
				} catch {
					// Nothing to do.
				}
				return;
			}
			this.pointers.set(event.pointerId, start);
			const gridHandle = this.viewer.gridHandleMoved
				? (((event.target as Element | null)?.closest?.(".lm-grid-handle")?.getAttribute("data-grid-handle") as GridHandle | null) ?? null)
				: null;
			const ref = gridHandle ? null : this.refOf(event);
			const part = this.partOf(event);
			this.press =
				this.pointers.size === 1
					? panOnly
						? { id: event.pointerId, start, ref: null, part, alt: false, moved: false, drag: false, shape: null, gridHandle: null, panOnly }
						: { id: event.pointerId, start, ref, part, alt: event.altKey, moved: false, drag: gridHandle !== null || this.drags(ref, part) || this.movesNote(ref, part), shape: null, gridHandle, panOnly }
					: null;
			// Keeps the drag when the pointer leaves the scene. A pointer that can't be
			// captured still drags while it's over it.
			try {
				viewport.setPointerCapture(event.pointerId);
			} catch {
				// Nothing to do.
			}
			this.lastPinch = null;
			if (!this.press?.drag) viewport.addClass("is-panning");
		});

		// A middle press set to pan or fit doesn't start the browser's autoscroll, and a
		// right press set to pan doesn't open the menu.
		this.viewer.registerDomEvent(viewport, "mousedown", (event: MouseEvent) => {
			if (event.button === 1 && mouseButtons().middleButton !== "none") event.preventDefault();
		});
		this.viewer.registerDomEvent(viewport, "contextmenu", (event: MouseEvent) => {
			if (mouseButtons().rightButton === "pan" && this.viewer.picture) event.preventDefault();
		});

		this.viewer.registerDomEvent(viewport, "pointermove", (event: PointerEvent) => {
			const point = this.viewer.local(event);
			if (this.viewer.picture && event.pointerType === "mouse") this.showReadout(point);
			if (this.viewer.measure.tracing && this.viewer.picture && this.pointers.size === 0) {
				this.viewer.measure.tracing.pointer = onPicture(toPicture(this.viewer.camera, point), this.viewer.picture);
				this.viewer.measure.drawTracing();
			}
			if (this.viewer.fog.fogPress?.id === event.pointerId) {
				this.viewer.fog.fogMove(point);
				return;
			}
			if (this.viewer.sketch.sketchPress?.id === event.pointerId) {
				this.viewer.sketch.sketchMove(point, event.shiftKey);
				return;
			}
			if (this.viewer.sketch.sketchPath && this.viewer.picture && this.pointers.size === 0) {
				this.viewer.sketch.sketchPath.pointer = this.viewer.snapped(onPicture(toPicture(this.viewer.camera, point), this.viewer.picture));
				this.viewer.measure.drawTracing();
			}
			let previous = this.pointers.get(event.pointerId);
			if (!previous) return;
			const press = this.press?.id === event.pointerId ? this.press : null;
			if (press && !press.moved) {
				// Not a drag until it has gone a little way; then it starts from where it was pressed.
				if (Math.hypot(point.x - press.start.x, point.y - press.start.y) < DRAG_START) return;
				press.moved = true;
				previous = press.start;
			}
			this.pointers.set(event.pointerId, point);
			if (press?.gridHandle && this.pointers.size === 1) {
				this.viewer.gridHandleMoved?.(press.gridHandle, onPicture(toPicture(this.viewer.camera, point), this.viewer.picture), false);
				return;
			}
			if (press?.drag && press.ref && this.pointers.size === 1) {
				press.shape = this.dragged(press, point);
				if (press.shape) this.viewer.showShape(press.ref, press.shape);
				return;
			}
			if (this.pointers.size === 1) {
				this.viewer.panBy(point.x - previous.x, point.y - previous.y);
				return;
			}
			const [a, b] = [...this.pointers.values()];
			const distance = Math.hypot(a.x - b.x, a.y - b.y);
			const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
			if (this.lastPinch && this.lastPinch.distance > 0) {
				const moved = pan(this.viewer.camera, middle.x - this.lastPinch.middle.x, middle.y - this.lastPinch.middle.y);
				this.viewer.camera = moved;
				this.viewer.zoomBy(distance / this.lastPinch.distance, middle);
			}
			this.lastPinch = { distance, middle };
		});

		const release = (event: PointerEvent): void => {
			if (this.viewer.fog.fogPress?.id === event.pointerId) {
				this.viewer.fog.fogUp(event.type === "pointerup");
				return;
			}
			if (this.viewer.sketch.sketchPress?.id === event.pointerId) {
				this.viewer.sketch.sketchUp(event.type === "pointerup");
				return;
			}
			const press = this.press?.id === event.pointerId ? this.press : null;
			if (press) {
				this.press = null;
				if (press.panOnly) {
					// Only ever a pan.
				} else if (press.gridHandle) {
					if (press.moved) this.viewer.gridHandleMoved?.(press.gridHandle, onPicture(toPicture(this.viewer.camera, this.viewer.local(event)), this.viewer.picture), true);
				} else if (event.type === "pointerup") {
					if (press.drag && press.moved && press.shape && press.ref) this.dropped(press.ref, press.shape);
					else if (!press.moved && press.alt && press.part.kind === "point" && press.ref) this.removePoint(press.ref, press.part.index);
					else if (!press.moved) this.clicked(press.ref, this.viewer.local(event));
				} else if (press.drag) {
					this.viewer.drawMarks();
				}
			}
			this.pointers.delete(event.pointerId);
			this.lastPinch = null;
			if (this.pointers.size === 0) viewport.removeClass("is-panning");
		};
		this.viewer.registerDomEvent(viewport, "pointerup", release);
		this.viewer.registerDomEvent(viewport, "pointercancel", release);
		this.viewer.registerDomEvent(viewport, "pointerleave", (event: PointerEvent) => {
			if (event.pointerType === "mouse") this.viewer.readoutEl.setText("");
			this.viewer.light(null);
			if (this.viewer.measure.tracing?.pointer) {
				this.viewer.measure.tracing.pointer = null;
				this.viewer.measure.drawTracing();
			}
		});

		// Pointing at a landmark, or focusing it, lights up its mark and its shape together.
		this.viewer.registerDomEvent(viewport, "pointerover", (event: PointerEvent) => {
			if (!this.press?.moved) this.viewer.light(this.viewer.measure.tracing || this.viewer.measure.measureKind ? null : (this.keyOf(event.target) ?? null));
		});
		this.viewer.registerDomEvent(viewport, "focusin", (event: FocusEvent) => this.viewer.light(this.keyOf(event.target) ?? null));

		this.viewer.registerDomEvent(viewport, "dblclick", (event: MouseEvent) => {
			// Tracing, a double-click finishes.
			if (this.viewer.measure.tracing) {
				this.viewer.measure.finishTracing();
				return;
			}
			if (this.viewer.sketch.sketchPath) {
				this.viewer.sketch.finishSketchPath(false);
				return;
			}
			// A double-click on a landmark is two clicks on it, and one that just added a point isn't a zoom.
			if ((event.target as HTMLElement | null)?.closest?.(".lm-mark") || Date.now() - this.addedAt < 500) return;
			this.viewer.zoomBy(event.shiftKey ? 1 / 2 : 2, this.viewer.local(event));
		});

		this.viewer.registerDomEvent(viewport, "keydown", (event: KeyboardEvent) => {
			if (this.viewer.measure.tracingKey(event) || this.landmarkKey(event)) return;
			if (event.key === "Escape" && this.viewer.addingNote) {
				event.preventDefault();
				this.viewer.armAddNote(false);
				return;
			}
			if (event.key === "Escape" && this.viewer.studyPanel?.open && !this.viewer.measure.measureKind) {
				event.preventDefault();
				this.viewer.studyPanel.close();
				return;
			}
			// On a tour, left and right are Back and Next.
			if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && !event.ctrlKey && !event.metaKey && !event.altKey && this.viewer.tourPanel?.open) {
				if (this.viewer.tourPanel.step(event.key === "ArrowRight" ? 1 : -1)) event.preventDefault();
				return;
			}
			if (event.key === "Escape" && this.viewer.fog.fogPanel?.open && !this.viewer.measure.measureKind) {
				event.preventDefault();
				this.viewer.fog.fogPanel.close();
				return;
			}
			if (event.key === "Escape" && this.viewer.tourPanel?.open && !this.viewer.measure.measureKind) {
				event.preventDefault();
				this.viewer.tourPanel.close();
				return;
			}
			if (event.key === "Escape" && this.viewer.popup.popupRef !== null) {
				event.preventDefault();
				this.viewer.popup.closePopup(true);
				return;
			}
			const step = 0.1 * Math.min(this.viewer.view().width, this.viewer.view().height);
			const keys: Record<string, () => void> = {
				ArrowLeft: () => this.viewer.panBy(step, 0),
				ArrowRight: () => this.viewer.panBy(-step, 0),
				ArrowUp: () => this.viewer.panBy(0, step),
				ArrowDown: () => this.viewer.panBy(0, -step),
				"+": () => this.viewer.zoomBy(STEP),
				"=": () => this.viewer.zoomBy(STEP),
				"-": () => this.viewer.zoomBy(1 / STEP),
				"0": () => this.viewer.fitPicture(),
				"1": () => this.viewer.zoomTo(1),
			};
			const action = keys[event.key];
			if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
			event.preventDefault();
			action();
		});

		// Refit when the space changes, unless the user has moved the view.
		const observer = new ResizeObserver(() => {
			if (!this.viewer.picture) return;
			if (this.viewer.moved) this.viewer.apply(this.viewer.camera);
			else this.viewer.fitPicture();
			this.viewer.overlays.keepAllInside();
		});
		observer.observe(viewport);
		this.viewer.register(() => observer.disconnect());

		// In a note, it follows the note's width and the pane's height.
		if (this.viewer.sized) {
			const room = new ResizeObserver(() => this.viewer.sizeToNote());
			room.observe(this.viewer.containerEl);
			const pane = this.viewer.containerEl.closest(".cm-scroller, .markdown-preview-view");
			if (pane) room.observe(pane);
			this.viewer.register(() => room.disconnect());
		}
	}

	/**
	 * Keys on a focused landmark: Enter or Space opens it (selects it, editing). In the
	 * editor, arrows nudge it a pixel (ten with Shift), and Delete or Backspace deletes
	 * it. True when the key was used.
	 */
	private landmarkKey(event: KeyboardEvent): boolean {
		const ref = this.refOf(event);
		if (!ref || event.ctrlKey || event.metaKey || event.altKey) return false;
		const editing = this.viewer.options.editing;
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			const landmark = this.viewer.landmark(ref);
			if (landmark && this.viewer.studyPanel?.clicked(ref, anchorOf(landmark.shape))) return true;
			if (editing) editing.select(ref);
			else if (sameRef(ref, this.viewer.popup.popupRef)) this.viewer.popup.closePopup();
			else this.viewer.popup.openPopup(ref);
			return true;
		}
		if (!editing) return false;
		if (event.key === "Delete" || event.key === "Backspace") {
			event.preventDefault();
			editing.remove(ref);
			return true;
		}
		const nudge: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
		const by = nudge[event.key];
		const shape = this.viewer.landmark(ref)?.shape;
		if (!by || !shape || !this.viewer.movable(ref)) return false;
		event.preventDefault();
		const step = event.shiftKey ? 10 : 1;
		editing.reshape(ref, translated(shape, by.x * step, by.y * step, this.viewer.picture));
		return true;
	}

	/** Alt-click on a point of an area or path: takes it out, if it has more than the fewest. */
	private removePoint(ref: LandmarkRef, index: number): void {
		const shape = this.viewer.landmark(ref)?.shape;
		const fewer = shape ? withPointRemoved(shape, index) : null;
		if (fewer && this.viewer.movable(ref)) this.viewer.options.editing?.reshape(ref, fewer);
	}

	private showReadout(point: Point): void {
		if (!this.viewer.picture) return;
		const at = toPicture(this.viewer.camera, point);
		const inside = at.x >= 0 && at.y >= 0 && at.x <= this.viewer.picture.width && at.y <= this.viewer.picture.height;
		this.viewer.readoutEl.setText(inside ? `${Math.floor(at.x)}, ${Math.floor(at.y)}` : "");
	}
}
