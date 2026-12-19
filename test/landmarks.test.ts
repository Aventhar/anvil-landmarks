import { describe, expect, it } from "vitest";
import { addPoint, movePoint } from "../src/editor/draft";
import { readSceneBlock } from "../src/scene/read";
import { Scene } from "../src/scene/types";
import { linkTarget, onHiddenLayer, onLockedLayer, onPicture, shownIndexes } from "../src/view/landmarks";

const scene = (): Scene => {
	const { block } = readSceneBlock(`picture: map.png
layers:
  - name: Secrets
    image: secrets.png
    hidden: true
  - name: Fixed
    image: fixed.png
    locked: true
landmarks:
  - at: 10, 20
    label: Harbor
  - area: 0,0 10,0 10,10
    label: Old Town
  - at: 30, 40
    label: Cave
    layer: Secrets
  - at: 50, 60
    label: Tower
    layer: Fixed
  - at: 70, 80
    label: Lost
    layer: Gone
`);
	return block as Scene;
};

describe("landmarks shown", () => {
	it("draws landmarks not on a hidden layer", () => {
		const s = scene();
		expect(shownIndexes(s)).toEqual([0, 1, 3, 4]);
		expect(onHiddenLayer(s, s.landmarks[2])).toBe(true);
		expect(onHiddenLayer(s, s.landmarks[4])).toBe(false);
	});

	it("knows which can't be dragged", () => {
		const s = scene();
		expect(onLockedLayer(s, s.landmarks[3])).toBe(true);
		expect(onLockedLayer(s, s.landmarks[0])).toBe(false);
	});

	it("keeps points on the picture, in whole pixels", () => {
		expect(onPicture({ x: 10.4, y: 20.6 }, { width: 100, height: 100 })).toEqual({ x: 10, y: 21 });
		expect(onPicture({ x: -5, y: 140 }, { width: 100, height: 100 })).toEqual({ x: 0, y: 100 });
		expect(onPicture({ x: 1.5, y: 2.2 }, null)).toEqual({ x: 2, y: 2 });
	});
});

describe("landmark links", () => {
	it("reads notes and web addresses", () => {
		expect(linkTarget("[[Port Halloway]]")).toEqual({ kind: "note", target: "Port Halloway", text: "Port Halloway" });
		expect(linkTarget("[[Places/Port Halloway|the port]]")).toEqual({ kind: "note", target: "Places/Port Halloway", text: "the port" });
		expect(linkTarget("Port Halloway#Docks")).toEqual({ kind: "note", target: "Port Halloway#Docks", text: "Port Halloway" });
		expect(linkTarget("https://example.com/a")).toEqual({ kind: "web", url: "https://example.com/a", text: "https://example.com/a" });
		expect(linkTarget("  ")).toBeNull();
		expect(linkTarget("[[]]")).toBeNull();
	});
});

describe("editing points", () => {
	it("adds a point on a layer that exists", () => {
		const s = scene();
		expect(addPoint(s, { x: 5, y: 6 }, "Fixed")).toBe(5);
		expect(s.landmarks[5]).toEqual({ shape: { kind: "point", at: { x: 5, y: 6 } }, label: "", aliases: [], link: "", icon: null, layer: "Fixed", id: "", zoom: null, color: "", size: null, status: null, number: "", terrain: "", width: null });
		addPoint(s, { x: 1, y: 1 }, "Nowhere");
		expect(s.landmarks[6].layer).toBe("");
	});

	it("moves points only", () => {
		const s = scene();
		expect(movePoint(s, 0, { x: 11, y: 21 })).toBe(true);
		expect(s.landmarks[0].shape).toEqual({ kind: "point", at: { x: 11, y: 21 } });
		expect(movePoint(s, 0, { x: 11, y: 21 })).toBe(false);
		expect(movePoint(s, 1, { x: 1, y: 1 })).toBe(false);
		expect(movePoint(s, 99, { x: 1, y: 1 })).toBe(false);
	});
});
