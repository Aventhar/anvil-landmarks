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
 */

import { makeReorderable } from "../kit/ui/reorder";
import { BoxKind, DrawShape, DrawStyle, Drawing, draggedBox, isBoxKind, outline, shapeAt, shapePath, thinned } from "../drawing/model";
import { fittedSize, setSize } from "./fit-size";
import { cellsText, gridCount, gridTerrain, ruleGrid } from "../measure/grid-rules";
import { App, Component, Keymap, MarkdownRenderer, Menu, TAbstractFile, TFile, setIcon } from "obsidian";
import { BlockLandmark, Calibration, Corner, FogContent, Layer, LandmarkShape, Point, ReviewStatus, Scene, Size } from "../scene/types";
import { measuring, onMeasuringChange } from "../measure/current";
import { MeasureKind, figures, figuresText, formatNumber, lengthText, sceneRuler } from "../measure/measure";
import { TravelTime, blockedText, travelText, travelTimes } from "../measure/travel";
import { DEFAULT_ROAD_WIDTH, TerrainPart, TerrainRegion, findTerrain, hasTerrain, routeTerrain, terrainRegions, terrainText } from "../measure/terrain";
import { inZoomRange, normalAngle, readIcon } from "../scene/values";
import { MouseButtons, ToolbarPlace } from "../settings";
import { Look, blankLook, hasBoxBorder, lookCss, mergeLooks } from "../look";
import { PictureFrame, pictureFrameCss } from "../kit/frames";
import { landmarkName } from "../editor/draft";
import { closeUpZoom } from "../landmark-link";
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
import {
	LandmarkRef,
	SceneNoteList,
	landmarkAt,
	linkTarget,
	onLockedLayer,
	onPicture,
	refFromKey,
	refKey,
	sameRef,
	shownLandmarks,
} from "./landmarks";
import { drawCircle, drawFigure, drawIcon, drawMark, drawShape, placeMark, reshapeShape, shapesSvg } from "./marks";
import { MIN_POINTS, anchorOf, bounds, midpoints, midway, pathLength, translated, withPoint, withPointAdded, withPointRemoved } from "./shapes";
import { findPicture } from "./picture";
import { drawLayers } from "./layers";
import { DEFAULT_OVERLAY_WIDTH, DEFAULT_SCALE_BAR_WIDTH, placeFromBox, scaleBar } from "../overlays";
import { StudyLook, StudyPanel } from "../study/study-panel";
import { TourPanel } from "../tour/tour-panel";
import { FogStroke, areaAt, clearedAreas, fogLayers, readFogFile, thinStroke, toggleArea, underFog } from "../fog/fog";
import { FogShown, showStroke } from "../fog/fog-draw";
import { FogPanel, FogSession } from "../fog/fog-panel";
import { STATUS_NAMES, badgeText, toggledStatus } from "../review";
import { unviewed } from "../scene/view-settings";
import { CompareSide, CompareSpec, clampDivider, compareChoices, defaultSides, dividerOnPicture, findSide, sameSide, sideLayers, sideName } from "../compare/compare";
import { StudyMode } from "../scene/types";

/** How tall a scene shows in a note unless its block says. */
export const DEFAULT_HEIGHT = 480;
/** Room left in the pane around a scene sized to its picture, so its edges show. */
const PANE_MARGIN = 48;

/** Where every viewer's toolbar sits: the setting, shared by all of them. */
let toolbarPlace: ToolbarPlace = "over";
/** The viewers on screen, so a change of the setting moves their toolbars at once. */
const liveViewers = new Set<SceneViewer>();

/**
 * The viewers showing a scene, for the scene sidebar to measure on and find landmarks
 * in: those in notes and tabs, not the editor's canvas.
 */
export function viewersOf(path: string, index: number): SceneViewer[] {
	return [...liveViewers].filter((v) => v.showing(path, index));
}

/** Sets where toolbars sit, and moves the toolbars of the viewers already showing. */
export function setToolbarPlace(place: ToolbarPlace): void {
	if (place === toolbarPlace) return;
	toolbarPlace = place;
	for (const viewer of liveViewers) viewer.placeToolbar();
}

/** What the wheel and the other mouse buttons do: the settings, shared by every viewer. */
let mouse: MouseButtons = { wheel: "modifier", middleButton: "pan", rightButton: "none" };

export function setMouseButtons(buttons: MouseButtons): void {
	mouse = { wheel: buttons.wheel, middleButton: buttons.middleButton, rightButton: buttons.rightButton };
}

/** How landmarks look in every scene: the setting, which a scene's own look changes. */
let vaultLook: Look = blankLook();

/** The vault's look, as settings have it. */
export const currentVaultLook = (): Look => vaultLook;

/** Sets the vault's look, and redraws the look of the viewers already showing. */
export function setLook(look: Look): void {
	vaultLook = { ...look };
	for (const viewer of liveViewers) viewer.applyLook();
}

/** One step of the zoom buttons and keys. */
const STEP = 1.25;
/** How far, in screen pixels, a press moves before it's a drag rather than a click. */
const DRAG_START = 4;
/** How near, in screen pixels, a click on an area's first corner closes it. */
const CLOSE_NEAR = 10;

/** What clicking the canvas does in the editor. */
export type CanvasTool = "select" | "point" | "area" | "path" | "draw";

/** What drawing does on a drawing layer: pick shapes to move, or draw one of a kind. */
export type SketchTool = "pick" | "path" | "freehand" | "text" | BoxKind;

/**
 * Drawing on the editor's selected drawing layer. Points cross between the picture and
 * the drawing, which a layer can place and size on the picture as it likes.
 */
export interface SketchHost {
	/** The drawing tool picked, or null when the canvas isn't drawing. */
	tool(): SketchTool | null;
	drawing(): Drawing | null;
	toDrawing(p: Point): Point;
	fromDrawing(p: Point): Point;
	/** How new shapes are drawn. */
	style(): DrawStyle;
	/** The shape picked, by index, or null. */
	selected(): number | null;
	select(index: number | null): void;
	add(shape: DrawShape): void;
	/** The picked shape moved by (dx, dy) in the drawing, so far; `done` when let go. */
	move(index: number, dx: number, dy: number, done: boolean): void;
	/** A click with the text tool: asks for the words, then adds them there (in the drawing). */
	placeText(at: Point): void;
}

/** What the scene editor does with the canvas. */
export interface ViewerEditing {
	/** What clicking the picture does: select, add a point there, or trace an area or path. */
	tool(): CanvasTool;
	/** A landmark clicked, or null for the picture itself. */
	select(ref: LandmarkRef | null): void;
	/** A landmark dragged or nudged to a new place, or one of its points moved, added or taken out. */
	reshape(ref: LandmarkRef, shape: LandmarkShape): void;
	/** A point added where the picture was clicked, or an area or path finished tracing. */
	add(shape: LandmarkShape): void;
	/** Delete or Backspace on a landmark. */
	remove(ref: LandmarkRef): void;
	/** Where a point put down lands: on the grid, when snapping is on, or where it is. */
	snap(at: Point): Point;
	/** Drawing on a drawing layer, when the editor offers it. */
	sketch?: SketchHost;
}

/** Which of a grid's line-up handles: its origin, or the next cell along. */
export type GridHandle = "origin" | "next";

/** What part of a landmark a press is on: all of it, one of its points, or the middle of a side. */
type Part = { kind: "whole" } | { kind: "point"; index: number } | { kind: "side"; after: number };

/** A press on the scene, until it's let go: a click, a pan, or a landmark dragged. */
interface Press {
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

/**
 * Something being traced, point by point: an area or path to add in the editor, a
 * measurement, or the line a scene is calibrated from. Its points so far, and where
 * the pointer is.
 */
interface Tracing {
	kind: MeasureKind;
	purpose: "add" | "measure" | "calibrate";
	points: Point[];
	pointer: Point | null;
}

/** The fewest points each kind of tracing takes; a ruler and a radius take exactly two. */
const TRACE_POINTS: Record<MeasureKind, number> = { area: MIN_POINTS.area, path: MIN_POINTS.path, ruler: 2, radius: 2 };

const MEASURES: Array<{ kind: MeasureKind; icon: string; title: string }> = [
	{ kind: "ruler", icon: "ruler", title: "A straight line" },
	{ kind: "path", icon: "spline", title: "A path, point by point" },
	{ kind: "area", icon: "pentagon", title: "An area" },
	{ kind: "radius", icon: "circle-dot", title: "A radius, from a center" },
];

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
	/** Shown as a toolbar button when given: opens the scene sidebar on this scene. */
	sidebar?: () => void;
	/** Resolves and reopens landmarks from their popup; left out, the popup only shows the status. */
	setStatus?: SetStatus;
	/** Copies a link to a landmark, from its popup; left out, the popup has no Copy link. */
	copyLink?: (ref: LandmarkRef, landmark: BlockLandmark) => void;
	/** In a scene's own tab: fog can be cleared here, written by this. */
	fog?: FogHost;
	/** In a note: the fog button opens the scene's tab to clear fog there. */
	clearFogInTab?: () => void;
	/**
	 * Shown as a toolbar button when given: the next click on the picture makes a note
	 * landmark there (in a Bases view), called with the point on the picture.
	 */
	addNote?: (at: Point) => void;
	/**
	 * Outside the editor, given: note landmarks can be dragged to a new place, which
	 * this writes to the note. Areas and paths move whole; landmarks on locked layers stay.
	 */
	moveNote?: (note: string, shape: LandmarkShape, place: number) => void;
	/** In the scene editor: landmarks are selected and dragged rather than opened. */
	editing?: ViewerEditing;
	/** The landmark selected in the editor, drawn as selected. */
	selected?: LandmarkRef | null;
	/** The notes on this scene: note landmarks, drawn with the block's own. */
	notes?: SceneNoteList;
	/** In the editor: a drawing layer's file shown as the editor has it, unsaved, as SVG; null to show the file. */
	drawingSvg?: (file: string) => string | null;
	/**
	 * An overlay was dragged to a new place, or, in the editor, pressed to select it.
	 * Outside the editor, given where the scene can be changed, unlocked overlays can be dragged.
	 */
	overlayMoved?: (index: number, place: { corner: Corner; offset: Point } | null) => void;
	/** An overlay stretched by its handle to a new width, in screen pixels: in the editor, or where overlays can be moved. */
	overlayStretched?: (index: number, width: number) => void;
	/** A picture overlay turned by its handle, in degrees clockwise: in the editor, or where overlays can be moved. */
	overlayTurned?: (index: number, turned: number) => void;
	/** In the editor: the overlay selected, by index, drawn as selected. */
	selectedOverlay?: number | null;
	/** How a window starts, when there's no camera to keep: see window.ts. */
	start?: ViewerStart;
}

/** Where a window onto a scene starts looking. */
export interface ViewerStart {
	/** Centered on, and lit up. */
	focus: LandmarkRef | null;
	/** 1 is 100%; null fits the picture. */
	zoom: number | null;
	/** Opens study mode, this way. */
	study: StudyMode | null;
	/** Opens on a tour, by name. */
	tour?: string | null;
	/** Opens compared, two sides by name; left out, the scene's own `compare:`. */
	compare?: CompareSpec | null;
	/** Without a zoom, zooms in on the landmark focused, as a link to it does. */
	closeUp?: boolean;
}

/** Scenes hiding their resolved landmarks, by note path and scene: set from the sidebar, for this session. */
const hidingResolved = new Set<string>();
const sceneKey = (path: string, index: number): string => `${index}:${path}`;

export function hidesResolved(path: string, index: number): boolean {
	return hidingResolved.has(sceneKey(path, index));
}

/** Hides or shows a scene's resolved landmarks, in every viewer showing it. */
export function setHideResolved(path: string, index: number, hide: boolean): void {
	if (hide) hidingResolved.add(sceneKey(path, index));
	else hidingResolved.delete(sceneKey(path, index));
	for (const viewer of viewersOf(path, index)) viewer.applyReview();
}

/**
 * Fog being cleared, by scene: kept while the scene is drawn again after each change,
 * so the panel stays open, with what can be undone.
 */
const fogSessions = new Map<string, FogSession>();
const fogUndo = new Map<string, FogSnapshot[]>();
const FOG_UNDO_LIMIT = 30;

/** A fog layer as it was before a change, to undo it. */
interface FogSnapshot {
	layer: string;
	cleared: string[];
	strokes: FogStroke[];
}

/** Opens the fog panel on a scene: in the tabs showing it now, and in the next one drawn. */
export function clearFogIn(path: string, index: number): void {
	const key = sceneKey(path, index);
	if (!fogSessions.has(key)) fogSessions.set(key, { layer: "", tool: "areas", brush: 60 });
	for (const viewer of viewersOf(path, index)) viewer.resumeFog();
}

/** Writes fog changes where they're kept: the block's fog layer, and its strokes file. */
export interface FogHost {
	change(layer: string, edit: (content: FogContent) => void): Promise<void>;
	saveStrokes(layer: string, strokes: FogStroke[], size: Size): Promise<void>;
}

/** Changes a landmark's review status where it's written: its scene block, or its note. */
export type SetStatus = (ref: LandmarkRef, landmark: BlockLandmark, status: ReviewStatus) => void;

/** What the layers are drawn from, to tell when they need drawing again. */
const layersKey = (scene: Scene): string => JSON.stringify([scene.layers, scene.scale]);
/** What the overlays are drawn from. */
const overlaysKey = (scene: Scene, selected: number | null | undefined): string => JSON.stringify([scene.overlays, scene.scale, scene.units, selected]);

export class SceneViewer extends Component {
	/** Study mode's panel, made when first opened; outside the editor only. */
	private studyPanel: StudyPanel | null = null;
	/** A press drawing a shape, or moving a picked one, in picture pixels: until it's let go. */
	private sketchPress: { id: number; kind: "move" | "freehand" | "box"; from: Point; to: Point; points: Point[]; index: number; even: boolean } | null = null;
	/** A path being drawn point by point, in picture pixels, and the pointer's place for the line on to it. */
	private sketchPath: { points: Point[]; pointer: Point | null } | null = null;
	/** How studying wants each landmark drawn, by ref key, or null when not studying. */
	private studyLooks: Map<string, StudyLook> | null = null;
	private studyButton: HTMLElement | null = null;
	private tourPanel: TourPanel | null = null;
	/** Before / after: the two sides, and the divider's place as a share of the view's width. */
	private compare: { left: CompareSide; right: CompareSide; at: number } | null = null;
	/** The right side's layers, over the left's (which are the usual layers). */
	private compareEl: HTMLElement | null = null;
	/** The boxes each side is clipped in: the left side's holds the usual layers while comparing. */
	private clipEls: { left: HTMLElement; right: HTMLElement } | null = null;
	private compareBarEl: HTMLElement | null = null;
	private dividerEl: HTMLElement | null = null;
	private compareButton: HTMLElement | null = null;
	/** Why a comparison asked for couldn't open, said with the layers' problems. */
	private compareProblem = "";
	private tourButton: HTMLElement | null = null;
	private fogButton: HTMLElement | null = null;
	private fogPanel: FogPanel | null = null;
	/** Fog strokes read from their files, by the file's path; a layer without a file yet, by "layer:" and its name. */
	private fogStrokes = new Map<string, FogStroke[]>();
	private fogReading = new Set<string>();
	/** Each fog layer's mask as last drawn, by layer name, to brush into. */
	private fogMasks = new Map<string, SVGMaskElement>();
	private fogPress: { id: number; layer: string; stroke: FogStroke; path: SVGPathElement | null } | null = null;
	private fogSaving: Promise<void> = Promise.resolve();
	/** The tour's stop shown now, ringed. */
	private tourRef: LandmarkRef | null = null;
	/** The camera move under way, to stop when another starts or the picture is grabbed. */
	private glideFrame: number | null = null;

	/** The zoom layers and landmarks were last shown or hidden for, to do it again only when it changes. */
	private zoomShown: number | null = null;

	/** Which scene block in its note this viewer shows, from 0, once that's known. */
	sceneIndex: number | null = null;

	private rootEl!: HTMLElement;
	/** The picture's area: the viewport, and over it the popup, and the toolbar when it's over the picture. */
	private areaEl!: HTMLElement;
	private toolbarEl!: HTMLElement;
	/** The strip above or below the picture, when the toolbar is in one. */
	private stripEl: HTMLElement | null = null;
	/** The box the picture shows in, with the look's border, matte and picture frame; a toolbar strip sits outside it. */
	private boxEl!: HTMLElement;
	private viewportEl!: HTMLElement;
	private stageEl!: HTMLElement;
	private marksEl!: HTMLElement;
	private shapesEl!: SVGSVGElement;
	/** Image, drawing and grid layers, between the picture and the shapes. */
	private layersEl!: HTMLElement;
	/** Frame layers, over the shapes and under the marks. */
	private framesEl!: HTMLElement;
	/** Overlays, over the view and fixed to it. */
	private overlaysEl!: HTMLElement;
	/** The overlays last drawn, to draw them again only when they change. */
	private drawnOverlays = "";
	/** The scale bar, drawn again as the zoom changes. */
	private scaleBarEl: HTMLElement | null = null;
	/** A selected grid layer's line-up handles, and who's told when they're dragged. */
	private gridHandlesEl: HTMLElement | null = null;
	private gridHandleMoved: ((which: GridHandle, at: Point, done: boolean) => void) | null = null;
	/** The picture's size warning, shown under the scene with what the layers couldn't draw. */
	private sizeWarning = "";
	/** The layers last drawn, to draw them again only when they change. */
	private drawnLayers = "";
	/** What's being traced: its outline, and its points. */
	private traceSvg!: SVGSVGElement;
	private traceEl!: HTMLElement;
	private tracing: Tracing | null = null;
	/** What clicking measures, while measuring; null when it doesn't. */
	private measureKind: MeasureKind | null = null;
	/** The last thing measured, shown until it's cleared or the next is begun. */
	private measured: { kind: MeasureKind; points: Point[] } | null = null;
	/** The unit measurements are shown in here, picked on the spot, or "" for the scene's. */
	private measureUnit = "";
	private measureButton: HTMLElement | null = null;
	private measurePanelEl: HTMLElement | null = null;
	/** The line the scene was calibrated from, shown in the editor to check it. */
	private calibration: Calibration | null = null;
	/** Called with the line drawn to calibrate from, while calibrating. */
	private calibrated: ((from: Point, to: Point) => void) | null = null;
	/** Called when calibrating stops without a line. */
	private calibrationStopped: (() => void) | null = null;
	/** The landmark lit up as pointed at or focused, by key. */
	private litKey: string | null = null;
	private popupEl: HTMLElement | null = null;
	/** The landmark whose popup is open. */
	private popupRef: LandmarkRef | null = null;
	/** What the popup's note preview is drawn under, so it's cleared with the popup. */
	private popupChild: Component | null = null;
	private press: Press | null = null;
	/** When a point was last added, so the double-click that follows doesn't zoom. */
	private addedAt = 0;
	private zoomEl!: HTMLElement;
	private readoutEl!: HTMLElement;
	private noticeEl!: HTMLElement;

	private picture: Size | null = null;
	private markReady: () => void = () => {};
	/** Settled once the picture is drawn and fitted, or can't be: printing waits for it. */
	readonly ready = new Promise<void>((resolve) => (this.markReady = resolve));
	private camera: Camera = { x: 0, y: 0, zoom: 1 };
	/** Whether the user has moved the view since it was fitted, so a resize refits only if not. */
	private moved = false;
	/** Waiting for a click to add a note landmark (in a Bases view). */
	private addingNote = false;
	private addNoteButton: HTMLElement | null = null;
	/** In a note: sized from its view size or its picture's shape, following the note's size. */
	private sized = false;
	/** What the last fitting was worked from, to skip fitting again for nothing. */
	private fittedFrom = "";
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
		this.drawToolbar(this.areaEl);
		root.toggleClass("lm-viewer-editing", this.options.editing !== undefined);
		// A layer's file made or changed (a drawing saved, a picture replaced): draw it again.
		const layerFileChanged = (file: TAbstractFile): void => {
			if (!(file instanceof TFile) || !this.picture) return;
			const { scene, app, sourcePath } = this.options;
			const uses = scene.layers.filter((l) => "file" in l.content && l.content.file && findPicture(app, l.content.file, sourcePath) === file);
			if (uses.some((l) => l.content.kind === "fog")) this.readFog(file);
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
		this.drawOverlays();
		this.register(onMeasuringChange(() => this.measuringChanged()));
		img.addEventListener("load", () => this.pictureLoaded(img));
		img.addEventListener("error", () => {
			root.remove();
			this.showNotice(`The picture "${file.path}" can't be shown. Is it an image?`, true);
			this.markReady();
		});

		this.listen();
		this.listenToOverlays();
	}

	/**
	 * Puts the toolbar where the setting says: over the picture, or in a strip above or
	 * below it, outside the box and its border. The pointer's position goes with it.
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
			if (toolbarPlace === "above") this.boxEl.before(this.stripEl);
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
	private sizeToNote(): void {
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

	private drawToolbar(parent: HTMLElement): void {
		const bar = (this.toolbarEl = parent.createDiv({ cls: "lm-toolbar" }));
		const button = (icon: string, label: string, action: () => void): HTMLElement => {
			const el = bar.createEl("button", { cls: "lm-tool clickable-icon", attr: { "aria-label": label } });
			// Its id for the order the person drags the buttons into.
			el.dataset.anvilItem = icon;
			setIcon(el, icon);
			el.addEventListener("click", action);
			return el;
		};
		button("zoom-out", "Zoom out", () => this.zoomBy(1 / STEP));
		this.zoomEl = bar.createEl("button", { cls: "lm-tool lm-zoom", text: "100%", attr: { "aria-label": "Show at 100%" } });
		this.zoomEl.dataset.anvilItem = "zoom-level";
		this.zoomEl.addEventListener("click", () => this.zoomTo(1));
		button("zoom-in", "Zoom in", () => this.zoomBy(STEP));
		button("maximize", "Fit the whole picture", () => this.fitPicture());
		this.measureButton = button("ruler", "Measure", () => this.measureMenu());
		if (!this.options.editing) {
			this.studyButton = button("graduation-cap", "Study: test yourself on the landmarks", () => {
				if (this.studyPanel?.open) this.studyPanel.close();
				else this.startStudy();
			});
			if (compareChoices(this.options.scene).length > 1) {
				this.compareButton = button("columns-2", "Compare: a divider between two layers or views", () => {
					if (this.compare) this.stopCompare();
					else this.startCompare();
				});
			}
			if (this.options.scene.tours.length) {
				this.tourButton = button("route", "Take a tour of the scene", () => {
					if (this.tourPanel?.open) this.tourPanel.close();
					else this.startTour();
				});
			}
			const { fog, clearFogInTab } = this.options;
			if (fogLayers(this.options.scene).length && (fog || clearFogInTab)) {
				this.fogButton = button("cloud-fog", fog ? "Clear fog" : "Clear fog, in the scene's own tab", () => {
					if (!fog) clearFogInTab?.();
					else if (this.fogPanel?.open) this.fogPanel.close();
					else this.startFog();
				});
			}
		}
		if (this.options.addNote) {
			this.addNoteButton = button("map-pin-plus", "Add a landmark note: then click where it goes", () => this.armAddNote(!this.addingNote));
		}
		if (this.options.sidebar) button("panel-right", "Scene sidebar: views, layers and landmarks", this.options.sidebar);
		if (this.options.edit) button("pencil", "Edit scene", this.options.edit);
		if (this.options.openInTab) button("external-link", "Open in its own tab", this.options.openInTab);
		// In the order the person dragged them into, the same on every scene.
		makeReorderable(this.options.app, bar, "anvil-landmarks.scene-toolbar");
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
		if (compare && !this.options.editing) this.startCompare(compare);
		this.resumeFog();
		this.markReady();
	}

	private showNotice(text: string, error: boolean): void {
		this.noticeEl.setText(text);
		this.noticeEl.toggleClass("lm-viewer-notice-error", error);
	}

	/**
	 * Before / after: two sides with a divider between, dragged across the scene. Sides
	 * asked for by name that the scene doesn't have are said, and the first two choices
	 * used instead.
	 */
	startCompare(asked?: CompareSpec): void {
		if (this.options.editing || !this.areaEl) return;
		const { scene } = this.options;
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
		this.compareButton?.addClass("is-active");
		this.drawLayers();
	}

	stopCompare(): void {
		this.compare = null;
		this.compareProblem = "";
		this.compareBarEl?.remove();
		this.compareBarEl = null;
		this.dividerEl?.remove();
		this.dividerEl = null;
		this.compareButton?.removeClass("is-active");
		this.drawLayers();
	}

	/** The divider, and the bar choosing each side, over the picture. */
	private drawCompareControls(): void {
		const compare = this.compare;
		if (!compare) return;
		const { scene } = this.options;
		const choices = compareChoices(scene);

		this.compareBarEl?.remove();
		const bar = (this.compareBarEl = this.areaEl.createDiv({ cls: "lm-compare-bar", attr: { role: "group", "aria-label": "Compare" } }));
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
				this.drawLayers();
			});
		};
		pick("left");
		const swap = bar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "Swap the sides" } });
		setIcon(swap, "arrow-left-right");
		swap.addEventListener("click", () => {
			if (!this.compare) return;
			[this.compare.left, this.compare.right] = [this.compare.right, this.compare.left];
			this.drawCompareControls();
			this.drawLayers();
		});
		pick("right");
		const close = bar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "Stop comparing" } });
		setIcon(close, "x");
		close.addEventListener("click", () => this.stopCompare());

		if (this.dividerEl) return;
		const divider = (this.dividerEl = this.areaEl.createDiv({ cls: "lm-compare-divider" }));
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
			const rect = this.viewportEl.getBoundingClientRect();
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
	private clipCompare(): void {
		if (!this.stageEl) return;
		const compare = this.compare;
		if (!compare || !this.picture) {
			this.stageEl.setCssProps({ "--lm-compare-x": "" });
			return;
		}
		const view = this.view();
		const x = Math.min(this.picture.width, Math.max(0, dividerOnPicture(compare.at, view.width, this.camera)));
		this.stageEl.setCssProps({ "--lm-compare-x": `${x}px` });
		this.dividerEl?.setCssProps({ "--lm-compare-at": `${compare.at * 100}%` });
		this.dividerEl?.querySelector(".lm-compare-handle")?.setAttribute("aria-valuenow", String(Math.round(compare.at * 100)));
	}

	// ------------------------------------------------------------------------- fog --

	private fogKey(): string | null {
		return this.sceneIndex === null ? null : sceneKey(this.options.sourcePath, this.sceneIndex);
	}

	/** Where a fog layer's strokes are kept: its file's path, or its name before it has one. */
	private fogStrokesKey(layer: Layer & { content: FogContent }): string {
		const file = layer.content.file ? findPicture(this.options.app, layer.content.file, this.options.sourcePath) : null;
		return file ? file.path : `layer:${layer.name}`;
	}

	/** A fog layer's strokes, read from its file the first time. */
	private strokesOf(layer: Layer & { content: FogContent }): FogStroke[] {
		const key = this.fogStrokesKey(layer);
		const known = this.fogStrokes.get(key);
		if (known) return known;
		const file = key.startsWith("layer:") ? null : this.options.app.vault.getFileByPath(key);
		if (file) this.readFog(file);
		return [];
	}

	/** Reads a fog file's strokes, then draws the fog and the landmarks again. */
	private readFog(file: TFile): void {
		if (this.fogReading.has(file.path)) return;
		this.fogReading.add(file.path);
		void this.options.app.vault
			.cachedRead(file)
			.then((text) => {
				this.fogStrokes.set(file.path, readFogFile(text));
				this.drawLayers();
				this.applyFog();
			})
			.finally(() => this.fogReading.delete(file.path));
	}

	private fogShown(layer: Layer): FogShown {
		if (layer.content.kind !== "fog") return { areas: [], strokes: [] };
		const fog = { ...layer, content: layer.content };
		return { areas: clearedAreas(this.options.scene, this.notes(), fog.content.cleared), strokes: this.strokesOf(fog) };
	}

	/** The scene as drawn: the fog layer being cleared shows even when the view hides it. */
	private withFogShown(scene: Scene): Scene {
		const target = this.fogPanel?.open ? this.fogTarget()?.name : undefined;
		if (!target) return scene;
		return { ...scene, layers: scene.layers.map((l) => (l.name === target && l.hidden ? { ...l, hidden: false } : l)) };
	}

	/** The fog layer the panel is clearing. */
	private fogTarget(): (Layer & { content: FogContent }) | null {
		const layers = fogLayers(this.options.scene);
		return layers.find((l) => l.name === this.fogPanel?.session.layer) ?? layers[0] ?? null;
	}

	/**
	 * Hides the landmarks under fog: those whose pin is under a fog layer shown. While
	 * fog is being cleared they show, faintly. Not in the editor, where all are worked on.
	 */
	private applyFog(): void {
		if (!this.marksEl) return;
		const clearing = this.fogPanel?.open ?? false;
		this.rootEl?.toggleClass("is-fog-editing", clearing);
		this.viewportEl?.toggleClass("is-fog-brushing", clearing && this.fogPanel?.session.tool !== "areas");
		const target = clearing ? this.fogTarget()?.name : undefined;
		const layers = this.options.editing ? [] : fogLayers(this.options.scene).filter((l) => !l.hidden || l.name === target);
		const notes = this.notes();
		const fogs = layers.map((l) => ({ areas: clearedAreas(this.options.scene, notes, l.content.cleared), strokes: this.strokesOf(l) }));
		const fogged = new Set<string>();
		if (fogs.length) {
			for (const { ref, landmark } of shownLandmarks(this.options.scene, notes)) {
				const at = anchorOf(landmark.shape);
				if (fogs.some((f) => underFog(at, f.areas, f.strokes))) fogged.add(refKey(ref));
			}
		}
		for (const el of [...Array.from(this.marksEl.children), ...Array.from(this.shapesEl.children)]) {
			const key = el.getAttribute("data-key");
			el.classList.toggle("is-fogged", key !== null && fogged.has(key));
		}
	}

	/** Opens the fog panel, or opens it again after the scene was drawn again with it open. */
	startFog(): void {
		const key = this.fogKey();
		if (!key || !this.options.fog || this.options.editing || !this.areaEl) return;
		if (!fogSessions.has(key)) fogSessions.set(key, { layer: "", tool: "areas", brush: 60 });
		this.resumeFog();
	}

	/** Opens the panel if fog is being cleared on this scene: in a tab, once the picture is in. */
	resumeFog(): void {
		const key = this.fogKey();
		const session = key ? fogSessions.get(key) : undefined;
		if (!key || !session || !this.options.fog || this.options.editing || !this.picture || this.fogPanel?.open) return;
		const layers = fogLayers(this.options.scene);
		if (!layers.length) return;
		this.stopMeasuring();
		this.closePopup();
		if (this.studyPanel?.open) this.studyPanel.close();
		if (this.tourPanel?.open) this.tourPanel.close();
		if (!layers.some((l) => l.name === session.layer)) session.layer = layers[0].name;
		this.fogPanel = new FogPanel(
			{
				parent: this.areaEl,
				layers: () => fogLayers(this.options.scene),
				changed: (next) => {
					fogSessions.set(key, next);
					this.drawLayers();
					this.applyFog();
				},
				canUndo: () => (fogUndo.get(key)?.length ?? 0) > 0,
				undo: () => void this.undoFog(),
				coverAll: () => void this.coverAllFog(),
				closed: () => {
					fogSessions.delete(key);
					this.fogPanel = null;
					this.fogButton?.removeClass("is-active");
					this.drawLayers();
					this.applyFog();
				},
			},
			{ ...session }
		);
		this.fogPanel.show();
		this.fogButton?.addClass("is-active");
		this.drawLayers();
		this.applyFog();
	}

	/** Keeps a fog layer as it is now, to undo the change about to be made. */
	private rememberFog(layer: Layer & { content: FogContent }): void {
		const key = this.fogKey();
		if (!key) return;
		const list = fogUndo.get(key) ?? [];
		list.push({ layer: layer.name, cleared: [...layer.content.cleared], strokes: [...this.strokesOf(layer)] });
		if (list.length > FOG_UNDO_LIMIT) list.shift();
		fogUndo.set(key, list);
	}

	/** Saves a fog layer's strokes, one save after another, and shows them now. */
	private saveFogStrokes(layer: Layer & { content: FogContent }, strokes: FogStroke[]): void {
		const host = this.options.fog;
		const picture = this.picture;
		if (!host || !picture) return;
		this.fogStrokes.set(this.fogStrokesKey(layer), strokes);
		this.drawLayers();
		this.applyFog();
		this.fogPanel?.draw();
		this.fogSaving = this.fogSaving.then(() => host.saveStrokes(layer.name, strokes, picture)).catch(() => undefined);
	}

	/** Clears the area clicked, or covers it again if it's clear. */
	private clearArea(at: Point): void {
		const layer = this.fogTarget();
		const host = this.options.fog;
		if (!layer || !host) return;
		const notes = this.notes();
		const areas = shownLandmarks(this.options.scene, notes).flatMap(({ ref, landmark }) => (landmark.shape.kind === "area" ? [{ ref, points: landmark.shape.points }] : []));
		const ref = areaAt(at, areas);
		if (!ref) return;
		this.rememberFog(layer);
		const cleared = toggleArea(this.options.scene, notes, layer.content.cleared, ref);
		// Shown now; the scene is drawn again when the note is written.
		layer.content.cleared = cleared;
		this.drawLayers();
		this.applyFog();
		this.fogPanel?.draw();
		void host.change(layer.name, (content) => (content.cleared = cleared));
	}

	private fogDown(event: PointerEvent, start: Point): boolean {
		const panel = this.fogPanel;
		if (!panel?.open || panel.session.tool === "areas" || !this.picture || event.button !== 0) return false;
		const layer = this.fogTarget();
		if (!layer) return false;
		const stroke: FogStroke = { mode: panel.session.tool, width: panel.session.brush / this.camera.zoom, points: [toPicture(this.camera, start)] };
		const mask = this.fogMasks.get(layer.name);
		this.fogPress = { id: event.pointerId, layer: layer.name, stroke, path: mask ? showStroke(mask, stroke, null) : null };
		return true;
	}

	private fogMove(point: Point): void {
		const press = this.fogPress;
		if (!press) return;
		const at = toPicture(this.camera, point);
		const last = press.stroke.points[press.stroke.points.length - 1];
		if (Math.hypot(at.x - last.x, at.y - last.y) < press.stroke.width / 8) return;
		press.stroke.points.push(at);
		const mask = this.fogMasks.get(press.layer);
		if (mask) press.path = showStroke(mask, press.stroke, press.path);
	}

	private fogUp(commit: boolean): void {
		const press = this.fogPress;
		this.fogPress = null;
		const layer = fogLayers(this.options.scene).find((l) => l.name === press?.layer);
		if (!press || !layer || !commit) {
			this.drawLayers();
			return;
		}
		const stroke = { ...press.stroke, points: thinStroke(press.stroke.points, press.stroke.width / 8) };
		this.rememberFog(layer);
		this.saveFogStrokes(layer, [...this.strokesOf(layer), stroke]);
	}

	private async undoFog(): Promise<void> {
		const key = this.fogKey();
		const host = this.options.fog;
		const last = key ? fogUndo.get(key)?.pop() : undefined;
		const layer = last ? fogLayers(this.options.scene).find((l) => l.name === last.layer) : undefined;
		if (!last || !layer || !host) return;
		if (JSON.stringify(this.strokesOf(layer)) !== JSON.stringify(last.strokes)) this.saveFogStrokes(layer, last.strokes);
		if (JSON.stringify(layer.content.cleared) !== JSON.stringify(last.cleared)) {
			layer.content.cleared = last.cleared;
			this.drawLayers();
			this.applyFog();
			await this.fogSaving;
			await host.change(layer.name, (content) => (content.cleared = last.cleared));
		}
		this.fogPanel?.draw();
	}

	/** Fog back over everything: no areas cleared, no strokes. Undo brings it back. */
	private async coverAllFog(): Promise<void> {
		const layer = this.fogTarget();
		const host = this.options.fog;
		if (!layer || !host) return;
		this.rememberFog(layer);
		if (this.strokesOf(layer).length) this.saveFogStrokes(layer, []);
		if (layer.content.cleared.length) {
			layer.content.cleared = [];
			this.drawLayers();
			this.applyFog();
			await this.fogSaving;
			await host.change(layer.name, (content) => (content.cleared = []));
		}
		this.fogPanel?.draw();
	}

	/** Hides resolved landmarks, or shows them, as the scene sidebar has it for this scene. */
	applyReview(): void {
		this.rootEl?.toggleClass("is-hiding-resolved", !this.options.editing && this.sceneIndex !== null && hidesResolved(this.options.sourcePath, this.sceneIndex));
	}

	/** Opens the tour panel: on a tour by name, or the list of them. */
	startTour(name?: string): void {
		if (this.options.editing || !this.areaEl) return;
		this.stopMeasuring();
		this.closePopup();
		if (this.studyPanel?.open) this.studyPanel.close();
		if (this.fogPanel?.open) this.fogPanel.close();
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
		this.tourButton?.toggleClass("is-active", this.tourPanel?.open ?? false);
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

	private stopGlide(): void {
		if (this.glideFrame !== null) this.rootEl.win.cancelAnimationFrame(this.glideFrame);
		this.glideFrame = null;
	}

	/** Opens study mode's panel, with a way of studying chosen if one is given. */
	startStudy(mode?: StudyMode): void {
		if (this.options.editing || !this.areaEl) return;
		this.stopMeasuring();
		this.closePopup();
		if (this.tourPanel?.open) this.tourPanel.close();
		if (this.fogPanel?.open) this.fogPanel.close();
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
		this.studyButton?.toggleClass("is-active", looks !== null);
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
		for (const parent of [this.layersEl, this.framesEl, this.compareEl]) {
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

	/**
	 * Draws the overlays again when they've changed: each picture and the scale bar at
	 * its corner. In the editor they can be dragged to a new place.
	 */
	private drawOverlays(force = false): void {
		if (!this.overlaysEl) return;
		const { scene, app, sourcePath, editing, selectedOverlay } = this.options;
		const key = overlaysKey(scene, selectedOverlay);
		if (!force && key === this.drawnOverlays) return;
		this.drawnOverlays = key;
		this.overlaysEl.empty();
		this.scaleBarEl = null;
		this.overlaysEl.toggleClass("is-editing", editing !== undefined);
		// Outside the editor, an unlocked overlay can be dragged where the scene can be changed.
		const movable = editing === undefined && this.options.overlayMoved !== undefined;
		scene.overlays.forEach((overlay, index) => {
			if (overlay.hidden) return;
			const [vertical, horizontal] = overlay.corner.split(" ");
			const el = this.overlaysEl.createDiv({ cls: `lm-overlay is-${vertical} is-${horizontal}`, attr: { "data-overlay": String(index) } });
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
				el.setCssProps({ "--lm-overlay-width": `${overlay.width ?? DEFAULT_OVERLAY_WIDTH}px`, "--lm-overlay-turn": `${overlay.turned ?? 0}deg` });
				el.createEl("img", { cls: "lm-overlay-image", attr: { src: app.vault.getResourcePath(file), alt: overlay.name, draggable: "false" } });
				this.addStretchHandle(el, overlay.locked);
				if (this.options.overlayTurned && !overlay.locked) {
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
	}

	/** The scale bar at this zoom: a round length that fits, in the scene's unit. */
	private drawScaleBar(): void {
		const el = this.scaleBarEl;
		if (!el) return;
		el.empty();
		const ruler = sceneRuler(this.options.scene, measuring().units);
		const bar = ruler.scaled && this.picture ? scaleBar(ruler.perPixel, this.camera.zoom, Number(el.dataset.width)) : null;
		el.toggleClass("is-empty", !bar);
		if (!bar) {
			if (this.options.editing) el.setText(ruler.scaled ? "" : "Scale bar: the scene needs a scale");
			return;
		}
		el.createDiv({ cls: "lm-scale-bar-line" }).setCssProps({ "--lm-scale-bar-width": `${bar.width}px` });
		el.createDiv({ cls: "lm-scale-bar-text", text: `${formatNumber(bar.amount, "auto")} ${ruler.written}` });
		this.addStretchHandle(el, el.dataset.locked === "true");
	}

	/**
	 * In the editor: a handle on an overlay's far side, away from its corner, to stretch
	 * it. A picture's handle is at its edge; the scale bar's marks the longest it can
	 * grow, and the bar shows the longest round length within it as it's dragged.
	 */
	private addStretchHandle(el: HTMLElement, locked: boolean): void {
		if (!this.options.overlayStretched || locked) return;
		el.createDiv({ cls: "lm-overlay-stretch", attr: { "aria-label": "Drag to stretch", "data-tooltip-position": "top" } });
	}

	/** In the editor: dragging an overlay to a new place, kept from the nearest corner. */
	private listenToOverlays(): void {
		let drag: { el: HTMLElement; index: number; pointer: number; from: Point; box: DOMRect; moved: boolean } | null = null;
		let stretch: { el: HTMLElement; index: number; pointer: number; from: number; width: number; sign: number; bar: boolean } | null = null;
		let turn: { el: HTMLElement; index: number; pointer: number; middle: Point; from: number; turned: number } | null = null;
		this.registerDomEvent(this.overlaysEl, "pointerdown", (event: PointerEvent) => {
			if (!this.options.overlayMoved || event.button !== 0) return;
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
				// Anchored on the right, it grows leftward: dragging left stretches it.
				stretch = { el, index: Number(el.dataset.overlay), pointer: event.pointerId, from: event.clientX, width, sign: el.hasClass("is-right") ? -1 : 1, bar };
				el.addClass("is-stretching");
				capture();
				return;
			}
			drag = { el, index: Number(el.dataset.overlay), pointer: event.pointerId, from: { x: event.clientX, y: event.clientY }, box: el.getBoundingClientRect(), moved: false };
			try {
				el.setPointerCapture(event.pointerId);
			} catch {
				// Nothing to do.
			}
		});
		const stretchedTo = (event: PointerEvent): number => {
			if (!stretch) return 0;
			const area = this.overlaysEl.clientWidth || 2000;
			return Math.round(Math.min(area, Math.max(stretch.bar ? 40 : 16, stretch.width + stretch.sign * (event.clientX - stretch.from))));
		};
		// Turned as the pointer goes round its middle; with Shift, in steps of 15°.
		const turnedTo = (event: PointerEvent): number => {
			if (!turn) return 0;
			const now = (Math.atan2(event.clientY - turn.middle.y, event.clientX - turn.middle.x) * 180) / Math.PI;
			const degrees = turn.turned + now - turn.from;
			return normalAngle(event.shiftKey ? Math.round(degrees / 15) * 15 : Math.round(degrees));
		};
		this.registerDomEvent(this.overlaysEl, "pointermove", (event: PointerEvent) => {
			if (turn && event.pointerId === turn.pointer) {
				turn.el.setCssProps({ "--lm-overlay-turn": `${turnedTo(event)}deg` });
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
			const dx = event.clientX - drag.from.x;
			const dy = event.clientY - drag.from.y;
			if (!drag.moved && Math.hypot(dx, dy) < DRAG_START) return;
			drag.moved = true;
			drag.el.addClass("is-dragging");
			drag.el.setCssProps({ "--lm-overlay-drag-x": `${dx}px`, "--lm-overlay-drag-y": `${dy}px` });
		});
		const release = (event: PointerEvent): void => {
			if (turn && event.pointerId === turn.pointer) {
				const { el, index } = turn;
				const turned = turnedTo(event);
				turn = null;
				el.removeClass("is-turning");
				if (event.type === "pointerup") {
					if (!this.options.editing) {
						// Left at its new turn while the note is written.
						const overlay = this.options.scene.overlays[index];
						if (overlay) overlay.turned = turned;
						this.drawOverlays(true);
					}
					this.options.overlayTurned?.(index, turned);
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
					if (!this.options.editing) {
						// Left at its new size while the note is written.
						const overlay = this.options.scene.overlays[index];
						if (overlay) overlay.width = width;
						this.drawOverlays(true);
					}
					this.options.overlayStretched?.(index, width);
				} else this.drawOverlays(true);
				return;
			}
			if (!drag || event.pointerId !== drag.pointer) return;
			const { el, index, moved, box, from } = drag;
			drag = null;
			el.removeClass("is-dragging");
			el.setCssProps({ "--lm-overlay-drag-x": "0px", "--lm-overlay-drag-y": "0px" });
			if (event.type !== "pointerup") return;
			if (!moved) {
				if (this.options.editing) this.options.overlayMoved?.(index, null);
				return;
			}
			const area = this.overlaysEl.getBoundingClientRect();
			const x = box.left - area.left + (event.clientX - from.x);
			const y = box.top - area.top + (event.clientY - from.y);
			const place = placeFromBox({ x, y, width: box.width, height: box.height }, { width: area.width, height: area.height });
			if (!this.options.editing) {
				// Left where it was dropped while the note is written; the editor redraws its own.
				const overlay = this.options.scene.overlays[index];
				if (overlay) {
					overlay.corner = place.corner;
					overlay.offset = place.offset;
				}
				this.drawOverlays(true);
			}
			this.options.overlayMoved?.(index, place);
		};
		this.registerDomEvent(this.overlaysEl, "pointerup", release);
		this.registerDomEvent(this.overlaysEl, "pointercancel", release);
	}

	/** Shows a picture overlay at a turn while it's being set, before the note is written. */
	previewOverlayTurn(name: string, degrees: number): void {
		const index = this.options.scene.overlays.findIndex((o) => o.name === name);
		const el = this.overlaysEl?.querySelector<HTMLElement>(`.lm-overlay[data-overlay="${index}"]`);
		el?.setCssProps({ "--lm-overlay-turn": `${degrees}deg` });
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
		this.openPopup(ref);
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
		this.drawTracing();
	}

	/** The picture's size, once it's loaded. */
	pictureSize(): Size | null {
		return this.picture ? { ...this.picture } : null;
	}

	/** Drops a shape half drawn, as when the drawing tool changes. */
	stopSketch(): void {
		this.sketchPress = null;
		this.sketchPath = null;
		this.drawTracing();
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
	private drawLayers(): void {
		if (!this.picture || !this.layersEl) return;
		const { app, sourcePath } = this.options;
		const scene = this.withFogShown(this.options.scene);
		this.drawnLayers = layersKey(this.options.scene);
		const units = measuring().units;
		const fogOf = (layer: Layer): FogShown => this.fogShown(layer);
		this.fogMasks.clear();
		let problems: string[];
		const compare = this.compare;
		if (compare) {
			// Each side draws the layers it shows; the right side's go over the left's, clipped at the divider.
			// A view's side has its own settings: from the scene as written, not as shown now.
			const base = unviewed(this.options.scene);
			const left = { ...scene, layers: sideLayers(scene, compare.left, compare.right, base) };
			const right = { ...scene, layers: sideLayers(scene, compare.right, compare.left, base) };
			problems = drawLayers(this.layersEl, this.framesEl, left, this.picture, app, sourcePath, units, this.options.drawingSvg, fogOf, this.fogMasks);
			if (!this.clipEls) {
				// Each side in a box that hides what's past the divider.
				const left = createDiv({ cls: "lm-compare-clip is-left" });
				const right = createDiv({ cls: "lm-compare-clip is-right" });
				this.layersEl.insertAdjacentElement("beforebegin", left);
				left.insertAdjacentElement("afterend", right);
				left.appendChild(this.layersEl);
				this.compareEl = right.createDiv({ cls: "lm-layers lm-compare-side" });
				this.clipEls = { left, right };
			}
			// Frames are the same on both sides: the left side's are the ones shown.
			const more = drawLayers(this.compareEl as HTMLElement, createDiv(), right, this.picture, app, sourcePath, units, this.options.drawingSvg, fogOf, this.fogMasks);
			problems = [...new Set([...problems, ...more])];
		} else {
			if (this.clipEls) {
				this.clipEls.left.insertAdjacentElement("beforebegin", this.layersEl);
				this.clipEls.left.remove();
				this.clipEls.right.remove();
				this.clipEls = null;
				this.compareEl = null;
			}
			problems = drawLayers(this.layersEl, this.framesEl, scene, this.picture, app, sourcePath, units, this.options.drawingSvg, fogOf, this.fogMasks);
		}
		this.layersEl.toggleClass("lm-compare-side", compare !== null);
		this.clipCompare();
		this.applyZoomRanges(true);
		const notes = [this.sizeWarning, this.compareProblem, ...problems].filter((n) => n);
		this.showNotice(notes.join(" "), false);
	}

	/** The vault's look with the scene's over it, as custom properties and classes on the viewer. */
	applyLook(): void {
		if (!this.rootEl) return;
		const look = mergeLooks(vaultLook, this.options.scene.look);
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
		this.drawOverlays();
	}

	/** Draws the scene's landmarks again: after an edit, or with another selected. */
	showLandmarks(scene: Scene, selected: LandmarkRef | null = null, notes?: SceneNoteList): void {
		this.options.scene = scene;
		this.applyLook();
		this.options.selected = selected;
		if (notes) this.options.notes = notes;
		if (!this.marksEl) return;
		if (layersKey(scene) !== this.drawnLayers) this.drawLayers();
		this.drawOverlays();
		// A drag under way is the editor's to finish: drawing now would drop the mark from under it.
		if (this.press?.drag && this.press.moved) return;
		this.drawMarks();
	}

	/** Shows a crosshair while clicking adds a landmark, and drops a tracing for another tool. */
	setTool(tool: CanvasTool): void {
		this.viewportEl?.toggleClass("is-adding", tool !== "select");
		if (this.tracing?.purpose === "add" && this.tracing.kind !== tool) this.stopTracing();
	}

	/** The menu of things to measure, and a way to stop. */
	private measureMenu(): void {
		const menu = new Menu();
		for (const { kind, icon, title } of MEASURES) {
			menu.addItem((item) =>
				item
					.setTitle(title)
					.setIcon(icon)
					.setChecked(this.measureKind === kind)
					.onClick(() => this.startMeasuring(kind))
			);
		}
		if (this.measureKind || this.measured) {
			menu.addSeparator();
			menu.addItem((item) => item.setTitle("Stop measuring").setIcon("x").onClick(() => this.stopMeasuring()));
		}
		const box = this.measureButton?.getBoundingClientRect();
		if (box) menu.showAtPosition({ x: box.left, y: box.bottom }, this.rootEl.doc);
		else menu.showAtMouseEvent(new MouseEvent("click"));
	}

	/** Clicks measure from now on: a line, a path, an area or a radius. */
	startMeasuring(kind: MeasureKind): void {
		this.measureKind = kind;
		if (this.tracing && this.tracing.purpose !== "add") this.stopTracing();
		this.measured = null;
		this.measureButton?.addClass("is-active");
		this.viewportEl.addClass("is-measuring");
		this.drawTracing();
		this.viewportEl.focus({ preventScroll: true });
	}

	/** Back to clicking landmarks, with what was measured cleared. */
	stopMeasuring(): void {
		this.measureKind = null;
		this.measured = null;
		if (this.tracing?.purpose === "measure") this.tracing = null;
		this.measureButton?.removeClass("is-active");
		this.viewportEl.removeClass("is-measuring");
		this.drawTracing();
	}

	/**
	 * Calibrating, in the editor: the next two clicks draw a line along something of
	 * known length, handed back to be given its length.
	 */
	calibrate(done: (from: Point, to: Point) => void, stopped: () => void): void {
		this.stopMeasuring();
		this.calibrated = done;
		this.calibrationStopped = stopped;
		this.tracing = { kind: "ruler", purpose: "calibrate", points: [], pointer: null };
		this.viewportEl.addClass("is-measuring");
		this.drawTracing();
		this.viewportEl.focus({ preventScroll: true });
	}

	/** Shows the line the scene was calibrated from, or none. */
	showCalibration(calibration: Calibration | null): void {
		this.calibration = calibration;
		if (this.marksEl) this.drawTracing();
	}

	/** Units or decimals changed in settings: figures are written again. */
	private measuringChanged(): void {
		this.drawTracing();
		this.drawLayers();
		this.drawMarks();
		this.drawOverlays(true);
		const popup = this.popupRef;
		if (popup && !this.options.editing) {
			this.closePopup();
			this.openPopup(popup);
		}
	}

	/** How the scene measures here: its scale, in the unit picked, if any. */
	private ruler(): ReturnType<typeof sceneRuler> {
		return sceneRuler(this.options.scene, measuring().units, this.measureUnit);
	}

	private drawMarks(): void {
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
		this.applyFog();
		this.applyStudyLooks();
		this.applyZoomRanges(true);
		const popup = this.popupRef;
		if (popup) {
			if (shown.some((s) => sameRef(s.ref, popup))) this.placePopup();
			else this.closePopup();
		}
		this.markOpen();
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
	private showShape(ref: LandmarkRef, shape: LandmarkShape): void {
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
	private light(key: string | null): void {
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

	/** Marks the landmark whose popup is open, so its shape stays lit. */
	private markOpen(): void {
		this.stageEl.querySelectorAll(".is-open").forEach((el) => el.classList.remove("is-open"));
		if (!this.popupRef) return;
		const key = refKey(this.popupRef);
		this.stageEl.querySelectorAll(`.lm-mark[data-key="${key}"], .lm-shape[data-key="${key}"]`).forEach((el) => el.classList.add("is-open"));
	}

	private notes(): SceneNoteList {
		return this.options.notes ?? [];
	}

	/** How far a route goes through each terrain on this scene, block and note landmarks alike. */
	private terrainOf(points: Point[]): TerrainPart[] {
		return routeTerrain(points, this.terrainRegions());
	}

	private terrainRegions(): TerrainRegion[] {
		const notes = this.notes().filter((n): n is NonNullable<typeof n> => n !== null);
		return terrainRegions([...this.options.scene.landmarks, ...notes]);
	}

	private landmark(ref: LandmarkRef): ReturnType<typeof landmarkAt> {
		return landmarkAt(this.options.scene, this.notes(), ref);
	}

	private markEl(ref: LandmarkRef): HTMLElement | null {
		return this.marksEl.querySelector<HTMLElement>(`.lm-mark[data-key="${refKey(ref)}"]`);
	}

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

	/** A landmark's popup: its label, other names, and its link. Viewing only. */
	private openPopup(ref: LandmarkRef): void {
		const landmark = this.landmark(ref);
		if (!landmark) return;
		this.closePopup();
		this.popupRef = ref;
		this.markOpen();
		const popup = (this.popupEl = this.areaEl.createDiv({ cls: "lm-popup", attr: { role: "dialog", "aria-label": landmarkName(landmark) } }));
		const head = popup.createDiv({ cls: "lm-popup-head" });
		head.createDiv({ cls: "lm-popup-title", text: landmarkName(landmark) });
		const copyLink = this.options.copyLink;
		if (copyLink && !this.options.editing) {
			const copy = head.createEl("button", { cls: "lm-popup-copy clickable-icon", attr: { "aria-label": "Copy link" } });
			setIcon(copy, "link");
			copy.addEventListener("click", () => copyLink(ref, landmark));
		}
		const close = head.createEl("button", { cls: "lm-popup-close clickable-icon", attr: { "aria-label": "Close" } });
		setIcon(close, "x");
		close.addEventListener("click", () => this.closePopup(true));
		if (landmark.aliases.length) popup.createDiv({ cls: "lm-popup-aliases", text: `Also known as ${landmark.aliases.join(", ")}` });
		const status = landmark.status;
		if (status) {
			const row = popup.createDiv({ cls: `lm-popup-status is-${status}` });
			row.createSpan({ text: `${landmark.number ? `${badgeText(landmark.number)} · ` : ""}${STATUS_NAMES[status].name}` });
			const setStatus = this.options.setStatus;
			if (setStatus && !this.options.editing) {
				const next = toggledStatus(status);
				const b = row.createEl("button", { cls: "lm-popup-status-button" });
				setIcon(b.createSpan(), STATUS_NAMES[status].icon);
				b.createSpan({ text: STATUS_NAMES[status].action });
				b.addEventListener("click", () => {
					this.closePopup(true);
					setStatus(ref, landmark, next);
				});
			}
		}
		const { shape } = landmark;
		if (shape.kind !== "point") {
			const list = figures(shape.kind, shape.points, this.ruler(), measuring().decimals);
			popup.createDiv({ cls: "lm-popup-figures", text: figuresText(shape.kind === "path" ? list.slice(0, 1) : list) });
			const terrain = shape.kind === "path" ? this.terrainOf(shape.points) : [];
			if (hasTerrain(terrain)) {
				popup.createDiv({ cls: "lm-popup-figures lm-popup-terrain", text: terrainText(terrain, measuring().terrains, this.ruler(), measuring().decimals) });
			}
			const travel = shape.kind === "path" ? travelText(travelTimes(pathLength(shape.points), this.options.scene, measuring(), terrain)) : "";
			if (travel) popup.createDiv({ cls: "lm-popup-figures lm-popup-travel", text: travel });
		}
		const note = ref.kind === "note" ? this.options.app.vault.getFileByPath(landmark.link) : null;
		const target = note ? null : linkTarget(landmark.link);
		if (note) {
			const link = popup.createEl("a", { cls: "lm-popup-link internal-link", text: "Open the note", href: note.path });
			link.addEventListener("click", (evt) => {
				evt.preventDefault();
				void this.options.app.workspace.getLeaf(Keymap.isModEvent(evt)).openFile(note);
			});
			void this.previewNote(popup, note);
		} else if (target?.kind === "note") {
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

	/**
	 * A note landmark's popup shows the note itself, below its link, scrolling if it's
	 * long. A note that holds this very scene isn't drawn inside its own popup.
	 */
	private async previewNote(popup: HTMLElement, note: TFile): Promise<void> {
		if (note.path === this.options.sourcePath) return;
		const { app } = this.options;
		const text = await app.vault.cachedRead(note);
		if (this.popupEl !== popup) return;
		const end = app.metadataCache.getFileCache(note)?.frontmatterPosition?.end.offset ?? 0;
		const body = text.slice(end).trim();
		if (!body) return;
		const child = (this.popupChild = this.addChild(new Component()));
		const el = popup.createDiv({ cls: "lm-popup-note markdown-rendered" });
		await MarkdownRenderer.render(app, body, el, note.path, child);
	}

	/** Closes the popup; `refocus` puts focus back on its landmark, as after Esc. */
	private closePopup(refocus = false): void {
		const ref = this.popupRef;
		this.popupEl?.remove();
		this.popupEl = null;
		this.popupRef = null;
		this.markOpen();
		if (this.popupChild) this.removeChild(this.popupChild);
		this.popupChild = null;
		if (refocus && ref) this.markEl(ref)?.focus({ preventScroll: true });
	}

	/** Keeps the popup above its landmark as the view moves. */
	private placePopup(): void {
		const ref = this.popupRef;
		const shape = ref ? this.landmark(ref)?.shape : null;
		if (!this.popupEl || !shape) return;
		const at = toScreen(this.camera, anchorOf(shape));
		this.popupEl.setCssProps({ "--lm-popup-x": `${at.x}px`, "--lm-popup-y": `${at.y}px` });
	}

	/** Waits for a click on the picture to add a note landmark there, or stops waiting. */
	private armAddNote(on: boolean): void {
		this.addingNote = on;
		this.addNoteButton?.toggleClass("is-active", on);
		this.rootEl.toggleClass("is-adding", on);
	}

	/** A click (a press that didn't move) on a landmark, or on the picture. */
	private clicked(ref: LandmarkRef | null, point: Point): void {
		const { editing } = this.options;
		if (this.addingNote && this.picture) {
			const at = toPicture(this.camera, point);
			if (at.x < 0 || at.y < 0 || at.x > this.picture.width || at.y > this.picture.height) return;
			this.armAddNote(false);
			this.options.addNote?.({ x: Math.round(at.x), y: Math.round(at.y) });
			return;
		}
		const measure = this.tracing && this.tracing.purpose !== "add" ? this.tracing : null;
		if (measure || this.measureKind) {
			this.traceAt(measure?.kind ?? this.measureKind ?? "ruler", point, measure?.purpose ?? "measure");
			return;
		}
		if (this.fogPanel?.open && this.fogPanel.session.tool === "areas") {
			this.clearArea(toPicture(this.camera, point));
			return;
		}
		if (this.studyPanel?.clicked(ref, toPicture(this.camera, point))) return;
		if (editing?.tool() === "draw") {
			this.sketchClick(point);
			return;
		}
		if (editing) {
			const tool = editing.tool();
			if (tool === "area" || tool === "path") this.traceAt(tool, point, "add");
			else if (ref) editing.select(ref);
			else if (tool === "point" && this.picture) {
				const at = toPicture(this.camera, point);
				if (at.x < 0 || at.y < 0 || at.x > this.picture.width || at.y > this.picture.height) return;
				this.addedAt = Date.now();
				editing.add({ kind: "point", at: this.snapped(onPicture(at, this.picture)) });
			} else editing.select(null);
			return;
		}
		if (ref && !sameRef(ref, this.popupRef)) this.openPopup(ref);
		else this.closePopup();
	}

	/** A point on the grid, when the editor snaps to it; kept on the picture. */
	private snapped(at: Point): Point {
		const editing = this.options.editing;
		return editing ? onPicture(editing.snap(at), this.picture) : at;
	}

	/** Whether the editor lets this landmark be dragged: not on a locked layer. */
	private movable(ref: LandmarkRef): boolean {
		const landmark = this.landmark(ref);
		return this.options.editing !== undefined && !!landmark && !onLockedLayer(this.options.scene, landmark);
	}

	/** Outside the editor, whether a press on this landmark drags its note to a new place. */
	private movesNote(ref: LandmarkRef | null, part: Part): boolean {
		if (!this.options.moveNote || this.options.editing || !ref || ref.kind !== "note" || part.kind !== "whole") return false;
		if (this.measureKind || this.tracing || this.addingNote || this.studyPanel?.open) return false;
		const landmark = this.landmark(ref);
		return !!landmark && !onLockedLayer(this.options.scene, landmark);
	}

	/**
	 * What a press drags, in the editor: a point landmark wherever it's pressed; an area
	 * or path by a handle, or by itself once it's selected, so pressing on a big area
	 * that isn't selected still pans the view. Nothing while tracing.
	 */
	private drags(ref: LandmarkRef | null, part: Part): boolean {
		const editing = this.options.editing;
		if (!editing || !ref || !this.movable(ref)) return false;
		const tool = editing.tool();
		if (tool === "area" || tool === "path" || tool === "draw" || this.measureKind || this.tracing) return false;
		if (part.kind !== "whole" || this.landmark(ref)?.shape.kind === "point") return true;
		return sameRef(ref, this.options.selected);
	}

	// ------------------------------------------------------------------ drawing

	private sketchHost(): SketchHost | null {
		const sketch = this.options.editing?.sketch;
		return sketch && sketch.tool() && this.options.editing?.tool() === "draw" ? sketch : null;
	}

	/** Picture pixels to a drawing pixel: 1 for a drawing the picture's size. */
	private sketchScale(sketch: SketchHost): number {
		const [a, b] = [sketch.fromDrawing({ x: 0, y: 0 }), sketch.fromDrawing({ x: 1, y: 0 })];
		return Math.hypot(b.x - a.x, b.y - a.y) || 1;
	}

	/**
	 * A press with a drawing tool: picking a shape to move it, or starting a freehand
	 * line or a box shape. False leaves it to the canvas (a pan, or the path tool's click).
	 */
	private sketchDown(event: PointerEvent, point: Point): boolean {
		const sketch = this.sketchHost();
		const tool = sketch?.tool();
		if (!sketch || !tool || tool === "path" || tool === "text" || !this.picture || this.measureKind || this.tracing) return false;
		const at = toPicture(this.camera, point);
		if (tool === "pick") {
			const drawing = sketch.drawing();
			// A few screen pixels' reach, in the drawing's own pixels.
			const reach = 6 / this.camera.zoom / this.sketchScale(sketch);
			const index = drawing ? shapeAt(drawing, sketch.toDrawing(at), reach) : -1;
			sketch.select(index >= 0 ? index : null);
			if (index < 0) return false;
			this.sketchPress = { id: event.pointerId, kind: "move", from: at, to: at, points: [], index, even: false };
			return true;
		}
		if (at.x < 0 || at.y < 0 || at.x > this.picture.width || at.y > this.picture.height) return false;
		const from = tool === "freehand" ? at : this.snapped(onPicture(at, this.picture));
		this.sketchPress = { id: event.pointerId, kind: tool === "freehand" ? "freehand" : "box", from, to: from, points: [from], index: -1, even: event.shiftKey };
		this.drawTracing();
		return true;
	}

	private sketchMove(point: Point, shift: boolean): void {
		const press = this.sketchPress;
		const sketch = this.sketchHost();
		if (!press || !sketch || !this.picture) return;
		const at = toPicture(this.camera, point);
		if (press.kind === "move") {
			const [from, to] = [sketch.toDrawing(press.from), sketch.toDrawing(at)];
			press.to = at;
			sketch.move(press.index, to.x - from.x, to.y - from.y, false);
			return;
		}
		if (press.kind === "freehand") press.points.push(onPicture(at, this.picture));
		else {
			press.to = this.snapped(onPicture(at, this.picture));
			press.even = shift;
		}
		this.drawTracing();
	}

	/** A drawing press let go: the shape drawn, or the picked one put down. Cancelled, nothing changes. */
	private sketchUp(done: boolean): void {
		const press = this.sketchPress;
		const sketch = this.sketchHost();
		this.sketchPress = null;
		if (!press || !sketch) return this.drawTracing();
		const tool = sketch.tool();
		const toDrawing = (p: Point): Point => sketch.toDrawing(p);
		if (press.kind === "move") {
			const [from, to] = [toDrawing(press.from), toDrawing(done ? press.to : press.from)];
			sketch.move(press.index, to.x - from.x, to.y - from.y, true);
			return;
		}
		const style = { ...sketch.style() };
		if (done && press.kind === "freehand" && press.points.length > 1) {
			// Points closer than a screen pixel or two add nothing but size.
			const step = 1.5 / this.camera.zoom / this.sketchScale(sketch);
			sketch.add({ kind: "freehand", points: thinned(press.points.map(toDrawing), step), closed: false, rotation: 0, style });
		} else if (done && press.kind === "box" && tool && isBoxKind(tool)) {
			const corners = draggedBox(press.from, press.to, press.even, tool);
			const size = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y) * this.camera.zoom;
			// A click that hardly moved isn't a shape.
			if (size >= DRAG_START) sketch.add({ kind: tool, points: corners.map(toDrawing), closed: true, rotation: 0, style });
		}
		this.drawTracing();
	}

	/** A click with the path tool: the next point; the first again (with three or more) closes it. */
	private sketchClick(point: Point): void {
		const sketch = this.sketchHost();
		if (!sketch || !this.picture) return;
		const tool = sketch.tool();
		if (tool !== "path" && tool !== "text") {
			if (tool === "pick") sketch.select(null);
			return;
		}
		const at = toPicture(this.camera, point);
		if (at.x < 0 || at.y < 0 || at.x > this.picture.width || at.y > this.picture.height) return;
		if (tool === "text") {
			sketch.placeText(sketch.toDrawing(this.snapped(onPicture(at, this.picture))));
			return;
		}
		const here = this.snapped(onPicture(at, this.picture));
		const path = (this.sketchPath ??= { points: [], pointer: null });
		const near = (p: Point, distance: number): boolean => {
			const screen = toScreen(this.camera, p);
			return Math.hypot(screen.x - point.x, screen.y - point.y) <= distance;
		};
		if (path.points.length >= 3 && near(path.points[0], CLOSE_NEAR)) return this.finishSketchPath(true);
		// The second click of a double-click lands on the point the first one put down.
		if (path.points.length && near(path.points[path.points.length - 1], DRAG_START)) return;
		path.points.push(here);
		this.drawTracing();
	}

	private finishSketchPath(closed: boolean): void {
		const path = this.sketchPath;
		const sketch = this.sketchHost();
		this.sketchPath = null;
		if (path && sketch && path.points.length >= 2) {
			this.addedAt = Date.now();
			sketch.add({ kind: "path", points: path.points.map((p) => sketch.toDrawing(p)), closed, rotation: 0, style: { ...sketch.style() } });
		}
		this.drawTracing();
	}

	/** The picked shape's outline, and the shape being drawn, as it will look. */
	private drawSketch(): void {
		const sketch = this.sketchHost();
		if (!sketch) return;
		const svg = this.traceSvg;
		const scale = this.sketchScale(sketch);
		const add = (shape: DrawShape, cls: string, styled: boolean): void => {
			const d = shapePath(shape);
			if (!d) return;
			const path = svg.createSvg("path", { cls, attr: { d } });
			if (styled) {
				const closed = isBoxKind(shape.kind) || shape.closed;
				path.setAttribute("stroke", shape.style.stroke || "none");
				path.setAttribute("stroke-width", String(shape.style.width * scale));
				path.setAttribute("fill", closed && shape.style.fill ? shape.style.fill : "none");
			}
		};
		const plain = (kind: DrawShape["kind"], points: Point[], closed: boolean): DrawShape => ({ kind, points, closed, rotation: 0, style: sketch.style() });
		const drawing = sketch.drawing();
		const picked = sketch.selected();
		if (drawing && picked !== null && drawing.shapes[picked]) {
			const { points, closed } = outline(drawing.shapes[picked]);
			add(plain("path", points.map((p) => sketch.fromDrawing(p)), closed), "lm-sketch-picked", false);
		}
		const press = this.sketchPress;
		const tool = sketch.tool();
		if (press?.kind === "freehand") add(plain("freehand", press.points, false), "lm-sketch", true);
		else if (press?.kind === "box" && tool && isBoxKind(tool)) add(plain(tool, draggedBox(press.from, press.to, press.even, tool), true), "lm-sketch", true);
		const path = this.sketchPath;
		if (path?.points.length) {
			const points = path.pointer ? [...path.points, path.pointer] : path.points;
			add(plain("path", points, false), "lm-sketch", true);
		}
	}

	/** A dragged landmark let go: the editor reshapes it, or outside it, its note is written. */
	private dropped(ref: LandmarkRef, shape: LandmarkShape): void {
		if (this.options.editing) {
			this.options.editing.reshape(ref, shape);
			return;
		}
		const note = ref.kind === "note" ? this.notes()[ref.index] : undefined;
		if (note) this.options.moveNote?.(note.note, shape, note.place ?? -1);
	}

	/** A dragged landmark's shape with the pointer at `point`. */
	private dragged(press: Press, point: Point): LandmarkShape | null {
		const shape = press.ref ? this.landmark(press.ref)?.shape : null;
		if (!shape) return null;
		const at = this.snapped(onPicture(toPicture(this.camera, point), this.picture));
		const { part } = press;
		if (part.kind === "point") return withPoint(shape, part.index, at);
		if (part.kind === "side") return withPointAdded(shape, part.after, at);
		if (shape.kind === "point") return { kind: "point", at };
		const from = toPicture(this.camera, press.start);
		const to = toPicture(this.camera, point);
		return translated(shape, to.x - from.x, to.y - from.y, this.picture);
	}

	/**
	 * A click while tracing: the first point, the next, or the first again to close an
	 * area. A ruler, a radius and a calibration line finish at their second point.
	 */
	private traceAt(kind: MeasureKind, point: Point, purpose: Tracing["purpose"]): void {
		if (!this.picture) return;
		const at = toPicture(this.camera, point);
		if (at.x < 0 || at.y < 0 || at.x > this.picture.width || at.y > this.picture.height) return;
		const here = this.snapped(onPicture(at, this.picture));
		if (this.tracing && (this.tracing.kind !== kind || this.tracing.purpose !== purpose)) this.tracing = null;
		if (!this.tracing && purpose === "measure") this.measured = null;
		const tracing = (this.tracing ??= { kind, purpose, points: [], pointer: null });
		const near = (p: Point, distance: number): boolean => {
			const screen = toScreen(this.camera, p);
			return Math.hypot(screen.x - point.x, screen.y - point.y) <= distance;
		};
		const { points } = tracing;
		if (kind === "area" && points.length >= MIN_POINTS.area && near(points[0], CLOSE_NEAR)) return this.finishTracing();
		// The second click of a double-click lands on the point the first one put down.
		if (points.length && near(points[points.length - 1], DRAG_START)) return;
		points.push(here);
		if ((kind === "ruler" || kind === "radius") && points.length === 2) return this.finishTracing();
		this.drawTracing();
	}

	/** Finishes what's being traced, if it has enough points: adds it, keeps the measurement, or calibrates from it. */
	private finishTracing(): void {
		const tracing = this.tracing;
		if (!tracing || tracing.points.length < TRACE_POINTS[tracing.kind]) return;
		this.tracing = null;
		this.addedAt = Date.now();
		const { kind, points, purpose } = tracing;
		if (purpose === "measure") {
			this.measured = { kind, points };
		} else if (purpose === "calibrate") {
			const done = this.calibrated;
			this.calibrated = null;
			this.calibrationStopped = null;
			this.viewportEl.removeClass("is-measuring");
			done?.(points[0], points[1]);
		} else if (kind === "area" || kind === "path") {
			this.options.editing?.add({ kind, points });
		}
		this.drawTracing();
	}

	private stopTracing(): void {
		if (this.tracing?.purpose === "calibrate") {
			this.calibrated = null;
			this.viewportEl.removeClass("is-measuring");
			this.calibrationStopped?.();
			this.calibrationStopped = null;
		}
		this.tracing = null;
		this.drawTracing();
	}

	/**
	 * What's being traced, with a line on to the pointer and its figures beside it; what
	 * was last measured, with its panel; and, in the editor, the calibration line.
	 */
	private drawTracing(): void {
		if (!this.traceSvg) return;
		this.traceSvg.empty();
		this.traceEl.empty();
		const tracing = this.tracing;
		this.viewportEl.toggleClass("is-tracing", tracing !== null);
		this.drawSketch();
		const { decimals } = measuring();
		const ruler = this.ruler();
		if (this.calibration && this.options.editing) {
			const { from, to, amount, unit } = this.calibration;
			drawShape(this.traceSvg, { kind: "path", points: [from, to] }, "")?.classList.add("is-calibration");
			drawFigure(this.traceEl, midway([from, to]), `${amount} ${unit}`).addClass("is-calibration");
		}
		if (this.measured) this.drawMeasure(this.measured.kind, this.measured.points, ruler, decimals, true);
		this.drawMeasurePanel();
		if (!tracing || !tracing.points.length) return;
		const points = tracing.pointer ? [...tracing.points, tracing.pointer] : tracing.points;
		this.drawMeasure(tracing.kind, points, ruler, decimals, false);
		const closes = tracing.kind === "area" && tracing.points.length >= MIN_POINTS.area;
		tracing.points.forEach((at, index) => {
			const handle = this.traceEl.createDiv({ cls: "lm-handle is-traced", attr: { "aria-hidden": "true" } });
			handle.toggleClass("is-first", index === 0 && closes);
			placeMark(handle, at);
		});
	}

	/** A measurement's line, outline or circle, and its figures at its end. */
	private drawMeasure(kind: MeasureKind, points: Point[], ruler: ReturnType<typeof sceneRuler>, decimals: ReturnType<typeof measuring>["decimals"], done: boolean): void {
		if (points.length < 2) return;
		if (kind === "radius") drawCircle(this.traceSvg, points[0], points[1]).classList.add("is-traced");
		else {
			const shape: LandmarkShape = kind === "area" && points.length >= MIN_POINTS.area ? { kind: "area", points } : { kind: "path", points };
			drawShape(this.traceSvg, shape, "")?.classList.add("is-traced");
		}
		const shown = kind === "area" && points.length < MIN_POINTS.area ? "ruler" : kind;
		const text =
			kind === "path" && !done && points.length > 2
				? `${lengthText(pathLength(points.slice(-2)), ruler, decimals)} · ${figures("path", points, ruler, decimals)[0].value} in all`
				: figures(shown, points, ruler, decimals)[0].value;
		drawFigure(this.traceEl, points[points.length - 1], text).toggleClass("is-done", done);
	}

	/** How long the measured line or path takes, for each of the scene's travel modes. */
	private drawTravel(panel: HTMLElement, travel: TravelTime[]): void {
		const rows = panel.createDiv({ cls: "lm-measure-figures lm-measure-travel" });
		for (const mode of travel) {
			const row = rows.createDiv({ cls: "lm-measure-row" });
			const label = row.createSpan({ cls: "lm-measure-label" });
			const read = mode.icon ? readIcon(mode.icon) : null;
			if (read && "value" in read) drawIcon(label.createSpan({ cls: "lm-measure-icon" }), read.value, this.options.app, this.options.sourcePath);
			label.appendText(mode.name);
			if ("time" in mode) {
				row.createSpan({ cls: "lm-measure-value", text: mode.time });
			} else if ("blocked" in mode) {
				row.addClass("is-blocked");
				row.createSpan({ cls: "lm-measure-value", text: blockedText(mode.blocked) });
			} else {
				row.addClass("is-problem");
				row.createSpan({ cls: "lm-measure-value", text: "—" });
			}
		}
		for (const mode of travel) {
			if ("problem" in mode) panel.createDiv({ cls: "lm-measure-note", text: `${mode.name} ${mode.problem}` });
		}
	}

	/** The panel for what was last measured: its figures, a unit to show them in, Copy and Clear. */
	private drawMeasurePanel(): void {
		const measured = this.measured;
		if (!measured) {
			this.measurePanelEl?.remove();
			this.measurePanelEl = null;
			return;
		}
		const ruler = this.ruler();
		const list = figures(measured.kind, measured.points, ruler, measuring().decimals);
		const panel = (this.measurePanelEl ??= this.areaEl.createDiv({ cls: "lm-measure", attr: { role: "status" } }));
		panel.empty();
		const rows = panel.createDiv({ cls: "lm-measure-figures" });
		for (const { label, value } of list) {
			const row = rows.createDiv({ cls: "lm-measure-row" });
			row.createSpan({ cls: "lm-measure-label", text: label });
			row.createSpan({ cls: "lm-measure-value", text: value });
		}
		// On a grid with a rule, lines and paths count cells, and travel goes by them.
		const onGrid = measured.kind === "ruler" || measured.kind === "path" ? ruleGrid(this.options.scene, measuring().units) : null;
		const cells = onGrid ? gridCount(onGrid.grid, onGrid.pixels, measured.points, onGrid.rule) : null;
		if (onGrid && cells !== null) {
			const row = rows.createDiv({ cls: "lm-measure-row" });
			row.createSpan({ cls: "lm-measure-label", text: "On the grid" });
			row.createSpan({ cls: "lm-measure-value", text: `${cellsText(cells, onGrid.cell)} · ${lengthText(cells * onGrid.pixels, ruler, measuring().decimals)}` });
		}
		const length = cells !== null && onGrid ? cells * onGrid.pixels : pathLength(measured.points);
		const line = measured.kind === "ruler" || measured.kind === "path";
		// On a grid with a rule, each step costs the terrain it goes into.
		const terrain = !line
			? []
			: onGrid && cells !== null
				? gridTerrain(onGrid.grid, onGrid.pixels, measured.points, onGrid.rule, this.terrainRegions())
				: this.terrainOf(measured.points);
		const through = hasTerrain(terrain) ? terrainText(terrain, measuring().terrains, ruler, measuring().decimals) : "";
		if (through) {
			const row = rows.createDiv({ cls: "lm-measure-row lm-measure-terrain" });
			row.createSpan({ cls: "lm-measure-label", text: "Through" });
			row.createSpan({ cls: "lm-measure-value", text: through });
		}
		const travel = line ? travelTimes(length, this.options.scene, measuring(), terrain) : [];
		if (travel.length) this.drawTravel(panel, travel);
		if (ruler.note) panel.createDiv({ cls: "lm-measure-note", text: ruler.note });
		const actions = panel.createDiv({ cls: "lm-measure-actions" });
		const family = ruler.unit ? measuring().units.family(ruler.unit) : [];
		if (family.length > 1) {
			const select = actions.createEl("select", { cls: "dropdown lm-measure-unit", attr: { "aria-label": "Show in" } });
			for (const unit of family) {
				const text = unit.def.symbol || unit.def.name;
				select.createEl("option", { text: unit.def.symbol ? `${unit.def.symbol} (${unit.def.name})` : unit.def.name, value: text });
			}
			select.value = ruler.unit?.def.symbol || ruler.unit?.def.name || "";
			select.addEventListener("change", () => {
				this.measureUnit = select.value;
				this.drawTracing();
			});
		}
		const button = (icon: string, label: string, action: () => void): void => {
			const el = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": label } });
			setIcon(el, icon);
			el.addEventListener("click", action);
		};
		button("copy", "Copy the figures", () => {
			const parts = [figuresText(list), through ? `Through ${through}` : "", travelText(travel)].filter(Boolean);
			void navigator.clipboard.writeText(parts.join(" · "));
		});
		button("x", "Clear", () => {
			this.measured = null;
			this.drawTracing();
		});
	}

	/** Keys while tracing: Enter finishes, Esc stops, Backspace takes back the last point. True when used. */
	private tracingKey(event: KeyboardEvent): boolean {
		const tracing = this.tracing;
		if (event.ctrlKey || event.metaKey || event.altKey) return false;
		if (this.sketchPath) {
			if (event.key === "Enter") this.finishSketchPath(false);
			else if (event.key === "Escape") this.stopSketch();
			else if (event.key === "Backspace" || event.key === "Delete") {
				this.sketchPath.points.pop();
				if (!this.sketchPath.points.length) this.sketchPath = null;
				this.drawTracing();
			} else return false;
			event.preventDefault();
			event.stopPropagation();
			return true;
		}
		if (!tracing) {
			// Esc clears what was measured, then stops measuring.
			if (event.key !== "Escape" || (!this.measured && !this.measureKind)) return false;
			if (this.measured) {
				this.measured = null;
				this.drawTracing();
			} else this.stopMeasuring();
			event.preventDefault();
			event.stopPropagation();
			return true;
		}
		if (event.key === "Enter") this.finishTracing();
		else if (event.key === "Escape") this.stopTracing();
		else if (event.key === "Backspace" || event.key === "Delete") {
			tracing.points.pop();
			if (!tracing.points.length) this.stopTracing();
			else this.drawTracing();
		} else return false;
		event.preventDefault();
		// Esc here is for the tracing, not the editor's dialog around it.
		event.stopPropagation();
		return true;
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
		this.applyZoomRanges();
		this.clipCompare();
		this.drawScaleBar();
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
			if (!this.options.inTab && mouse.wheel !== "always" && !event.ctrlKey && !event.metaKey) return;
			event.preventDefault();
			this.zoomBy(wheelFactor(event.deltaY, event.deltaMode), this.local(event));
		}, { passive: false });

		this.registerDomEvent(viewport, "pointerdown", (event: PointerEvent) => {
			// Grabbing the picture stops a tour's glide where it is.
			this.stopGlide();
			const panOnly = event.pointerType === "mouse" && event.button !== 0;
			if (panOnly) {
				const setting = event.button === 1 ? mouse.middleButton : event.button === 2 ? mouse.rightButton : "none";
				if (setting === "fit" && this.picture) {
					event.preventDefault();
					this.fitPicture();
				}
				if (setting !== "pan" || !this.picture || this.pointers.size > 0) return;
			}
			const start = this.local(event);
			if (!panOnly && this.pointers.size === 0 && (this.fogDown(event, start) || this.sketchDown(event, start))) {
				try {
					viewport.setPointerCapture(event.pointerId);
				} catch {
					// Nothing to do.
				}
				return;
			}
			this.pointers.set(event.pointerId, start);
			const gridHandle = this.gridHandleMoved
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
		this.registerDomEvent(viewport, "mousedown", (event: MouseEvent) => {
			if (event.button === 1 && mouse.middleButton !== "none") event.preventDefault();
		});
		this.registerDomEvent(viewport, "contextmenu", (event: MouseEvent) => {
			if (mouse.rightButton === "pan" && this.picture) event.preventDefault();
		});

		this.registerDomEvent(viewport, "pointermove", (event: PointerEvent) => {
			const point = this.local(event);
			if (this.picture && event.pointerType === "mouse") this.showReadout(point);
			if (this.tracing && this.picture && this.pointers.size === 0) {
				this.tracing.pointer = onPicture(toPicture(this.camera, point), this.picture);
				this.drawTracing();
			}
			if (this.fogPress?.id === event.pointerId) {
				this.fogMove(point);
				return;
			}
			if (this.sketchPress?.id === event.pointerId) {
				this.sketchMove(point, event.shiftKey);
				return;
			}
			if (this.sketchPath && this.picture && this.pointers.size === 0) {
				this.sketchPath.pointer = this.snapped(onPicture(toPicture(this.camera, point), this.picture));
				this.drawTracing();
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
				this.gridHandleMoved?.(press.gridHandle, onPicture(toPicture(this.camera, point), this.picture), false);
				return;
			}
			if (press?.drag && press.ref && this.pointers.size === 1) {
				press.shape = this.dragged(press, point);
				if (press.shape) this.showShape(press.ref, press.shape);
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
			if (this.fogPress?.id === event.pointerId) {
				this.fogUp(event.type === "pointerup");
				return;
			}
			if (this.sketchPress?.id === event.pointerId) {
				this.sketchUp(event.type === "pointerup");
				return;
			}
			const press = this.press?.id === event.pointerId ? this.press : null;
			if (press) {
				this.press = null;
				if (press.panOnly) {
					// Only ever a pan.
				} else if (press.gridHandle) {
					if (press.moved) this.gridHandleMoved?.(press.gridHandle, onPicture(toPicture(this.camera, this.local(event)), this.picture), true);
				} else if (event.type === "pointerup") {
					if (press.drag && press.moved && press.shape && press.ref) this.dropped(press.ref, press.shape);
					else if (!press.moved && press.alt && press.part.kind === "point" && press.ref) this.removePoint(press.ref, press.part.index);
					else if (!press.moved) this.clicked(press.ref, this.local(event));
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
			this.light(null);
			if (this.tracing?.pointer) {
				this.tracing.pointer = null;
				this.drawTracing();
			}
		});

		// Pointing at a landmark, or focusing it, lights up its mark and its shape together.
		this.registerDomEvent(viewport, "pointerover", (event: PointerEvent) => {
			if (!this.press?.moved) this.light(this.tracing || this.measureKind ? null : (this.keyOf(event.target) ?? null));
		});
		this.registerDomEvent(viewport, "focusin", (event: FocusEvent) => this.light(this.keyOf(event.target) ?? null));

		this.registerDomEvent(viewport, "dblclick", (event: MouseEvent) => {
			// Tracing, a double-click finishes.
			if (this.tracing) {
				this.finishTracing();
				return;
			}
			if (this.sketchPath) {
				this.finishSketchPath(false);
				return;
			}
			// A double-click on a landmark is two clicks on it, and one that just added a point isn't a zoom.
			if ((event.target as HTMLElement | null)?.closest?.(".lm-mark") || Date.now() - this.addedAt < 500) return;
			this.zoomBy(event.shiftKey ? 1 / 2 : 2, this.local(event));
		});

		this.registerDomEvent(viewport, "keydown", (event: KeyboardEvent) => {
			if (this.tracingKey(event) || this.landmarkKey(event)) return;
			if (event.key === "Escape" && this.addingNote) {
				event.preventDefault();
				this.armAddNote(false);
				return;
			}
			if (event.key === "Escape" && this.studyPanel?.open && !this.measureKind) {
				event.preventDefault();
				this.studyPanel.close();
				return;
			}
			// On a tour, left and right are Back and Next.
			if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && !event.ctrlKey && !event.metaKey && !event.altKey && this.tourPanel?.open) {
				if (this.tourPanel.step(event.key === "ArrowRight" ? 1 : -1)) event.preventDefault();
				return;
			}
			if (event.key === "Escape" && this.fogPanel?.open && !this.measureKind) {
				event.preventDefault();
				this.fogPanel.close();
				return;
			}
			if (event.key === "Escape" && this.tourPanel?.open && !this.measureKind) {
				event.preventDefault();
				this.tourPanel.close();
				return;
			}
			if (event.key === "Escape" && this.popupRef !== null) {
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

		// In a note, it follows the note's width and the pane's height.
		if (this.sized) {
			const room = new ResizeObserver(() => this.sizeToNote());
			room.observe(this.containerEl);
			const pane = this.containerEl.closest(".cm-scroller, .markdown-preview-view");
			if (pane) room.observe(pane);
			this.register(() => room.disconnect());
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
		const editing = this.options.editing;
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			const landmark = this.landmark(ref);
			if (landmark && this.studyPanel?.clicked(ref, anchorOf(landmark.shape))) return true;
			if (editing) editing.select(ref);
			else if (sameRef(ref, this.popupRef)) this.closePopup();
			else this.openPopup(ref);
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
		const shape = this.landmark(ref)?.shape;
		if (!by || !shape || !this.movable(ref)) return false;
		event.preventDefault();
		const step = event.shiftKey ? 10 : 1;
		editing.reshape(ref, translated(shape, by.x * step, by.y * step, this.picture));
		return true;
	}

	/** Alt-click on a point of an area or path: takes it out, if it has more than the fewest. */
	private removePoint(ref: LandmarkRef, index: number): void {
		const shape = this.landmark(ref)?.shape;
		const fewer = shape ? withPointRemoved(shape, index) : null;
		if (fewer && this.movable(ref)) this.options.editing?.reshape(ref, fewer);
	}

	private showReadout(point: Point): void {
		if (!this.picture) return;
		const at = toPicture(this.camera, point);
		const inside = at.x >= 0 && at.y >= 0 && at.x <= this.picture.width && at.y <= this.picture.height;
		this.readoutEl.setText(inside ? `${Math.floor(at.x)}, ${Math.floor(at.y)}` : "");
	}
}

