/**
 * The scene viewer: the picture on a stage that zooms and pans, a toolbar, and the
 * pointer's position in picture pixels. Used in notes and in a scene's own tab.
 *
 * In a note, the wheel scrolls the note as usual and zooms only with Ctrl or ⌘ held
 * (or a trackpad pinch), so a scene never traps the reader scrolling past it. In its
 * own tab, the wheel zooms.
 *
 * Landmarks are drawn as marks on the stage. Viewing, clicking one opens its popup.
 * In the scene editor, clicking one selects it and dragging moves it; see ViewerEditing.
 * A press only counts as a drag once it has moved a few pixels, so a click that
 * wobbles is still a click.
 */

import { App, Component, Keymap, setIcon } from "obsidian";
import { Point, Scene, Size } from "../scene/types";
import { ToolbarPlace } from "../settings";
import { landmarkName } from "../editor/draft";
import {
	Camera,
	clampZoom,
	fit,
	keepInView,
	pan,
	toPicture,
	toScreen,
	wheelFactor,
	zoomAt,
	zoomLabel,
	zoomLimits,
} from "./camera";
import { linkTarget, onLockedLayer, onPicture, shownPoints } from "./landmarks";
import { drawMark } from "./marks";
import { findPicture } from "./picture";

/** How tall a scene shows in a note unless its block says. */
export const DEFAULT_HEIGHT = 480;

/** Where every viewer's toolbar sits: the setting, shared by all of them. */
let toolbarPlace: ToolbarPlace = "over";
/** The viewers on screen, so a change of the setting moves their toolbars at once. */
const liveViewers = new Set<SceneViewer>();

/** Sets where toolbars sit, and moves the toolbars of the viewers already showing. */
export function setToolbarPlace(place: ToolbarPlace): void {
	if (place === toolbarPlace) return;
	toolbarPlace = place;
	for (const viewer of liveViewers) viewer.placeToolbar();
}

/** One step of the zoom buttons and keys. */
const STEP = 1.25;
/** How far, in screen pixels, a press moves before it's a drag rather than a click. */
const DRAG_START = 4;

/** What the scene editor does with the canvas. */
export interface ViewerEditing {
	/** What clicking the picture does: select, or add a point there. */
	tool(): "select" | "point";
	/** A landmark clicked, or null for the picture itself. */
	select(index: number | null): void;
	/** A landmark dragged or nudged to a new place, in whole picture pixels. */
	move(index: number, at: Point): void;
	/** A point added where the picture was clicked. */
	add(at: Point): void;
	/** Delete or Backspace on a landmark. */
	remove(index: number): void;
}

/** A press on the scene, until it's let go: a click, a pan, or a landmark dragged. */
interface Press {
	id: number;
	start: Point;
	/** The landmark pressed on, or null for the picture. */
	index: number | null;
	moved: boolean;
	/** Dragging the landmark, in the editor, rather than panning. */
	drag: boolean;
	/** Where the dragged landmark is now. */
	at: Point | null;
}

export interface ViewerOptions {
	app: App;
	scene: Scene;
	/** The note the scene is in, for finding its picture. */
	sourcePath: string;
	/** In its own tab: fills it, and the wheel zooms. */
	inTab: boolean;
	/** Where to start looking, to keep the view when the scene is redrawn. */
	camera?: Camera | null;
	/** Shown as a toolbar button when given. */
	openInTab?: () => void;
	/** Shown as a toolbar button when given: desktop only, where scenes are edited. */
	edit?: () => void;
	/** In the scene editor: landmarks are selected and dragged rather than opened. */
	editing?: ViewerEditing;
	/** The landmark selected in the editor, drawn as selected. */
	selected?: number | null;
}

export class SceneViewer extends Component {
	private rootEl!: HTMLElement;
	/** The picture's area: the viewport, and over it the popup, and the toolbar when it's over the picture. */
	private areaEl!: HTMLElement;
	private toolbarEl!: HTMLElement;
	/** The strip above or below the picture, when the toolbar is in one. */
	private stripEl: HTMLElement | null = null;
	private viewportEl!: HTMLElement;
	private stageEl!: HTMLElement;
	private marksEl!: HTMLElement;
	private popupEl: HTMLElement | null = null;
	/** The landmark whose popup is open. */
	private popupIndex: number | null = null;
	private press: Press | null = null;
	/** When a point was last added, so the double-click that follows doesn't zoom. */
	private addedAt = 0;
	private zoomEl!: HTMLElement;
	private readoutEl!: HTMLElement;
	private noticeEl!: HTMLElement;

	private picture: Size | null = null;
	private camera: Camera = { x: 0, y: 0, zoom: 1 };
	/** Whether the user has moved the view since it was fitted, so a resize refits only if not. */
	private moved = false;
	private pointers = new Map<number, Point>();
	private lastPinch: { distance: number; middle: Point } | null = null;

	constructor(
		private containerEl: HTMLElement,
		private options: ViewerOptions
	) {
		super();
	}

	/** The current view, to hand to the next viewer when the scene is redrawn. */
	currentCamera(): Camera | null {
		return this.picture ? { ...this.camera } : null;
	}

	onload(): void {
		const { scene, inTab } = this.options;
		const root = (this.rootEl = this.containerEl.createDiv({ cls: "lm-viewer" }));
		root.toggleClass("lm-viewer-tab", inTab);
		if (!inTab) root.setCssProps({ "--lm-viewer-height": `${scene.height ?? DEFAULT_HEIGHT}px` });

		this.areaEl = root.createDiv({ cls: "lm-area" });
		this.viewportEl = this.areaEl.createDiv({
			cls: "lm-viewport",
			attr: { tabindex: "0", role: "img", "aria-label": `Scene: ${scene.picture}` },
		});
		this.stageEl = this.viewportEl.createDiv({ cls: "lm-stage" });
		this.drawToolbar(this.areaEl);
		root.toggleClass("lm-viewer-editing", this.options.editing !== undefined);
		this.readoutEl = this.areaEl.createDiv({ cls: "lm-readout", attr: { "aria-hidden": "true" } });
		this.placeToolbar();
		liveViewers.add(this);
		this.register(() => liveViewers.delete(this));
		this.noticeEl = this.containerEl.createDiv({ cls: "lm-viewer-notice" });

		const file = findPicture(this.options.app, scene.picture, this.options.sourcePath);
		if (!file) {
			// Nothing to look at: just the reason, without an empty frame.
			root.remove();
			this.showNotice(`The picture "${scene.picture}" isn't in the vault. Check its name, or add the file.`, true);
			return;
		}
		const img = this.stageEl.createEl("img", {
			cls: "lm-picture",
			attr: { src: this.options.app.vault.getResourcePath(file), alt: "", draggable: "false" },
		});
		this.marksEl = this.stageEl.createDiv({ cls: "lm-marks" });
		this.drawMarks();
		img.addEventListener("load", () => this.pictureLoaded(img));
		img.addEventListener("error", () => {
			root.remove();
			this.showNotice(`The picture "${file.path}" can't be shown. Is it an image?`, true);
		});

		this.listen();
	}

	/**
	 * Puts the toolbar where the setting says: over the picture, or in a strip above or
	 * below it. The pointer's position goes with it into the strip.
	 */
	placeToolbar(): void {
		if (!this.rootEl) return;
		const over = toolbarPlace === "over";
		this.rootEl.toggleClass("lm-has-strip", !over);
		if (over) {
			this.areaEl.append(this.toolbarEl, this.readoutEl);
			this.stripEl?.remove();
			this.stripEl = null;
		} else {
			this.stripEl ??= this.rootEl.createDiv({ cls: "lm-strip" });
			this.stripEl.append(this.readoutEl, this.toolbarEl);
			if (toolbarPlace === "above") this.rootEl.prepend(this.stripEl);
			else this.rootEl.append(this.stripEl);
		}
	}

	private drawToolbar(parent: HTMLElement): void {
		const bar = (this.toolbarEl = parent.createDiv({ cls: "lm-toolbar" }));
		const button = (icon: string, label: string, action: () => void): HTMLElement => {
			const el = bar.createEl("button", { cls: "lm-tool clickable-icon", attr: { "aria-label": label } });
			setIcon(el, icon);
			el.addEventListener("click", action);
			return el;
		};
		button("zoom-out", "Zoom out", () => this.zoomBy(1 / STEP));
		this.zoomEl = bar.createEl("button", { cls: "lm-tool lm-zoom", text: "100%", attr: { "aria-label": "Show at 100%" } });
		this.zoomEl.addEventListener("click", () => this.zoomTo(1));
		button("zoom-in", "Zoom in", () => this.zoomBy(STEP));
		button("maximize", "Fit the whole picture", () => this.fitPicture());
		if (this.options.edit) button("pencil", "Edit scene", this.options.edit);
		if (this.options.openInTab) button("external-link", "Open in its own tab", this.options.openInTab);
	}

	private pictureLoaded(img: HTMLImageElement): void {
		this.picture = { width: img.naturalWidth, height: img.naturalHeight };
		this.stageEl.setCssProps({ "--lm-picture-width": `${this.picture.width}px`, "--lm-picture-height": `${this.picture.height}px` });
		const recorded = this.options.scene.size;
		if (recorded && (recorded.width !== this.picture.width || recorded.height !== this.picture.height)) {
			this.showNotice(
				`The picture is ${this.picture.width} x ${this.picture.height}, but the scene was made for ${recorded.width} x ${recorded.height}, so its landmarks may sit in the wrong places.`,
				false
			);
		}
		const start = this.options.camera;
		if (start) {
			this.moved = true;
			this.apply(start);
		} else {
			this.fitPicture();
		}
		// Hidden until now, so it never shows at full size before it's fitted.
		this.stageEl.addClass("is-ready");
	}

	private showNotice(text: string, error: boolean): void {
		this.noticeEl.setText(text);
		this.noticeEl.toggleClass("lm-viewer-notice-error", error);
	}

	/** Draws the scene's landmarks again: after an edit, or with another selected. */
	showLandmarks(scene: Scene, selected: number | null = null): void {
		this.options.scene = scene;
		this.options.selected = selected;
		if (!this.marksEl) return;
		// A drag under way is the editor's to finish: drawing now would drop the mark from under it.
		if (this.press?.drag && this.press.moved) return;
		this.drawMarks();
	}

	/** Shows a crosshair while clicking adds a point. */
	setAdding(adding: boolean): void {
		this.viewportEl?.toggleClass("is-adding", adding);
	}

	private drawMarks(): void {
		const { scene, app, sourcePath, editing, selected } = this.options;
		const focused = this.marksEl.contains(this.marksEl.doc.activeElement) ? (this.marksEl.doc.activeElement as HTMLElement).dataset.index : undefined;
		this.marksEl.empty();
		for (const index of shownPoints(scene)) {
			const landmark = scene.landmarks[index];
			const mark = drawMark(this.marksEl, landmark, index, app, sourcePath);
			mark.toggleClass("is-selected", editing !== undefined && index === selected);
			mark.toggleClass("is-locked", editing !== undefined && onLockedLayer(scene, landmark));
			if (String(index) === focused) mark.focus({ preventScroll: true });
		}
		if (this.popupIndex !== null) {
			if (shownPoints(scene).includes(this.popupIndex)) this.openPopup(this.popupIndex);
			else this.closePopup();
		}
	}

	private markEl(index: number): HTMLElement | null {
		return this.marksEl.querySelector<HTMLElement>(`.lm-mark[data-index="${index}"]`);
	}

	/** A landmark's popup: its label, other names, and its link. Viewing only. */
	private openPopup(index: number): void {
		const landmark = this.options.scene.landmarks[index];
		if (!landmark || landmark.shape.kind !== "point") return;
		this.closePopup();
		this.popupIndex = index;
		const popup = (this.popupEl = this.areaEl.createDiv({ cls: "lm-popup", attr: { role: "dialog", "aria-label": landmarkName(landmark) } }));
		const head = popup.createDiv({ cls: "lm-popup-head" });
		head.createDiv({ cls: "lm-popup-title", text: landmarkName(landmark) });
		const close = head.createEl("button", { cls: "lm-popup-close clickable-icon", attr: { "aria-label": "Close" } });
		setIcon(close, "x");
		close.addEventListener("click", () => this.closePopup(true));
		if (landmark.aliases.length) popup.createDiv({ cls: "lm-popup-aliases", text: `Also known as ${landmark.aliases.join(", ")}` });
		const target = linkTarget(landmark.link);
		if (target?.kind === "note") {
			const link = popup.createEl("a", { cls: "lm-popup-link internal-link", text: target.text, href: target.target });
			link.addEventListener("click", (evt) => {
				evt.preventDefault();
				void this.options.app.workspace.openLinkText(target.target, this.options.sourcePath, Keymap.isModEvent(evt));
			});
		} else if (target?.kind === "web") {
			popup.createEl("a", { cls: "lm-popup-link external-link", text: target.text, href: target.url, attr: { target: "_blank", rel: "noopener" } });
		}
		popup.addEventListener("keydown", (evt) => {
			if (evt.key === "Escape") {
				evt.preventDefault();
				this.closePopup(true);
			}
		});
		this.placePopup();
	}

	/** Closes the popup; `refocus` puts focus back on its landmark, as after Esc. */
	private closePopup(refocus = false): void {
		const index = this.popupIndex;
		this.popupEl?.remove();
		this.popupEl = null;
		this.popupIndex = null;
		if (refocus && index !== null) this.markEl(index)?.focus({ preventScroll: true });
	}

	/** Keeps the popup above its landmark as the view moves. */
	private placePopup(): void {
		const index = this.popupIndex;
		const shape = index === null ? null : this.options.scene.landmarks[index]?.shape;
		if (!this.popupEl || shape?.kind !== "point") return;
		const at = toScreen(this.camera, shape.at);
		this.popupEl.setCssProps({ "--lm-popup-x": `${at.x}px`, "--lm-popup-y": `${at.y}px` });
	}

	/** A click (a press that didn't move) on a landmark, or on the picture. */
	private clicked(index: number | null, point: Point): void {
		const { editing } = this.options;
		if (editing) {
			if (index !== null) editing.select(index);
			else if (editing.tool() === "point" && this.picture) {
				const at = toPicture(this.camera, point);
				if (at.x < 0 || at.y < 0 || at.x > this.picture.width || at.y > this.picture.height) return;
				this.addedAt = Date.now();
				editing.add(onPicture(at, this.picture));
			} else editing.select(null);
			return;
		}
		if (index !== null && index !== this.popupIndex) this.openPopup(index);
		else this.closePopup();
	}

	/** Whether the editor lets this landmark be dragged: not on a locked layer. */
	private movable(index: number): boolean {
		const landmark = this.options.scene.landmarks[index];
		return this.options.editing !== undefined && landmark?.shape.kind === "point" && !onLockedLayer(this.options.scene, landmark);
	}

	private view(): Size {
		return { width: this.viewportEl.clientWidth, height: this.viewportEl.clientHeight };
	}

	/** Shows the camera, kept within limits and with part of the picture in view. */
	private apply(camera: Camera): void {
		if (!this.picture) return;
		const view = this.view();
		const zoom = clampZoom(camera.zoom, zoomLimits(this.picture, view));
		const at = zoom === camera.zoom ? camera : zoomAt(camera, zoom, { x: view.width / 2, y: view.height / 2 });
		this.camera = keepInView({ ...at, zoom }, this.picture, view);
		this.stageEl.setCssProps({
			"--lm-x": `${this.camera.x}px`,
			"--lm-y": `${this.camera.y}px`,
			"--lm-zoom": String(this.camera.zoom),
		});
		this.zoomEl.setText(zoomLabel(this.camera.zoom));
		this.placePopup();
	}

	fitPicture(): void {
		if (!this.picture) return;
		this.moved = false;
		this.apply(fit(this.picture, this.view()));
	}

	private zoomTo(zoom: number): void {
		if (!this.picture) return;
		this.moved = true;
		const view = this.view();
		this.apply(zoomAt(this.camera, zoom, { x: view.width / 2, y: view.height / 2 }));
	}

	private zoomBy(factor: number, at?: Point): void {
		if (!this.picture) return;
		this.moved = true;
		const view = this.view();
		const limits = zoomLimits(this.picture, view);
		const zoom = clampZoom(this.camera.zoom * factor, limits);
		this.apply(zoomAt(this.camera, zoom, at ?? { x: view.width / 2, y: view.height / 2 }));
	}

	private panBy(dx: number, dy: number): void {
		this.moved = true;
		this.apply(pan(this.camera, dx, dy));
	}

	/** A pointer's position within the viewport. */
	private local(event: { clientX: number; clientY: number }): Point {
		const box = this.viewportEl.getBoundingClientRect();
		return { x: event.clientX - box.left, y: event.clientY - box.top };
	}

	private listen(): void {
		const viewport = this.viewportEl;

		this.registerDomEvent(viewport, "wheel", (event: WheelEvent) => {
			if (!this.picture) return;
			// In a note, a plain wheel scrolls the note. A trackpad pinch arrives with ctrlKey.
			if (!this.options.inTab && !event.ctrlKey && !event.metaKey) return;
			event.preventDefault();
			this.zoomBy(wheelFactor(event.deltaY, event.deltaMode), this.local(event));
		}, { passive: false });

		this.registerDomEvent(viewport, "pointerdown", (event: PointerEvent) => {
			if (event.button !== 0 && event.pointerType === "mouse") return;
			const start = this.local(event);
			this.pointers.set(event.pointerId, start);
			const markEl = (event.target as HTMLElement | null)?.closest?.<HTMLElement>(".lm-mark");
			const index = markEl ? Number(markEl.dataset.index) : null;
			this.press =
				this.pointers.size === 1
					? { id: event.pointerId, start, index, moved: false, drag: index !== null && this.movable(index), at: null }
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

		this.registerDomEvent(viewport, "pointermove", (event: PointerEvent) => {
			const point = this.local(event);
			if (this.picture && event.pointerType === "mouse") this.showReadout(point);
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
			if (press?.drag && press.index !== null && this.pointers.size === 1) {
				press.at = onPicture(toPicture(this.camera, point), this.picture);
				this.markEl(press.index)?.setCssProps({ "--lm-mark-x": `${press.at.x}px`, "--lm-mark-y": `${press.at.y}px` });
				return;
			}
			if (this.pointers.size === 1) {
				this.panBy(point.x - previous.x, point.y - previous.y);
				return;
			}
			const [a, b] = [...this.pointers.values()];
			const distance = Math.hypot(a.x - b.x, a.y - b.y);
			const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
			if (this.lastPinch && this.lastPinch.distance > 0) {
				const moved = pan(this.camera, middle.x - this.lastPinch.middle.x, middle.y - this.lastPinch.middle.y);
				this.camera = moved;
				this.zoomBy(distance / this.lastPinch.distance, middle);
			}
			this.lastPinch = { distance, middle };
		});

		const release = (event: PointerEvent): void => {
			const press = this.press?.id === event.pointerId ? this.press : null;
			if (press) {
				this.press = null;
				if (event.type === "pointerup") {
					if (press.drag && press.moved && press.at && press.index !== null) this.options.editing?.move(press.index, press.at);
					else if (!press.moved) this.clicked(press.index, this.local(event));
				} else if (press.drag) {
					this.drawMarks();
				}
			}
			this.pointers.delete(event.pointerId);
			this.lastPinch = null;
			if (this.pointers.size === 0) viewport.removeClass("is-panning");
		};
		this.registerDomEvent(viewport, "pointerup", release);
		this.registerDomEvent(viewport, "pointercancel", release);
		this.registerDomEvent(viewport, "pointerleave", (event: PointerEvent) => {
			if (event.pointerType === "mouse") this.readoutEl.setText("");
		});

		this.registerDomEvent(viewport, "dblclick", (event: MouseEvent) => {
			// A double-click on a landmark is two clicks on it, and one that just added a point isn't a zoom.
			if ((event.target as HTMLElement | null)?.closest?.(".lm-mark") || Date.now() - this.addedAt < 500) return;
			this.zoomBy(event.shiftKey ? 1 / 2 : 2, this.local(event));
		});

		this.registerDomEvent(viewport, "keydown", (event: KeyboardEvent) => {
			if (this.landmarkKey(event)) return;
			if (event.key === "Escape" && this.popupIndex !== null) {
				event.preventDefault();
				this.closePopup(true);
				return;
			}
			const step = 0.1 * Math.min(this.view().width, this.view().height);
			const keys: Record<string, () => void> = {
				ArrowLeft: () => this.panBy(step, 0),
				ArrowRight: () => this.panBy(-step, 0),
				ArrowUp: () => this.panBy(0, step),
				ArrowDown: () => this.panBy(0, -step),
				"+": () => this.zoomBy(STEP),
				"=": () => this.zoomBy(STEP),
				"-": () => this.zoomBy(1 / STEP),
				"0": () => this.fitPicture(),
				"1": () => this.zoomTo(1),
			};
			const action = keys[event.key];
			if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
			event.preventDefault();
			action();
		});

		// Refit when the space changes, unless the user has moved the view.
		const observer = new ResizeObserver(() => {
			if (!this.picture) return;
			if (this.moved) this.apply(this.camera);
			else this.fitPicture();
		});
		observer.observe(viewport);
		this.register(() => observer.disconnect());
	}

	/**
	 * Keys on a focused landmark: Enter or Space opens it (selects it, editing). In the
	 * editor, arrows nudge it a pixel (ten with Shift), and Delete or Backspace deletes
	 * it. True when the key was used.
	 */
	private landmarkKey(event: KeyboardEvent): boolean {
		const markEl = (event.target as HTMLElement | null)?.closest?.<HTMLElement>(".lm-mark");
		if (!markEl || event.ctrlKey || event.metaKey || event.altKey) return false;
		const index = Number(markEl.dataset.index);
		const editing = this.options.editing;
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			if (editing) editing.select(index);
			else if (index === this.popupIndex) this.closePopup();
			else this.openPopup(index);
			return true;
		}
		if (!editing) return false;
		if (event.key === "Delete" || event.key === "Backspace") {
			event.preventDefault();
			editing.remove(index);
			return true;
		}
		const nudge: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
		const by = nudge[event.key];
		const shape = this.options.scene.landmarks[index]?.shape;
		if (!by || shape?.kind !== "point" || !this.movable(index)) return false;
		event.preventDefault();
		const step = event.shiftKey ? 10 : 1;
		editing.move(index, onPicture({ x: shape.at.x + by.x * step, y: shape.at.y + by.y * step }, this.picture));
		return true;
	}

	private showReadout(point: Point): void {
		if (!this.picture) return;
		const at = toPicture(this.camera, point);
		const inside = at.x >= 0 && at.y >= 0 && at.x <= this.picture.width && at.y <= this.picture.height;
		this.readoutEl.setText(inside ? `${Math.floor(at.x)}, ${Math.floor(at.y)}` : "");
	}
}

