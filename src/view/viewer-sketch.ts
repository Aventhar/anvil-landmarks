/**
 * Drawing in the scene editor's canvas: picking and moving shapes, freehand lines, box shapes,
 * paths point by point and text, on the selected drawing layer (see SketchHost).
 */

import { draggedBox, DrawShape, isBoxKind, outline, shapeAt, shapePath, thinned } from "../drawing/model";
import { Point } from "../scene/types";
import { toPicture, toScreen } from "./camera";
import { onPicture } from "./landmarks";
import { CLOSE_NEAR, DRAG_START } from "./viewer-shared";
import { SketchHost } from "./viewer-types";
import type { SceneViewer } from "./viewer";

/** Drawing on the editor's selected drawing layer. */
export class ViewerSketch {
	/** A press drawing a shape, or moving a picked one, in picture pixels: until it's let go. */
	sketchPress: { id: number; kind: "move" | "freehand" | "box"; from: Point; to: Point; points: Point[]; index: number; even: boolean } | null = null;
	/** A path being drawn point by point, in picture pixels, and the pointer's place for the line on to it. */
	sketchPath: { points: Point[]; pointer: Point | null } | null = null;

	constructor(private viewer: SceneViewer) {}

	private sketchHost(): SketchHost | null {
		const sketch = this.viewer.options.editing?.sketch;
		return sketch && sketch.tool() && this.viewer.options.editing?.tool() === "draw" ? sketch : null;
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
	sketchDown(event: PointerEvent, point: Point): boolean {
		const sketch = this.sketchHost();
		const tool = sketch?.tool();
		if (!sketch || !tool || tool === "path" || tool === "text" || !this.viewer.picture || this.viewer.measure.measureKind || this.viewer.measure.tracing) return false;
		const at = toPicture(this.viewer.camera, point);
		if (tool === "pick") {
			const drawing = sketch.drawing();
			// A few screen pixels' reach, in the drawing's own pixels.
			const reach = 6 / this.viewer.camera.zoom / this.sketchScale(sketch);
			const index = drawing ? shapeAt(drawing, sketch.toDrawing(at), reach) : -1;
			sketch.select(index >= 0 ? index : null);
			if (index < 0) return false;
			this.sketchPress = { id: event.pointerId, kind: "move", from: at, to: at, points: [], index, even: false };
			return true;
		}
		if (at.x < 0 || at.y < 0 || at.x > this.viewer.picture.width || at.y > this.viewer.picture.height) return false;
		const from = tool === "freehand" ? at : this.viewer.snapped(onPicture(at, this.viewer.picture));
		this.sketchPress = { id: event.pointerId, kind: tool === "freehand" ? "freehand" : "box", from, to: from, points: [from], index: -1, even: event.shiftKey };
		this.viewer.measure.drawTracing();
		return true;
	}

	sketchMove(point: Point, shift: boolean): void {
		const press = this.sketchPress;
		const sketch = this.sketchHost();
		if (!press || !sketch || !this.viewer.picture) return;
		const at = toPicture(this.viewer.camera, point);
		if (press.kind === "move") {
			const [from, to] = [sketch.toDrawing(press.from), sketch.toDrawing(at)];
			press.to = at;
			sketch.move(press.index, to.x - from.x, to.y - from.y, false);
			return;
		}
		if (press.kind === "freehand") press.points.push(onPicture(at, this.viewer.picture));
		else {
			press.to = this.viewer.snapped(onPicture(at, this.viewer.picture));
			press.even = shift;
		}
		this.viewer.measure.drawTracing();
	}

	/** A drawing press let go: the shape drawn, or the picked one put down. Cancelled, nothing changes. */
	sketchUp(done: boolean): void {
		const press = this.sketchPress;
		const sketch = this.sketchHost();
		this.sketchPress = null;
		if (!press || !sketch) return this.viewer.measure.drawTracing();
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
			const step = 1.5 / this.viewer.camera.zoom / this.sketchScale(sketch);
			sketch.add({ kind: "freehand", points: thinned(press.points.map(toDrawing), step), closed: false, rotation: 0, style });
		} else if (done && press.kind === "box" && tool && isBoxKind(tool)) {
			const corners = draggedBox(press.from, press.to, press.even, tool);
			const size = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y) * this.viewer.camera.zoom;
			// A click that hardly moved isn't a shape.
			if (size >= DRAG_START) sketch.add({ kind: tool, points: corners.map(toDrawing), closed: true, rotation: 0, style });
		}
		this.viewer.measure.drawTracing();
	}

	/** A click with the path tool: the next point; the first again (with three or more) closes it. */
	sketchClick(point: Point): void {
		const sketch = this.sketchHost();
		if (!sketch || !this.viewer.picture) return;
		const tool = sketch.tool();
		if (tool !== "path" && tool !== "text") {
			if (tool === "pick") sketch.select(null);
			return;
		}
		const at = toPicture(this.viewer.camera, point);
		if (at.x < 0 || at.y < 0 || at.x > this.viewer.picture.width || at.y > this.viewer.picture.height) return;
		if (tool === "text") {
			sketch.placeText(sketch.toDrawing(this.viewer.snapped(onPicture(at, this.viewer.picture))));
			return;
		}
		const here = this.viewer.snapped(onPicture(at, this.viewer.picture));
		const path = (this.sketchPath ??= { points: [], pointer: null });
		const near = (p: Point, distance: number): boolean => {
			const screen = toScreen(this.viewer.camera, p);
			return Math.hypot(screen.x - point.x, screen.y - point.y) <= distance;
		};
		if (path.points.length >= 3 && near(path.points[0], CLOSE_NEAR)) return this.finishSketchPath(true);
		// The second click of a double-click lands on the point the first one put down.
		if (path.points.length && near(path.points[path.points.length - 1], DRAG_START)) return;
		path.points.push(here);
		this.viewer.measure.drawTracing();
	}

	finishSketchPath(closed: boolean): void {
		const path = this.sketchPath;
		const sketch = this.sketchHost();
		this.sketchPath = null;
		if (path && sketch && path.points.length >= 2) {
			this.viewer.input.addedAt = Date.now();
			sketch.add({ kind: "path", points: path.points.map((p) => sketch.toDrawing(p)), closed, rotation: 0, style: { ...sketch.style() } });
		}
		this.viewer.measure.drawTracing();
	}

	/** The picked shape's outline, and the shape being drawn, as it will look. */
	drawSketch(): void {
		const sketch = this.sketchHost();
		if (!sketch) return;
		const svg = this.viewer.traceSvg;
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
}
