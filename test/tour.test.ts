import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { Scene, SceneWindow } from "../src/scene/types";
import { NoteLandmark } from "../src/scene/note-landmark";
import { freeTourName, missingText, moveStop, renameTour, stopName, stopTarget, takeTour, tourNamed } from "../src/tour/tour";

const SOURCE = [
	"picture: garden.png",
	"landmarks:",
	"  - at: 10, 20",
	"    label: Greenhouse",
	"  - at: 30, 40",
	"    label: Tool shed",
	"    aliases: [Shed]",
	"    id: shed",
	"tours:",
	"  - name: Garden walk",
	"    zoom: 150%",
	"    stops:",
	"      - Greenhouse",
	"      - stop: Shed",
	"        text: Where the tools live.",
	"        zoom: 3",
	'      - "[[Tomatoes]]"',
	"      - Pond",
	"  - name: Empty",
	"    stops: []",
].join("\n");

function read(source = SOURCE): { scene: Scene; where: string[] } {
	const { block, problems } = readSceneBlock(source);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return { scene: block, where: problems.map((p) => p.where) };
}

const tomatoes = (s: Scene): NoteLandmark => ({ ...s.landmarks[0], label: "Tomatoes", aliases: [], id: "", note: "Plants/Tomatoes.md" });

describe("tours in a scene block", () => {
	it("read stops short and long, with zooms as percentages or numbers", () => {
		const { scene: s, where } = read();
		expect(where).toEqual([]);
		expect(s.tours).toEqual([
			{
				name: "Garden walk",
				zoom: 1.5,
				stops: [
					{ landmark: "Greenhouse", text: "", zoom: null },
					{ landmark: "Shed", text: "Where the tools live.", zoom: 3 },
					{ landmark: "[[Tomatoes]]", text: "", zoom: null },
					{ landmark: "Pond", text: "", zoom: null },
				],
			},
			{ name: "Empty", zoom: null, stops: [] },
		]);
	});

	it("go round the block, a plain stop staying a name", () => {
		const { scene: s } = read();
		const text = writeScene(s);
		expect(text).toContain('tours:\n  - name: Garden walk\n    zoom: 150%\n    stops:\n      - Greenhouse\n      - stop: Shed\n        text: Where the tools live.\n        zoom: 300%\n      - "[[Tomatoes]]"\n');
		expect(text).toContain("  - name: Empty\n    stops: []\n");
		const again = readSceneBlock(text);
		expect(again.problems).toEqual([]);
		expect(again.block).toEqual(s);
	});

	it("skip a tour without a name, a second of the same name, and stops naming nothing", () => {
		const { scene: s, where } = read(
			["picture: a.png", "tours:", "  - stops: [A]", "  - name: Walk", "    stops: [A, {text: hi}]", "  - name: walk", "    stops: [B]", "  - name: Odd", "    zoom: big"].join("\n")
		);
		expect(s.tours.map((t) => [t.name, t.stops.length, t.zoom])).toEqual([
			["Walk", 1, null],
			["Odd", 0, null],
		]);
		expect(where).toEqual(["tours, item 1", "tours, item 2, stop 2", "tours, item 3", "tours, item 4, zoom"]);
	});

	it("let a window open on a tour", () => {
		const { block } = readSceneBlock('show: "[[Garden]]"\ntour: Garden walk');
		expect((block as SceneWindow).tour).toBe("Garden walk");
	});
});

describe("taking a tour", () => {
	it("finds each stop by id, name or note link, and goes past what isn't there", () => {
		const { scene: s } = read();
		const tour = tourNamed(s, "garden WALK");
		if (!tour) throw new Error("no tour");
		const { places, missing } = takeTour(tour, s, [null, tomatoes(s)]);
		expect(places).toEqual([
			{ ref: { kind: "block", index: 0 }, title: "Greenhouse", text: "", zoom: 1.5, note: "" },
			{ ref: { kind: "block", index: 1 }, title: "Tool shed", text: "Where the tools live.", zoom: 3, note: "" },
			{ ref: { kind: "note", index: 1 }, title: "Tomatoes", text: "", zoom: 1.5, note: "Plants/Tomatoes.md" },
		]);
		expect(missing).toEqual(["Pond"]);
		expect(missingText(missing)).toBe('"Pond" isn\'t a landmark on this scene, so the tour goes past it.');
		expect(missingText(["A", "B", "C"])).toBe('"A", "B" and "C" aren\'t landmarks on this scene, so the tour goes past them.');
	});

	it("reads a stop written as a link, with or without a heading or display text", () => {
		expect(stopTarget("[[Tomatoes]]")).toBe("Tomatoes");
		expect(stopTarget("[[Tomatoes#Feeding|the tomatoes]]")).toBe("Tomatoes");
		expect(stopTarget(" Greenhouse ")).toBe("Greenhouse");
	});
});

describe("editing tours", () => {
	it("names a stop by id, then label, then note", () => {
		const { scene: s } = read();
		expect(stopName(s.landmarks[1])).toBe("shed");
		expect(stopName(s.landmarks[0])).toBe("Greenhouse");
		expect(stopName({ ...s.landmarks[0], label: "" }, "Plants/Tomatoes.md")).toBe("Tomatoes");
	});

	it("gives new tours free names, and won't rename onto another", () => {
		const { scene: s } = read();
		expect(freeTourName(s)).toBe("Tour");
		expect(freeTourName(s, "Empty")).toBe("Empty 2");
		expect(renameTour(s, s.tours[1], "garden walk")).toBe(false);
		expect(renameTour(s, s.tours[1], " Night walk ")).toBe(true);
		expect(s.tours[1].name).toBe("Night walk");
	});

	it("moves stops, but not past either end", () => {
		const { scene: s } = read();
		const tour = s.tours[0];
		expect(moveStop(tour, 0, -1)).toBe(false);
		expect(moveStop(tour, 0, 1)).toBe(true);
		expect(tour.stops.map((x) => x.landmark)).toEqual(["Shed", "Greenhouse", "[[Tomatoes]]", "Pond"]);
		expect(moveStop(tour, 3, 1)).toBe(false);
	});
});
