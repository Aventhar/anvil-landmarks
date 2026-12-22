/**
 * The scene viewer: the picture on a stage that zooms and pans, a toolbar, and the
 * pointer's position in picture pixels. Used in notes and in a scene's own tab.
 *
 * In a note, the wheel scrolls the note as usual and zooms only with Ctrl or ⌘ held
 * (or a trackpad pinch), so a scene never traps the reader scrolling past it. In its
 * own tab, the wheel zooms.
 *
 * Landmarks are drawn as marks on the stage, and areas and paths as shapes under them
 * in an SVG the picture's size. Pointing at a landmark lights up its mark and shape
 * together. Viewing, clicking one opens its popup. In the scene editor, clicking one
 * selects it and dragging moves it; a selected area or path shows handles on its
 * points; and the area and path tools trace new ones. See ViewerEditing. A press only
 * counts as a drag once it has moved a few pixels, so a click that wobbles is still a
 * click.
 *
 * This file holds the stage, the camera, the layers and the marks. Each of the viewer's
 * other jobs is a part of its own, holding its own state: the toolbar
 * (viewer-toolbar.ts), overlays (viewer-overlays.ts), compare (viewer-compare.ts), fog
 * (viewer-fog.ts), measuring and tracing (viewer-measure.ts), drawing
 * (viewer-sketch.ts), the popup (viewer-popup.ts) and input (viewer-input.ts). What every
 * viewer shares is in viewer-shared.ts; what it's given, in viewer-types.ts.
 */

import { fittedSize, setSize } from "./fit-size";
import { Component, TAbstractFile, TFile } from "obsidian";
import { Calibration, LandmarkShape, Layer, Point, Scene, Size, StudyMode } from "../scene/types";
import { measuring, onMeasuringChange } from "../measure/current";
import { MeasureKind } from "../measure/measure";
import { DEFAULT_ROAD_WIDTH, findTerrain, routeTerrain, TerrainPart, TerrainRegion, terrainRegions } from "../measure/terrain";
import { inZoomRange } from "../scene/values";
import { hasBoxBorder, Look, lookCss, mergeLooks } from "../look";
import { PictureFrame, pictureFrameCss } from "../kit/frames";
import { closeUpZoom } from "../landmark-link";
import { Camera, clampZoom, fit, keepInView, pan, shownPicture, toScreen, zoomAt, zoomLabel, zoomLimits } from "./camera";
import { landmarkAt, LandmarkRef, onLockedLayer, onPicture, refKey, sameRef, SceneNoteList, shownLandmarks } from "./landmarks";
import { drawMark, drawShape, placeMark, reshapeShape, shapesSvg } from "./marks";
import { anchorOf, bounds, midpoints, MIN_POINTS } from "./shapes";
import { findPicture } from "./picture";
import { drawLayers } from "./layers";
import { StudyLook, StudyPanel } from "../study/study-panel";
import { TourPanel } from "../tour/tour-panel";
import { FogShown } from "../fog/fog-draw";
import { unviewed } from "../scene/view-settings";
import { sideLayers } from "../compare/compare";
import { currentToolbarPlace, currentVaultLook, hidesResolved, liveViewers, setActive } from "./viewer-shared";
import { CanvasTool, GridHandle, ViewerOptions, ViewerStart } from "./viewer-types";
import { ViewerToolbar } from "./viewer-toolbar";
import { ViewerOverlays } from "./viewer-overlays";
import { ViewerCompare } from "./viewer-compare";
import { ViewerFog } from "./viewer-fog";
import { ViewerMeasure } from "./viewer-measure";
import { ViewerSketch } from "./viewer-sketch";
import { ViewerPopup } from "./viewer-popup";
import { ViewerInput } from "./viewer-input";

/** How tall a scene shows in a note unless its block says. */
export const DEFAULT_HEIGHT = 480;
/** Room left in the pane around a scene sized to its picture, so its edges show. */
const PANE_MARGIN = 48;

/** What the layers are drawn from, to tell when they need drawing again. */
const layersKey = (scene: Scene): string => JSON.stringify([scene.layers, scene.scale]);

export class SceneViewer extends Component {
	/** The viewer's toolbar: its buttons, in the order they were dragged into. */
	readonly toolbar = new ViewerToolbar(this);
	/** Overlays over the view: pictures and the scale bar, moved, stretched and turned by their handles. */
	readonly overlays = new ViewerOverlays(this);
	/** Before / after: two sides of the scene with a divider between. */
	readonly comparing = new ViewerCompare(this);
	/** Fog: what it hides, and clearing it in a scene's own tab. */
	readonly fog = new ViewerFog(this);
	/** Tracing and measuring: lines, paths, areas and radii, and calibrating. */
	readonly measure = new ViewerMeasure(this);
	/** Drawing on the editor's selected drawing layer. */
	readonly sketch = new ViewerSketch(this);
	/** A landmark's popup. */
	readonly popup = new ViewerPopup(this);
	/** Pointer, wheel and keys on the viewport. */
	readonly input = new ViewerInput(this);
	/** Study mode's panel, made when first opened; outside the editor only. */
	studyPanel: StudyPanel | null = null;
	/** How studying wants each landmark drawn, by ref key, or null when not studying. */
	private studyLooks: Map<string, StudyLook> | null = null;
	studyButton: HTMLElement | null = null;
	tourPanel: TourPanel | null = null;
	tourButton: HTMLElement | null = null;
	/** The tour's stop shown now, ringed. */
	private tourRef: LandmarkRef | null = null;
	/** The camera move under way, to stop when another starts or the picture is grabbed. */
	private glideFrame: number | null = null;

	/** The zoom layers and landmarks were last shown or hidden for, to do it again only when it changes. */
	private zoomShown: number | null = null;

	/** Which scene block in its note this viewer shows, from 0, once that's known. */
	sceneIndex: number | null = null;

	rootEl!: HTMLElement;
	/** The picture's area: the viewport, and over it the popup, and the toolbar when it's over the picture. */
	areaEl!: HTMLElement;
	/** The strip above or below the picture, when the toolbar is in one. */
	private stripEl: HTMLElement | null = null;
	/** The box the picture shows in, with the look's border, matte and picture frame; a toolbar strip sits outside it. */
	private boxEl!: HTMLElement;
	viewportEl!: HTMLElement;
	stageEl!: HTMLElement;
	marksEl!: HTMLElement;
	shapesEl!: SVGSVGElement;
	/** Image, drawing and grid layers, between the picture and the shapes. */
	private layersEl!: HTMLElement;
	/** Frame layers, over the shapes and under the marks. */
	private framesEl!: HTMLElement;
	/** Overlays, over the view and fixed to it. */
	overlaysEl!: HTMLElement;
	/** The size of the picture's part of the view the overlays were last kept inside. */
	private overlaysShape = "";
	/** A selected grid layer's line-up handles, and who's told when they're dragged. */
	private gridHandlesEl: HTMLElement | null = null;
	gridHandleMoved: ((which: GridHandle, at: Point, done: boolean) => void) | null = null;
	/** The picture's size warning, shown under the scene with what the layers couldn't draw. */
	private sizeWarning = "";
	/** The layers last drawn, to draw them again only when they change. */
	private drawnLayers = "";
	/** What's being traced: its outline, and its points. */
	traceSvg!: SVGSVGElement;
	traceEl!: HTMLElement;
	/** The landmark lit up as pointed at or focused, by key. */
	private litKey: string | null = null;
	zoomEl!: HTMLElement;
	readoutEl!: HTMLElement;
	private noticeEl!: HTMLElement;

	picture: Size | null = null;
	private markReady: () => void = () => {};
	/** Settled once the picture is drawn and fitted, or can't be: printing waits for it. */
	readonly ready = new Promise<void>((resolve) => (this.markReady = resolve));
	camera: Camera = { x: 0, y: 0, zoom: 1 };
	/** Whether the user has moved the view since it was fitted, so a resize refits only if not. */
	moved = false;
	/** Waiting for a click to add a note landmark (in a Bases view). */
	addingNote = false;
	addNoteButton: HTMLElement | null = null;
	/** In a note: sized from its view size or its picture's shape, following the note's size. */
	sized = false;
	/** What the last fitting was worked from, to skip fitting again for nothing. */
	private fittedFrom = "";

	constructor(
		readonly containerEl: HTMLElement,
		readonly options: ViewerOptions
	) {
		super();
	}

	/** The current view, to hand to the next viewer when the scene is redrawn. */
	currentCamera(): Camera | null {
		return this.picture ? { ...this.camera } : null;
	}

	onunload(): void {
		this.stopGlide();
	}

	onload(): void {
		const { scene, inTab } = this.options;
		const root = (this.rootEl = this.containerEl.createDiv({ cls: "lm-viewer" }));
		root.toggleClass("lm-viewer-tab", inTab);
		if (!inTab) root.setCssProps({ "--lm-viewer-height": `${scene.viewSize && scene.viewSize.widthUnit === "%" ? scene.viewSize.height : DEFAULT_HEIGHT}px` });
		// In a note: its own view size, or the picture's shape; either way it follows the note's size.
		this.sized = !inTab;
		if (!inTab) root.addClass(`lm-align-${scene.align}`);
		// Printed, it's placed as a line's content, so where it sits is its block's to say.
		if (!inTab) this.containerEl.addClass(`lm-print-${scene.align}`);

		this.boxEl = root.createDiv({ cls: "lm-box" });
		this.areaEl = this.boxEl.createDiv({ cls: "lm-area" });
		this.viewportEl = this.areaEl.createDiv({
			cls: "lm-viewport",
			attr: { tabindex: "0", role: "img", "aria-label": `Scene: ${scene.picture}` },
		});
		this.stageEl = this.viewportEl.createDiv({ cls: "lm-stage" });
		this.overlaysEl = this.areaEl.createDiv({ cls: "lm-overlays" });
		this.toolbar.drawToolbar(this.areaEl);
		root.toggleClass("lm-viewer-editing", this.options.editing !== undefined);
		// A layer's file made or changed (a drawing saved, a picture replaced): draw it again.
		const layerFileChanged = (file: TAbstractFile): void => {
			if (!(file instanceof TFile) || !this.picture) return;
			const { scene, app, sourcePath } = this.options;
			const uses = scene.layers.filter((l) => "file" in l.content && l.content.file && findPicture(app, l.content.file, sourcePath) === file);
			if (uses.some((l) => l.content.kind === "fog")) this.fog.readFog(file);
			else if (uses.length) this.refreshLayers();
		};
		this.registerEvent(this.options.app.vault.on("create", layerFileChanged));
		this.registerEvent(this.options.app.vault.on("modify", layerFileChanged));
		this.applyLook();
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
			this.markReady();
			return;
		}
		const img = this.stageEl.createEl("img", {
			cls: "lm-picture",
			attr: { src: this.options.app.vault.getResourcePath(file), alt: "", draggable: "false" },
		});
		this.layersEl = this.stageEl.createDiv({ cls: "lm-layers" });
		this.shapesEl = shapesSvg(this.stageEl);
		this.framesEl = this.stageEl.createDiv({ cls: "lm-layers lm-frames" });
		this.marksEl = this.stageEl.createDiv({ cls: "lm-marks" });
		this.traceSvg = shapesSvg(this.stageEl);
		this.traceSvg.addClass("lm-trace");
		this.traceEl = this.stageEl.createDiv({ cls: "lm-marks lm-trace-points" });
		this.drawMarks();
		this.overlays.drawOverlays();
		this.register(onMeasuringChange(() => this.measuringChanged()));
		img.addEventListener("load", () => this.pictureLoaded(img));
		img.addEventListener("error", () => {
			root.remove();
			this.showNotice(`The picture "${file.path}" can't be shown. Is it a picture file Obsidian can open?`, true);
			this.markReady();
		});

		this.input.listen();
		this.overlays.listenToOverlays();
	}

	/**
	 * Puts the toolbar where the setting says: over the picture, or in a strip above or
	 * below it, outside the box and its border. The pointer's position goes with it.
	 */
	placeToolbar(): void {
		if (!this.rootEl) return;
		const place = currentToolbarPlace();
		const over = place === "over";
		this.rootEl.toggleClass("lm-has-strip", !over);
		if (over) {
			this.areaEl.append(this.toolbar.toolbarEl, this.readoutEl);
			this.stripEl?.remove();
			this.stripEl = null;
		} else {
			this.stripEl ??= this.rootEl.createDiv({ cls: "lm-strip" });
			this.stripEl.append(this.readoutEl, this.toolbar.toolbarEl);
			if (place === "above") this.boxEl.before(this.stripEl);
			else this.boxEl.after(this.stripEl);
		}
		this.sizeToNote();
	}

	/**
	 * Sizes a scene in a note. With `view-size`, from that: a width in pixels
	 * keeps the box's shape, shrinking for a narrower note; a share of the note's width
	 * keeps its height. Without, it takes the picture's shape: as wide as the note, and
	 * no taller than the pane it's in, then narrower; before the picture loads, from the
	 * block's recorded size.
	 */
	sizeToNote(): void {
		if (!this.sized || !this.rootEl) return;
		const { viewSize } = this.options.scene;
		const picture = this.picture ?? this.options.scene.size;
		if (!viewSize && (!picture?.width || !picture.height)) return;
		const width = this.containerEl.clientWidth;
		if (!width) return;
		const pane = this.containerEl.closest<HTMLElement>(".cm-scroller, .markdown-preview-view");
		const height = (pane?.clientHeight || this.containerEl.win.innerHeight) - PANE_MARGIN;
		// What the box adds around the picture's area: its border, a matte, a toolbar strip.
		const strip = this.stripEl?.offsetHeight ?? 0;
		const around = this.areaEl.offsetWidth ? { width: this.rootEl.offsetWidth - this.areaEl.offsetWidth, height: this.rootEl.offsetHeight - this.areaEl.offsetHeight } : { width: 2, height: 2 + strip };
		const key = `${picture?.width}x${picture?.height} ${width}x${height} ${around.width}x${around.height}`;
		if (key === this.fittedFrom) return;
		this.fittedFrom = key;
		const size = viewSize ? setSize(viewSize, { width, height }) : fittedSize(picture as Size, { width, height }, around);
		this.rootEl.setCssProps({
			"--lm-viewer-height": `${size.height}px`,
			"--lm-viewer-width": size.width === null ? "100%" : `${size.width}px`,
		});
	}

	private pictureLoaded(img: HTMLImageElement): void {
		this.picture = { width: img.naturalWidth, height: img.naturalHeight };
		this.sizeToNote();
		this.stageEl.setCssProps({ "--lm-picture-width": `${this.picture.width}px`, "--lm-picture-height": `${this.picture.height}px` });
		const recorded = this.options.scene.size;
		if (recorded && (recorded.width !== this.picture.width || recorded.height !== this.picture.height)) {
			this.sizeWarning = `The picture is ${this.picture.width} x ${this.picture.height}, but the scene was made for ${recorded.width} x ${recorded.height}, so its landmarks may sit in the wrong places.`;
		}
		this.drawLayers();
		const start = this.options.camera;
		if (start) {
			this.moved = true;
			this.apply(start);
		} else {
			this.fitPicture();
			if (this.options.start) this.startAt(this.options.start);
		}
		// Hidden until now, so it never shows at full size before it's fitted.
		this.stageEl.addClass("is-ready");
		if (this.options.start?.study && !start) this.startStudy(this.options.start.study);
		else if (this.options.start?.tour && !start) this.startTour(this.options.start.tour);
		const compare = this.options.start?.compare ?? this.options.scene.compare;
		if (compare && !this.options.editing) this.comparing.startCompare(compare);
		this.fog.resumeFog();
		this.markReady();
	}

	private showNotice(text: string, error: boolean): void {
		this.noticeEl.setText(text);
		this.noticeEl.toggleClass("lm-viewer-notice-error", error);
	}

	/** Hides resolved landmarks, or shows them, as the scene sidebar has it for this scene. */
	applyReview(): void {
		this.rootEl?.toggleClass("is-hiding-resolved", !this.options.editing && this.sceneIndex !== null && hidesResolved(this.options.sourcePath, this.sceneIndex));
	}

	/** Opens the tour panel: on a tour by name, or the list of them. */
	startTour(name?: string): void {
		if (this.options.editing || !this.areaEl) return;
		this.measure.stopMeasuring();
		this.popup.closePopup();
		if (this.studyPanel?.open) this.studyPanel.close();
		if (this.fog.fogPanel?.open) this.fog.fogPanel.close();
		this.tourPanel ??= new TourPanel({
			parent: this.areaEl,
			scene: () => this.options.scene,
			notes: () => this.notes(),
			visit: (ref, zoom) => this.visitStop(ref, zoom),
			openNote: (path, newTab) => void this.options.app.workspace.openLinkText(path, this.options.sourcePath, newTab),
		});
		this.tourPanel.show(name);
	}

	/** Glides to a tour's stop, at its zoom, and rings it; null ends the tour. */
	private visitStop(ref: LandmarkRef | null, zoom: number | null): void {
		this.tourRef = ref;
		setActive(this.tourButton, this.tourPanel?.open ?? false);
		this.markTourStop();
		const landmark = ref ? this.landmark(ref) : null;
		if (!landmark || !this.picture) return;
		const at = anchorOf(landmark.shape);
		const z = zoom ?? this.camera.zoom;
		const view = this.view();
		this.moved = true;
		this.glide({ x: view.width / 2 - at.x * z, y: view.height / 2 - at.y * z, zoom: z });
	}

	private markTourStop(): void {
		if (!this.stageEl) return;
		this.stageEl.querySelectorAll(".is-tour-stop").forEach((el) => el.classList.remove("is-tour-stop"));
		if (!this.tourRef) return;
		const key = refKey(this.tourRef);
		this.stageEl.querySelectorAll(`.lm-mark[data-key="${key}"], .lm-shape[data-key="${key}"]`).forEach((el) => el.classList.add("is-tour-stop"));
	}

	/** Moves the camera smoothly, or at once for those who'd rather less motion. */
	private glide(target: Camera): void {
		const win = this.rootEl.win;
		this.stopGlide();
		const from = { ...this.camera };
		// No frames come while the window is in the background: then it moves at once.
		if (win.document.hidden || win.matchMedia("(prefers-reduced-motion: reduce)").matches) return this.apply(target);
		const started = win.performance.now();
		const ms = 450;
		const frame = (now: number): void => {
			const t = Math.min(1, (now - started) / ms);
			const e = 1 - Math.pow(1 - t, 3);
			// The zoom eases on a log scale, so zooming in and out feel alike.
			const zoom = from.zoom * Math.pow(target.zoom / from.zoom, e);
			// What's at the view's middle travels in a straight line, whatever the zoom does.
			const view = this.view();
			const mid = (c: Camera): Point => ({ x: (view.width / 2 - c.x) / c.zoom, y: (view.height / 2 - c.y) / c.zoom });
			const [a, b] = [mid(from), mid(target)];
			const at = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
			this.apply({ x: view.width / 2 - at.x * zoom, y: view.height / 2 - at.y * zoom, zoom });
			this.glideFrame = t < 1 ? win.requestAnimationFrame(frame) : null;
		};
		this.glideFrame = win.requestAnimationFrame(frame);
	}

	stopGlide(): void {
		if (this.glideFrame !== null) this.rootEl.win.cancelAnimationFrame(this.glideFrame);
		this.glideFrame = null;
	}

	/** Opens study mode's panel, with a way of studying chosen if one is given. */
	startStudy(mode?: StudyMode): void {
		if (this.options.editing || !this.areaEl) return;
		this.measure.stopMeasuring();
		this.popup.closePopup();
		if (this.tourPanel?.open) this.tourPanel.close();
		if (this.fog.fogPanel?.open) this.fog.fogPanel.close();
		this.studyPanel ??= new StudyPanel({
			parent: this.areaEl,
			scene: () => this.options.scene,
			notes: () => this.notes(),
			show: (looks) => this.showStudy(looks),
			near: () => 20 / this.camera.zoom,
			reveal: (ref) => this.bringIntoView(ref),
		});
		this.studyPanel.show(mode);
	}

	/** Draws landmarks as studying wants them, or as usual again. */
	private showStudy(looks: Map<string, StudyLook> | null): void {
		this.studyLooks = looks;
		this.rootEl.toggleClass("is-studying", looks !== null);
		setActive(this.studyButton, looks !== null);
		this.applyStudyLooks();
	}

	private applyStudyLooks(): void {
		if (!this.stageEl) return;
		const kinds: StudyLook[] = ["hidden", "asked", "revealed", "right", "wrong"];
		this.stageEl.querySelectorAll<HTMLElement | SVGElement>(".lm-mark, .lm-shape").forEach((el) => {
			const look = this.studyLooks?.get(el.getAttribute("data-key") ?? "");
			for (const kind of kinds) el.classList.toggle(`is-study-${kind}`, look === kind);
		});
	}

	/** Pans just enough to bring a landmark into view, if it isn't. */
	private bringIntoView(ref: LandmarkRef): void {
		const landmark = this.landmark(ref);
		if (!landmark || !this.picture) return;
		const at = toScreen(this.camera, anchorOf(landmark.shape));
		const view = this.view();
		const margin = 40;
		if (at.x >= margin && at.y >= margin && at.x <= view.width - margin && at.y <= view.height - margin) return;
		this.moved = true;
		this.apply({ ...this.camera, x: this.camera.x + view.width / 2 - at.x, y: this.camera.y + view.height / 2 - at.y });
	}

	/**
	 * Hides the layers and landmarks whose zoom range leaves out the zoom shown. A
	 * landmark goes with its layer. In the editor they're faded instead, to stay editable.
	 */
	private applyZoomRanges(force = false): void {
		if (!this.stageEl || !this.marksEl) return;
		const zoom = this.camera.zoom;
		if (!force && zoom === this.zoomShown) return;
		this.zoomShown = zoom;
		const { scene } = this.options;
		const cls = this.options.editing ? "is-zoom-out" : "is-zoom-hidden";
		const layerOut = new Set(scene.layers.filter((l) => !inZoomRange(l.zoom, zoom)).map((l) => l.name));
		for (const parent of [this.layersEl, this.framesEl, this.comparing.compareEl]) {
			parent?.querySelectorAll<HTMLElement | SVGElement>("[data-layer]").forEach((el) => {
				el.classList.toggle(cls, layerOut.has(el.getAttribute("data-layer") ?? ""));
			});
		}
		// One pass over the marks and shapes, not a search for each landmark: scenes can have thousands.
		const out = new Set<string>();
		for (const { ref, landmark } of shownLandmarks(scene, this.notes())) {
			if (layerOut.has(landmark.layer) || !inZoomRange(landmark.zoom, zoom)) out.add(refKey(ref));
		}
		this.stageEl.querySelectorAll<HTMLElement | SVGElement>(".lm-mark[data-key], .lm-shape[data-key]").forEach((el) => {
			el.classList.toggle(cls, out.has(el.getAttribute("data-key") ?? ""));
		});
	}

	/** Clicks measure from now on: a line, a path, an area or a radius. */
	startMeasuring(kind: MeasureKind): void {
		this.measure.startMeasuring(kind);
	}

	/** Back to clicking landmarks, with what was measured cleared. */
	stopMeasuring(): void {
		this.measure.stopMeasuring();
	}

	/** Calibrating, in the editor: the next two clicks draw a line along something of known length. */
	calibrate(done: (from: Point, to: Point) => void, stopped: () => void): void {
		this.measure.calibrate(done, stopped);
	}

	/** Shows the line the scene was calibrated from, or none. */
	showCalibration(calibration: Calibration | null): void {
		this.measure.showCalibration(calibration);
	}

	/** Shows a picture overlay at a turn while it's being set, before the note is written. */
	previewOverlayTurn(name: string, degrees: number): void {
		this.overlays.previewOverlayTurn(name, degrees);
	}

	/** Whether this viewer shows that scene, outside the editor. */
	showing(path: string, index: number): boolean {
		return !this.options.editing && this.options.sourcePath === path && this.sceneIndex === index && this.rootEl?.isConnected === true;
	}

	/**
	 * Brings a landmark into view at the zoom shown, gliding to center it unless it's
	 * already well in view, with the viewer scrolled into sight in its note and the
	 * landmark's popup open.
	 */
	focusLandmark(ref: LandmarkRef): void {
		const landmark = this.landmark(ref);
		if (!landmark || !this.picture) return;
		const at = anchorOf(landmark.shape);
		const view = this.view();
		const { zoom } = this.camera;
		// Already well in view, the map stays put; otherwise it glides there, not jumps.
		const screen = { x: this.camera.x + at.x * zoom, y: this.camera.y + at.y * zoom };
		const margin = { x: view.width * 0.15, y: view.height * 0.15 };
		const inView = screen.x >= margin.x && screen.x <= view.width - margin.x && screen.y >= margin.y && screen.y <= view.height - margin.y;
		if (!inView) {
			this.moved = true;
			this.glide({ x: view.width / 2 - at.x * zoom, y: view.height / 2 - at.y * zoom, zoom });
		}
		this.rootEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
		this.popup.openPopup(ref);
	}

	/**
	 * A window's start: at its zoom, centered on its landmark, which stays lit, or on
	 * the picture's middle. Without a zoom, the fitted one.
	 */
	private startAt(start: ViewerStart): void {
		if (!this.picture) return;
		const landmark = start.focus ? this.landmark(start.focus) : null;
		const at = landmark ? anchorOf(landmark.shape) : { x: this.picture.width / 2, y: this.picture.height / 2 };
		const view = this.view();
		const zoom = start.zoom ?? (start.closeUp && landmark ? closeUpZoom(landmark.shape, landmark.zoom, this.camera.zoom, view) : this.camera.zoom);
		this.moved = start.zoom !== null || landmark !== null;
		this.apply({ x: view.width / 2 - at.x * zoom, y: view.height / 2 - at.y * zoom, zoom });
		if (start.focus && landmark) this.markFocus();
	}

	/** Draws the layers again now, as while a grid is being lined up or a drawing changes. */
	refreshLayers(): void {
		this.drawLayers();
		this.measure.drawTracing();
	}

	/** The picture's size, once it's loaded. */
	pictureSize(): Size | null {
		return this.picture ? { ...this.picture } : null;
	}

	/** Drops a shape half drawn, as when the drawing tool changes. */
	stopSketch(): void {
		this.sketch.sketchPress = null;
		this.sketch.sketchPath = null;
		this.measure.drawTracing();
	}

	/**
	 * Shows a grid's two line-up handles, or none: dragging one says where it was let
	 * go, and where it is on the way. See grid.ts, lineUpHandles.
	 */
	showGridHandles(handles: { origin: Point; next: Point } | null, moved: ((which: GridHandle, at: Point, done: boolean) => void) | null = null): void {
		if (!this.stageEl) return;
		this.gridHandleMoved = moved;
		if (!handles) {
			this.gridHandlesEl?.remove();
			this.gridHandlesEl = null;
			return;
		}
		this.gridHandlesEl ??= this.stageEl.createDiv({ cls: "lm-marks lm-grid-handles" });
		for (const which of ["origin", "next"] as const) {
			let el = this.gridHandlesEl.querySelector<HTMLElement>(`[data-grid-handle="${which}"]`);
			if (!el) {
				el = this.gridHandlesEl.createDiv({
					cls: `lm-handle lm-grid-handle is-${which}`,
					attr: {
						"data-grid-handle": which,
						"aria-label": which === "origin" ? "Drag to line the grid up" : "Drag to the next cell to size the grid",
					},
				});
			}
			placeMark(el, handles[which]);
		}
	}

	/** Draws the layers again, and says what couldn't be drawn. */
	drawLayers(): void {
		if (!this.picture || !this.layersEl) return;
		const { app, sourcePath } = this.options;
		const scene = this.fog.withFogShown(this.options.scene);
		this.drawnLayers = layersKey(this.options.scene);
		const units = measuring().units;
		const fogOf = (layer: Layer): FogShown => this.fog.fogShown(layer);
		this.fog.fogMasks.clear();
		let problems: string[];
		const compare = this.comparing.compare;
		if (compare) {
			// Each side draws the layers it shows; the right side's go over the left's, clipped at the divider.
			// A view's side has its own settings: from the scene as written, not as shown now.
			const base = unviewed(this.options.scene);
			const left = { ...scene, layers: sideLayers(scene, compare.left, compare.right, base) };
			const right = { ...scene, layers: sideLayers(scene, compare.right, compare.left, base) };
			problems = drawLayers(this.layersEl, this.framesEl, left, this.picture, app, sourcePath, units, this.options.drawingSvg, fogOf, this.fog.fogMasks);
			if (!this.comparing.clipEls) {
				// Each side in a box that hides what's past the divider.
				const left = createDiv({ cls: "lm-compare-clip is-left" });
				const right = createDiv({ cls: "lm-compare-clip is-right" });
				this.layersEl.insertAdjacentElement("beforebegin", left);
				left.insertAdjacentElement("afterend", right);
				left.appendChild(this.layersEl);
				this.comparing.compareEl = right.createDiv({ cls: "lm-layers lm-compare-side" });
				this.comparing.clipEls = { left, right };
			}
			// Frames are the same on both sides: the left side's are the ones shown.
			const more = drawLayers(this.comparing.compareEl as HTMLElement, createDiv(), right, this.picture, app, sourcePath, units, this.options.drawingSvg, fogOf, this.fog.fogMasks);
			problems = [...new Set([...problems, ...more])];
		} else {
			if (this.comparing.clipEls) {
				this.comparing.clipEls.left.insertAdjacentElement("beforebegin", this.layersEl);
				this.comparing.clipEls.left.remove();
				this.comparing.clipEls.right.remove();
				this.comparing.clipEls = null;
				this.comparing.compareEl = null;
			}
			problems = drawLayers(this.layersEl, this.framesEl, scene, this.picture, app, sourcePath, units, this.options.drawingSvg, fogOf, this.fog.fogMasks);
		}
		this.layersEl.toggleClass("lm-compare-side", compare !== null);
		this.comparing.clipCompare();
		this.applyZoomRanges(true);
		const notes = [this.sizeWarning, this.comparing.compareProblem, ...problems].filter((n) => n);
		this.showNotice(notes.join(" "), false);
	}

	/** The vault's look with the scene's over it, as custom properties and classes on the viewer. */
	applyLook(): void {
		if (!this.rootEl) return;
		const look = mergeLooks(currentVaultLook(), this.options.scene.look);
		const { props, classes } = lookCss(look);
		this.rootEl.setCssProps(props);
		for (const [cls, on] of Object.entries(classes)) this.rootEl.toggleClass(cls, on);
		// A picture border, as custom properties the box's CSS draws: its own border's
		// space, or an invisible one that wide when it has none.
		const frame = pictureFrameCss(this.boxFrame(look), hasBoxBorder(look));
		this.boxEl.setCssProps({
			"--lm-box-frame-source": frame["border-image-source"],
			"--lm-box-frame-slice": frame["border-image-slice"],
			"--lm-box-frame-width": frame["border-image-width"],
			"--lm-box-frame-repeat": frame["border-image-repeat"],
			"--lm-box-border": frame["border-width"] ? `${frame["border-width"]} solid transparent` : "",
		});
		// A border or matte changes the room around the picture: fit the box again.
		this.fittedFrom = "";
		this.sizeToNote();
	}

	/** The picture drawn as the box's border, or null for none or one not in the vault. */
	private boxFrame(look: Look): PictureFrame | null {
		if (!look.boxPicture) return null;
		const file = findPicture(this.options.app, look.boxPicture, this.options.sourcePath);
		if (!file) return null;
		return {
			url: this.options.app.vault.getResourcePath(file),
			slice: look.boxPictureSlice || undefined,
			width: hasBoxBorder(look) ? `${look.boxBorder}px` : undefined,
			repeat: look.boxPictureRepeat || undefined,
		};
	}

	/** In the editor: draws an overlay as selected, or none. */
	selectOverlay(index: number | null): void {
		this.options.selectedOverlay = index;
		this.overlays.drawOverlays();
	}

	/** Draws the scene's landmarks again: after an edit, or with another selected. */
	showLandmarks(scene: Scene, selected: LandmarkRef | null = null, notes?: SceneNoteList): void {
		this.options.scene = scene;
		this.applyLook();
		this.options.selected = selected;
		if (notes) this.options.notes = notes;
		if (!this.marksEl) return;
		if (layersKey(scene) !== this.drawnLayers) this.drawLayers();
		this.overlays.drawOverlays();
		// A drag under way is the editor's to finish: drawing now would drop the mark from under it.
		if (this.input.press?.drag && this.input.press.moved) return;
		this.drawMarks();
	}

	/** Shows a crosshair while clicking adds a landmark, and drops a tracing for another tool. */
	setTool(tool: CanvasTool): void {
		this.viewportEl?.toggleClass("is-adding", tool !== "select");
		if (this.measure.tracing?.purpose === "add" && this.measure.tracing.kind !== tool) this.measure.stopTracing();
	}

	/** Units or decimals changed in settings: figures are written again. */
	private measuringChanged(): void {
		this.measure.drawTracing();
		this.drawLayers();
		this.drawMarks();
		this.overlays.drawOverlays(true);
		const popup = this.popup.popupRef;
		if (popup && !this.options.editing) {
			this.popup.closePopup();
			this.popup.openPopup(popup);
		}
	}

	drawMarks(): void {
		const { scene, app, sourcePath, editing, selected } = this.options;
		const focused = this.marksEl.contains(this.marksEl.doc.activeElement) ? (this.marksEl.doc.activeElement as HTMLElement).dataset.key : undefined;
		this.marksEl.empty();
		this.shapesEl.empty();
		const shown = shownLandmarks(scene, this.notes());
		// Bigger shapes first, so a smaller one inside another can still be pointed at.
		const size = (shape: LandmarkShape): number => {
			if (shape.kind === "point") return 0;
			const box = bounds(shape.points);
			return box.width * box.height;
		};
		for (const { ref, landmark } of [...shown].sort((a, b) => size(b.landmark.shape) - size(a.landmark.shape))) {
			const road = landmark.shape.kind === "path" && landmark.terrain ? (landmark.width ?? DEFAULT_ROAD_WIDTH) : null;
			const group = drawShape(this.shapesEl, landmark.shape, refKey(ref), road);
			// An area or road without a color of its own takes its terrain's.
			const color = landmark.color || (landmark.terrain ? (findTerrain(measuring().terrains, landmark.terrain)?.color ?? "") : "");
			if (group && color) group.setCssProps({ "--lm-mark-color": color });
			group?.classList.toggle("is-note", ref.kind === "note");
			group?.classList.toggle("is-review-resolved", landmark.status === "resolved");
			group?.classList.toggle("is-selected", editing !== undefined && sameRef(ref, selected));
		}
		for (const { ref, landmark } of shown) {
			const mark = drawMark(this.marksEl, landmark, refKey(ref), app, sourcePath);
			mark.toggleClass("is-note", ref.kind === "note");
			mark.toggleClass("is-selected", editing !== undefined && sameRef(ref, selected));
			mark.toggleClass("is-locked", editing !== undefined && onLockedLayer(scene, landmark));
			if (refKey(ref) === focused) mark.focus({ preventScroll: true });
		}
		const chosen = editing && selected ? shown.find((s) => sameRef(s.ref, selected)) : undefined;
		if (chosen && this.movable(chosen.ref)) this.drawHandles(chosen.ref, chosen.landmark.shape);
		this.light(this.litKey);
		this.markFocus();
		this.markTourStop();
		this.applyReview();
		this.fog.applyFog();
		this.applyStudyLooks();
		this.applyZoomRanges(true);
		const popup = this.popup.popupRef;
		if (popup) {
			if (shown.some((s) => sameRef(s.ref, popup))) this.popup.placePopup();
			else this.popup.closePopup();
		}
		this.popup.markOpen();
	}

	/**
	 * Handles on a selected area's or path's points, to drag, and on the middle of each
	 * side, to drag out a new point.
	 */
	private drawHandles(ref: LandmarkRef, shape: LandmarkShape): void {
		this.marksEl.querySelectorAll(".lm-handle").forEach((el) => el.remove());
		if (shape.kind === "point") return;
		const key = refKey(ref);
		const canRemove = shape.points.length > MIN_POINTS[shape.kind];
		shape.points.forEach((at, index) => {
			const handle = this.marksEl.createDiv({
				cls: "lm-handle",
				attr: { "data-key": key, "data-point": String(index), "aria-hidden": "true" },
			});
			if (canRemove) handle.setAttribute("title", "Drag to move; Alt-click to take it out");
			placeMark(handle, at);
		});
		for (const { after, at } of midpoints(shape)) {
			const handle = this.marksEl.createDiv({
				cls: "lm-handle is-side",
				attr: { "data-key": key, "data-side": String(after), "aria-hidden": "true", title: "Drag to add a point" },
			});
			placeMark(handle, at);
		}
	}

	/** Shows a landmark's new shape while it's dragged, before the editor has it. */
	showShape(ref: LandmarkRef, shape: LandmarkShape): void {
		const key = refKey(ref);
		const mark = this.markEl(ref);
		if (mark) placeMark(mark, anchorOf(shape));
		const group = this.shapesEl.querySelector<SVGGElement>(`.lm-shape[data-key="${key}"]`);
		if (group) reshapeShape(group, shape);
		if (shape.kind === "point") return;
		// The handles move with it; they're drawn again only when a point is added.
		const points = this.marksEl.querySelectorAll<HTMLElement>(".lm-handle:not(.is-side)");
		const sides = this.marksEl.querySelectorAll<HTMLElement>(".lm-handle.is-side");
		const mids = midpoints(shape);
		if (points.length !== shape.points.length || sides.length !== mids.length) return this.drawHandles(ref, shape);
		points.forEach((el, i) => placeMark(el, shape.points[i]));
		sides.forEach((el, i) => placeMark(el, mids[i].at));
	}

	/** Lights up a landmark's mark and shape together, as pointed at or focused: or none. */
	light(key: string | null): void {
		this.litKey = key;
		this.stageEl.querySelectorAll(".is-lit").forEach((el) => el.classList.remove("is-lit"));
		if (!key || !this.marksEl) return;
		this.stageEl.querySelectorAll(`.lm-mark[data-key="${key}"], .lm-shape[data-key="${key}"]`).forEach((el) => el.classList.add("is-lit"));
	}

	/** Marks a window's focused landmark, "you are here", which stays marked while the pointer moves. */
	private markFocus(): void {
		const focus = this.options.start?.focus;
		if (!focus || !this.stageEl) return;
		const key = refKey(focus);
		this.stageEl.querySelectorAll(`.lm-mark[data-key="${key}"], .lm-shape[data-key="${key}"]`).forEach((el) => el.classList.add("is-focus"));
	}

	notes(): SceneNoteList {
		return this.options.notes ?? [];
	}

	/** How far a route goes through each terrain on this scene, block and note landmarks alike. */
	terrainOf(points: Point[]): TerrainPart[] {
		return routeTerrain(points, this.terrainRegions());
	}

	terrainRegions(): TerrainRegion[] {
		const notes = this.notes().filter((n): n is NonNullable<typeof n> => n !== null);
		return terrainRegions([...this.options.scene.landmarks, ...notes]);
	}

	landmark(ref: LandmarkRef): ReturnType<typeof landmarkAt> {
		return landmarkAt(this.options.scene, this.notes(), ref);
	}

	markEl(ref: LandmarkRef): HTMLElement | null {
		return this.marksEl.querySelector<HTMLElement>(`.lm-mark[data-key="${refKey(ref)}"]`);
	}

	/** Waits for a click on the picture to add a note landmark there, or stops waiting. */
	armAddNote(on: boolean): void {
		this.addingNote = on;
		setActive(this.addNoteButton, on);
		this.rootEl.toggleClass("is-adding", on);
	}

	/** A point on the grid, when the editor snaps to it; kept on the picture. */
	snapped(at: Point): Point {
		const editing = this.options.editing;
		return editing ? onPicture(editing.snap(at), this.picture) : at;
	}

	/** Whether the editor lets this landmark be dragged: not on a locked layer. */
	movable(ref: LandmarkRef): boolean {
		const landmark = this.landmark(ref);
		return this.options.editing !== undefined && !!landmark && !onLockedLayer(this.options.scene, landmark);
	}

	view(): Size {
		return { width: this.viewportEl.clientWidth, height: this.viewportEl.clientHeight };
	}

	/** Shows the camera, kept within limits and with part of the picture in view. */
	apply(camera: Camera): void {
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
		this.applyZoomRanges();
		this.comparing.clipCompare();
		this.fitOverlaysToPicture(view);
		this.overlays.drawScaleBar();
		this.popup.placePopup();
	}

	/** The overlays' place: the part of the view the picture covers, so they stay on the picture. */
	private fitOverlaysToPicture(view: Size): void {
		if (!this.picture || !this.overlaysEl) return;
		const shown = shownPicture(this.camera, this.picture, view);
		const round = (n: number): string => `${Math.round(n)}px`;
		this.overlaysEl.setCssProps({
			"--lm-overlays-top": round(shown.y),
			"--lm-overlays-right": round(view.width - shown.x - shown.width),
			"--lm-overlays-bottom": round(view.height - shown.y - shown.height),
			"--lm-overlays-left": round(shown.x),
		});
		// A new shape for them: each is kept inside it again.
		const shape = `${Math.round(shown.width)}x${Math.round(shown.height)}`;
		if (shape !== this.overlaysShape) {
			this.overlaysShape = shape;
			this.overlays.keepAllInside();
		}
	}

	fitPicture(): void {
		if (!this.picture) return;
		this.moved = false;
		this.apply(fit(this.picture, this.view()));
	}

	zoomTo(zoom: number): void {
		if (!this.picture) return;
		this.moved = true;
		const view = this.view();
		this.apply(zoomAt(this.camera, zoom, { x: view.width / 2, y: view.height / 2 }));
	}

	zoomBy(factor: number, at?: Point): void {
		if (!this.picture) return;
		this.moved = true;
		const view = this.view();
		const limits = zoomLimits(this.picture, view);
		const zoom = clampZoom(this.camera.zoom * factor, limits);
		this.apply(zoomAt(this.camera, zoom, at ?? { x: view.width / 2, y: view.height / 2 }));
	}

	panBy(dx: number, dy: number): void {
		this.moved = true;
		this.apply(pan(this.camera, dx, dy));
	}

	/** A pointer's position within the viewport. */
	local(event: { clientX: number; clientY: number }): Point {
		const box = this.viewportEl.getBoundingClientRect();
		return { x: event.clientX - box.left, y: event.clientY - box.top };
	}
}

