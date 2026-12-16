import { describe, expect, it } from "vitest";
import { addShape, reshape } from "../src/editor/draft";
import { LandmarkShape, Scene } from "../src/scene/types";
import {
	anchorOf,
	insidePolygon,
	midpoints,
	midway,
	pathLength,
	polygonArea,
	translated,
	withPoint,
	withPointAdded,
	withPointRemoved,
} from "../src/view/shapes";

const square: LandmarkShape = { kind: "area", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] };
const path: LandmarkShape = { kind: "path", points: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 40 }] };

describe("shapes", () => {
	it("measures areas and paths", () => {
		if (square.kind !== "area" || path.kind !== "path") throw new Error();
		expect(polygonArea(square.points)).toBe(10000);
		expect(pathLength(path.points)).toBe(70);
		expect(midway(path.points)).toEqual({ x: 30, y: 5 });
	});

	it("puts an area's label in its middle, inside it even when it's bent round", () => {
		expect(anchorOf(square)).toEqual({ x: 50, y: 50 });
		// A C shape: its centre of mass is in the gap.
		const c: LandmarkShape = {
			kind: "area",
			points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 20 }, { x: 20, y: 20 }, { x: 20, y: 80 }, { x: 100, y: 80 }, { x: 100, y: 100 }, { x: 0, y: 100 }],
		};
		if (c.kind !== "area") throw new Error();
		const at = anchorOf(c);
		expect(insidePolygon(at, c.points)).toBe(true);
		expect(anchorOf({ kind: "point", at: { x: 3, y: 4 } })).toEqual({ x: 3, y: 4 });
	});

	it("moves a shape, stopping at the picture's edge", () => {
		expect(translated(square, 10.4, -5, { width: 200, height: 200 })).toEqual({
			kind: "area",
			points: [{ x: 10, y: 0 }, { x: 110, y: 0 }, { x: 110, y: 100 }, { x: 10, y: 100 }],
		});
		const far = translated(square, 500, 50, { width: 200, height: 120 });
		if (far.kind !== "area") throw new Error();
		expect(far.points[1]).toEqual({ x: 200, y: 20 });
	});

	it("moves, adds and takes out points", () => {
		const moved = withPoint(path, 1, { x: 1, y: 2 });
		expect(moved.kind === "path" && moved.points[1]).toEqual({ x: 1, y: 2 });
		const added = withPointAdded(path, 0, { x: 15, y: 0 });
		expect(added.kind === "path" && added.points.length).toBe(4);
		expect(withPointRemoved({ kind: "path", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, 0)).toBeNull();
		expect(withPointRemoved(square, 0)).not.toBeNull();
		expect(withPointRemoved(added, 1)).toEqual(path);
		// Areas have a side back to the start; paths don't.
		expect(midpoints(square)).toHaveLength(4);
		expect(midpoints(path)).toHaveLength(2);
		expect(midpoints(square)[3]).toEqual({ after: 3, at: { x: 0, y: 50 } });
	});

	it("adds and reshapes landmarks in a draft", () => {
		const scene = { landmarks: [], layers: [] } as unknown as Scene;
		const index = addShape(scene, square);
		expect(scene.landmarks[index].shape).toEqual(square);
		expect(scene.landmarks[index].shape).not.toBe(square);
		expect(reshape(scene.landmarks[index], square)).toBe(false);
		expect(reshape(scene.landmarks[index], path)).toBe(true);
		expect(scene.landmarks[index].shape).toEqual(path);
	});
});
