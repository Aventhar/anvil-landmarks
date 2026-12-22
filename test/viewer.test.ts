import { describe, expect, it } from "vitest";
import { findSceneFences } from "../src/scene/fences";
import {
	clampZoom,
	fit,
	keepInView,
	pan,
	shownPicture,
	toPicture,
	toScreen,
	wheelFactor,
	zoomAt,
	zoomLabel,
	zoomLimits,
} from "../src/view/camera";
import { pictureTarget } from "../src/view/picture";

describe("finding scene blocks", () => {
	it("finds each scene block, numbered, with its text", () => {
		const note = [
			"# Saltmarsh", // 0
			"```anvil-landmarks", // 1
			"picture: a.png", // 2
			"```", // 3
			"Some text.", // 4
			"~~~~ anvil-landmarks", // 5
			"picture: b.png", // 6
			"~~~~", // 7
		].join("\n");
		const fences = findSceneFences(note);
		expect(fences).toEqual([
			{ index: 0, open: 1, close: 3, source: "picture: a.png" },
			{ index: 1, open: 5, close: 7, source: "picture: b.png" },
		]);
	});

	it("skips a scene shown as an example inside another code block", () => {
		const note = ["````markdown", "```anvil-landmarks", "picture: example.png", "```", "````", "```anvil-landmarks", "picture: real.png", "```"].join("\n");
		expect(findSceneFences(note).map((f) => f.source)).toEqual(["picture: real.png"]);
	});

	it("ignores other languages, and a closing marker that's too short", () => {
		const note = ["```js", "x", "```", "````anvil-landmarks", "picture: a.png", "```", "````"].join("\n");
		expect(findSceneFences(note)).toEqual([{ index: 0, open: 3, close: 6, source: "picture: a.png\n```" }]);
	});

	it("reads a block left unclosed to the end of the note", () => {
		expect(findSceneFences("```anvil-landmarks\npicture: a.png")).toEqual([{ index: 0, open: 0, close: 2, source: "picture: a.png" }]);
	});

	it("takes a list item's indent off the block's lines", () => {
		const note = ["- Map:", "  ```anvil-landmarks", "  picture: a.png", "  layers:", "    - name: GM", "  ```"].join("\n");
		expect(findSceneFences(note)[0].source).toBe("picture: a.png\nlayers:\n  - name: GM");
	});
});

describe("the camera", () => {
	const picture = { width: 2000, height: 1000 };
	const view = { width: 800, height: 600 };

	it("fits the whole picture exactly, centered", () => {
		const camera = fit(picture, view);
		expect(camera.zoom).toBeCloseTo(800 / 2000);
		expect(camera.x).toBeCloseTo(0);
		expect(camera.y).toBeCloseTo((600 - 1000 * camera.zoom) / 2);
	});

	it("turns screen points into picture pixels and back", () => {
		const camera = { x: 100, y: 50, zoom: 2 };
		expect(toPicture(camera, { x: 300, y: 250 })).toEqual({ x: 100, y: 100 });
		expect(toScreen(camera, { x: 100, y: 100 })).toEqual({ x: 300, y: 250 });
	});

	it("zooms about a point, keeping what's under it in place", () => {
		const camera = { x: 100, y: 50, zoom: 1 };
		const at = { x: 400, y: 300 };
		const before = toPicture(camera, at);
		const after = zoomAt(camera, 3, at);
		expect(after.zoom).toBe(3);
		expect(toPicture(after, at).x).toBeCloseTo(before.x);
		expect(toPicture(after, at).y).toBeCloseTo(before.y);
	});

	it("finds the part of the view the picture covers, for the overlays", () => {
		const picture = { width: 2000, height: 1000 };
		const view = { width: 800, height: 600 };
		// Fitted: as wide as the view, banded above and below.
		expect(shownPicture(fit(picture, view), picture, view)).toEqual({ x: 0, y: 100, width: 800, height: 400 });
		// Zoomed in past the view on both sides: all of it.
		expect(shownPicture({ x: -500, y: -200, zoom: 1 }, picture, view)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
		// Taller than the view, narrower: banded left and right.
		expect(shownPicture({ x: 150, y: -50, zoom: 0.5 }, { width: 1000, height: 1400 }, view)).toEqual({ x: 150, y: 0, width: 500, height: 600 });
	});

	it("limits zoom: out to the exact fit and no further, in to 800% or more for a tiny picture", () => {
		const limits = zoomLimits(picture, view);
		expect(limits.min).toBeCloseTo(fit(picture, view).zoom);
		expect(limits.max).toBe(8);
		expect(clampZoom(20, limits)).toBe(8);
		expect(clampZoom(0.001, limits)).toBeCloseTo(limits.min);
		const tiny = zoomLimits({ width: 20, height: 20 }, view);
		expect(tiny.min).toBeCloseTo(fit({ width: 20, height: 20 }, view).zoom);
		expect(tiny.max).toBeCloseTo(fit({ width: 20, height: 20 }, view).zoom * 2);
	});

	it("never loses the picture off an edge", () => {
		// Bigger than the view: its edges stop at the view's edges.
		const far = keepInView(pan({ x: 0, y: 0, zoom: 1 }, -10_000, 10_000), picture, view);
		expect(far.x).toBe(view.width - picture.width);
		expect(far.y).toBe(0);
		const fine = { x: -300, y: -200, zoom: 1 };
		expect(keepInView(fine, picture, view)).toEqual(fine);
		// Smaller than the view: kept in its middle, however it's pulled.
		const small = { width: 100, height: 50 };
		const middle = { x: (view.width - 100) / 2, y: (view.height - 50) / 2, zoom: 1 };
		expect(keepInView({ x: -20, y: 9_999, zoom: 1 }, small, view)).toEqual(middle);
		expect(keepInView({ x: 30, y: 40, zoom: 1 }, small, view)).toEqual(middle);
		// Smaller one way only: centered that way, free to move the other, up to its edges.
		const wide = { width: 2 * view.width, height: view.height / 2 };
		expect(keepInView({ x: -100, y: 0, zoom: 1 }, wide, view)).toEqual({ x: -100, y: view.height / 4, zoom: 1 });
		// The fitted view is always allowed.
		const fitted = fit(picture, view);
		expect(keepInView(fitted, picture, view)).toEqual(fitted);
	});

	it("turns the wheel into zoom: in for up, out for down, mouse notches as steps", () => {
		expect(wheelFactor(-100, 0)).toBeGreaterThan(1);
		expect(wheelFactor(100, 0)).toBeLessThan(1);
		expect(wheelFactor(3, 1)).toBeCloseTo(wheelFactor(48, 0));
		expect(wheelFactor(100, 0) * wheelFactor(-100, 0)).toBeCloseTo(1);
	});

	it("labels the zoom as people read it", () => {
		expect(zoomLabel(1)).toBe("100%");
		expect(zoomLabel(0.384)).toBe("38%");
		expect(zoomLabel(0.0525)).toBe("5.3%");
	});
});

describe("picture names", () => {
	it("takes a name, a path or a link", () => {
		expect(pictureTarget("Saltmarsh.webp")).toBe("Saltmarsh.webp");
		expect(pictureTarget(" Maps/Saltmarsh.webp ")).toBe("Maps/Saltmarsh.webp");
		expect(pictureTarget("[[Saltmarsh.webp]]")).toBe("Saltmarsh.webp");
		expect(pictureTarget("![[Saltmarsh.webp|400]]")).toBe("Saltmarsh.webp");
	});
});
