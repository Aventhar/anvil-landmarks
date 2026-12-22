/**
 * A scene, as an `anvil-landmarks` code block describes it once read and checked.
 * See DESIGN.md, "Where a scene lives". Positions are pixels of the picture, from
 * its top-left corner: x to the right, y down.
 */

import type { LabelLook, Look, PinShape, PinSize } from "../look";

export interface Point {
	x: number;
	y: number;
}

export interface Size {
	width: number;
	height: number;
}

/** "70 px = 5 ft": how many picture pixels make how much of a unit. */
export interface Scale {
	pixels: number;
	amount: number;
	/** The unit's name or symbol, as written. Units are defined in settings. */
	unit: string;
}

/** The line a scale was worked out from, kept so it can be shown and checked again. */
export interface Calibration {
	from: Point;
	to: Point;
	amount: number;
	unit: string;
}

import type { ViewSettings } from "./view-settings";

/** Squares, hexes, triangles, or dots where squares' corners would be, as on dot paper. */
export type GridKind = "square" | "hex" | "dots" | "triangle";

/**
 * The zooms something shows at, as fractions of 100% (1 is the picture's own size):
 * from `min`, up to `max`, null for no limit. City names from 150%, say.
 */
export interface ZoomRange {
	min: number | null;
	max: number | null;
}

/** Which way a hex grid's hexes point: flat sides up, or a point up. */
export type HexOrientation = "flat" | "pointy";

/** "hex 1 mi pointy offset 10,5": a grid's cells. */
export interface Grid {
	kind: GridKind;
	/** A cell's size: across a square, or across a hex from one flat side to the other. */
	size: number;
	/** The size's unit, so "5 ft" follows the scene's scale; "" for picture pixels. */
	unit: string;
	/** Which way hexes point. Squares ignore it. */
	orientation: HexOrientation;
	/** Where a cell's corner (a hex's center) sits, in picture pixels, to line up with a grid in the picture. */
	offset: Point;
	/** Degrees turned clockwise about the offset, to match a grid printed at an angle; 0 for none. */
	angle: number;
	/**
	 * Hexes and triangles drawn as dots at their corners, not lines ("hex 1 mi flat dots").
	 * Squares drawn as dots are their own kind, "dots", as dot paper.
	 */
	dots?: boolean;
}

/** How a grid layer is drawn. Its opacity is the layer's. */
export interface GridStyle {
	/** A CSS color, or "" for mid gray. */
	color: string;
	/** Line width on screen, in pixels, the same at any zoom. */
	weight: number;
	/** Heavier lines every this many cells, or null for none. */
	major: number | null;
	/** Coordinates in each cell: A1 for squares, 0101 (column, row) for hexes. */
	labels: boolean;
	/** How a distance is counted on it when measuring. */
	rule: GridRule;
}

/**
 * How distance is counted on a grid: straight, as the crow flies; in steps, a
 * diagonal (or, on hexes, each hex) counting as one; or alternating, diagonals counting
 * one, then two, then one (as many tabletop games count them).
 */
export type GridRule = "straight" | "steps" | "alternate";
export const GRID_RULES: GridRule[] = ["straight", "steps", "alternate"];

export const DEFAULT_GRID_STYLE: GridStyle = { color: "", weight: 1, major: null, labels: false, rule: "straight" };

/**
 * What a landmark is drawn with:
 * - lucide: one of Obsidian's icons, by name ("anchor")
 * - glyph: a character in a font
 * - image: a picture file in the vault, by path: SVG, or raster (PNG, JPEG, GIF, WebP,
 *   AVIF, BMP)
 * - emoji: an emoji
 */
export type LandmarkIcon =
	| { kind: "lucide"; name: string }
	| { kind: "glyph"; font: string; char: string }
	| { kind: "image"; path: string }
	| { kind: "emoji"; char: string };

export type LandmarkShape =
	| { kind: "point"; at: Point }
	| { kind: "area"; points: Point[] }
	| { kind: "path"; points: Point[] };

export interface BlockLandmark {
	shape: LandmarkShape;
	/** Shown beside it, and the answer in study mode. */
	label: string;
	/** Other names that count as right in study mode. */
	aliases: string[];
	/** A link, as written: "[[Drowned Bell]]", or a web address. */
	link: string;
	icon: LandmarkIcon | null;
	/** The layer it belongs to, by name, or "" for none. */
	layer: string;
	/** A stable name for linking to it, or "". */
	id: string;
	/** The zooms it shows at, or null for all. */
	zoom: ZoomRange | null;
	/** Its pin's and outline's color, or "" for the scene's. */
	color: string;
	/** Its pin's size, or null for the scene's. */
	size: PinSize | null;
	/** Its pin's outline, or none for the scene's. */
	pinShape?: PinShape | null;
	/** Inside its pin, behind the icon, or none for the scene's. */
	pinBackground?: string;
	/** Its icon's color (a drawn icon's, not an emoji's or a picture's), or none for the scene's. */
	iconColor?: string;
	/** Its label's own settings (when it shows, where, color, background, font, size), over the scene's; none when it has none. */
	labelLook?: LabelLook | null;
	/** In a review: still to deal with, or dealt with; null when it isn't in one. */
	status: ReviewStatus | null;
	/** What it's numbered in a review, shown on its pin: "3", "A2"; "" for none. */
	number: string;
	/** An area's or a path's terrain, as settings name it: "Forest"; "" for none. See src/measure/terrain.ts. */
	terrain: string;
	/** A road's width, in picture pixels, for a path with a terrain; null for the usual. */
	width: number | null;
}

export type ReviewStatus = "open" | "resolved";

export type LayerContent =
	| ImageContent
	| { kind: "drawing"; file: string }
	| { kind: "grid"; grid: Grid; style: GridStyle }
	| FogContent
	| { kind: "group" };

/**
 * A picture laid over the scene. On top, it's drawn over areas and paths (under the
 * pins): a border, a mount, a printed map's edge. Stretched, it covers the whole
 * picture whatever its own size, written `size: picture`.
 */
export interface ImageContent {
	kind: "image";
	file: string;
	onTop?: boolean;
	stretched?: boolean;
	/** Read from a `frame:` layer, as earlier versions wrote one: shown in every view. Not written. */
	wasFrame?: boolean;
}

/** Fog over the scene, cleared by area or by brushing: see src/fog/fog.ts. */
export interface FogContent {
	kind: "fog";
	/** The file its brush strokes are saved in, or "" before the first. */
	file: string;
	/** Area landmarks cleared, by id, label or another name. */
	cleared: string[];
	/** A CSS color, or "" for the usual near black. */
	color: string;
	/** How far its edges fade, in picture pixels; 0 for sharp edges. */
	soft: number;
}

export interface Layer {
	name: string;
	content: LayerContent;
	/** Where an image layer's top-left corner sits on the picture. */
	at: Point;
	/** An image layer's size on the picture, or null for the file's own size. */
	size: Size | null;
	/** An image layer drawn at a different scale from the picture, or null. */
	scale: Scale | null;
	/** 0 to 1. */
	opacity: number;
	hidden: boolean;
	locked: boolean;
	/** The zooms it shows at, or null for all. */
	zoom: ZoomRange | null;
}

export type StudyMode = "reveal" | "where" | "what";

/**
 * How big a scene shows in a note (`view-size: 800 x 500`): a width in pixels,
 * keeping the box's shape as it shrinks to fit a narrower note; or a share of the
 * note's width (`100% x 500`), at a set height.
 */
export interface ViewSize {
	width: number;
	widthUnit: "px" | "%";
	height: number;
}

/** Where a scene narrower than its note sits. */
export type ViewerAlign = "left" | "center" | "right";
export const VIEWER_ALIGNS: ViewerAlign[] = ["left", "center", "right"];

/** A scene of its own: a picture, its layers and its landmarks. */
export interface Scene {
	kind: "scene";
	format: number;
	/** Its name for links, `[[Note#id]]`, when a note has more than one scene; "" for none. */
	id: string;
	picture: string;
	/** The picture's size when the block was written, or null if not recorded yet. */
	size: Size | null;
	scale: Scale | null;
	calibrated: Calibration | null;
	/** The unit measurements are shown in, or "" for the scale's own. */
	units: string;
	/** Travel modes offered, by name, as defined in settings. */
	travel: string[];
	/**
	 * The calendar, by name, that measured journeys date their arrival in, with
	 * Anvil-Chronicles. Left out for its default calendar.
	 */
	calendar?: string;
	/** How big it shows in a note, or null to take the picture's shape. */
	viewSize: ViewSize | null;
	/** Where it sits in a note when it's narrower than the note. */
	align: ViewerAlign;
	layers: Layer[];
	/** The layers as they were when set as the default view, to go back to; null for none. */
	defaultLayers: Layer[] | null;
	landmarks: BlockLandmark[];
	/** View name → the layers it shows. */
	views: Record<string, string[]>;
	/**
	 * View name → the overlays it shows, for the views that choose them (written in the
	 * long form, with `layers:` and `overlays:`). A view not here leaves overlays alone.
	 */
	viewOverlays: Record<string, string[]>;
	/**
	 * View name → the settings it gives its layers and overlays over the scene's: fog
	 * faint for the game master, solid for the players. See view-settings.ts.
	 */
	viewSettings?: Record<string, ViewSettings>;
	/**
	 * The view last shown (`shown-view: GM`), or left out for none. It says which view's
	 * settings apply while what's shown is still that view's, as two views can show the
	 * same layers with different settings.
	 */
	shownView?: string;
	/**
	 * In the scene editor only, never written: the view whose own settings are being
	 * edited, and the scene as it was without them. See view-settings.ts.
	 */
	editing?: { view: string; base: Scene };
	/** How its landmarks look, over the vault's look; null for the vault's. */
	look: Look | null;
	/** Small pictures and the scale bar, fixed to the view rather than the picture. */
	overlays: Overlay[];
	/** Landmarks to step through in order, each tour by name. */
	tours: Tour[];
	/** Two sides to open compared, a divider between, by name; null opens as usual. */
	compare: { left: string; right: string } | null;
}

/** One stop on a tour: a landmark, by id, label or another name, with words to show there. */
export interface TourStop {
	landmark: string;
	/** Shown with the stop, or "" for just the landmark's name. */
	text: string;
	/** 1 is 100%, or null for the tour's zoom. */
	zoom: number | null;
}

/** Landmarks visited in order, with Next and Back. */
export interface Tour {
	name: string;
	/** The zoom each stop is shown at, unless it says; null keeps the zoom as it is. */
	zoom: number | null;
	stops: TourStop[];
}

/** A corner of the picture as it shows in the view, which an overlay keeps its place from as the view changes size. */
export type Corner = "top left" | "top right" | "bottom left" | "bottom right";

export type OverlayContent = { kind: "image"; file: string } | { kind: "scale-bar" };

/** Something fixed to the view: a picture of the user's, or the scale bar. */
export interface Overlay {
	name: string;
	content: OverlayContent;
	corner: Corner;
	/** From the corner, in screen pixels: across, then up or down. */
	offset: Point;
	/** On screen, in pixels: a picture's width, or the scale bar's longest; null for the default. */
	width: number | null;
	/** A picture's turn about its middle, in degrees clockwise: a compass rose to match a map. 0 or left out for none. */
	turned?: number;
	hidden: boolean;
	/** Kept in place: it can't be dragged, moved or deleted until it's unlocked. */
	locked: boolean;
}

/** A window onto another note's scene. */
export interface SceneWindow {
	kind: "window";
	format: number;
	/** The note holding the scene, as written: "[[Saltmarsh]]". */
	show: string;
	/** A landmark to center on, by id or label, or "". */
	focus: string;
	/** 1 is 100%, or null to fit. */
	zoom: number | null;
	view: string;
	study: StudyMode | null;
	/** A tour to open on, by name, or "". */
	tour: string;
	/** Two sides to open compared, by name, or null. */
	compare: { left: string; right: string } | null;
	/** How big the window shows, or null for the scene's own. */
	viewSize: ViewSize | null;
	align: ViewerAlign;
}

export type SceneBlock = Scene | SceneWindow;

export interface Problem {
	/** "error" stops the block being shown; "warning" means something was skipped. */
	severity: "error" | "warning";
	/** Where in the block, as people would find it: "landmarks, item 3, at". */
	where: string;
	message: string;
}

export interface ReadResult {
	/** Null when an error stops the block being shown. */
	block: SceneBlock | null;
	problems: Problem[];
}
