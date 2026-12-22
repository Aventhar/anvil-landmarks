/**
 * What a scene viewer is given and offers: its options, the editor's hold on its canvas,
 * and the actions and starts other parts of the plugin hand it.
 */

import { App } from "obsidian";
import { BoxKind, DrawShape, DrawStyle, Drawing } from "../drawing/model";
import { BlockLandmark, Corner, FogContent, LandmarkShape, Point, ReviewStatus, Scene, Size, StudyMode } from "../scene/types";
import { FogStroke } from "../fog/fog";
import { CompareSpec } from "../compare/compare";
import { Camera } from "./camera";
import { LandmarkRef, SceneNoteList } from "./landmarks";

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
	/** The toolbar's More menu: exporting, the sidebar. No More button when there are none. */
	more?: ViewerAction[];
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

/** An action in the toolbar's More menu. */
export interface ViewerAction {
	title: string;
	icon: string;
	run: () => void;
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

/** Writes fog changes where they're kept: the block's fog layer, and its strokes file. */
export interface FogHost {
	change(layer: string, edit: (content: FogContent) => void): Promise<void>;
	saveStrokes(layer: string, strokes: FogStroke[], size: Size): Promise<void>;
}

/** Changes a landmark's review status where it's written: its scene block, or its note. */
export type SetStatus = (ref: LandmarkRef, landmark: BlockLandmark, status: ReviewStatus) => void;
