import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { FogContent, Scene } from "../src/scene/types";
import { NoteLandmark } from "../src/scene/note-landmark";
import {
	FogStroke,
	areaAt,
	clearedAreas,
	fogFileSvg,
	fogLayers,
	fogText,
	missingCleared,
	readFogFile,
	strokeCovers,
	strokePath,
	thinStroke,
	toggleArea,
	underFog,
} from "../src/fog/fog";

const SOURCE = [
	"picture: keep.png",
	"layers:",
	"  - name: Fog",
	"    fog: Drawings/Keep fog.svg",
	"    cleared: [Hall, cellar]",
	'    color: "#202830"',
	"  - name: Mist",
	"    fog: true",
	"    hidden: true",
	"landmarks:",
	"  - area: 0,0 100,0 100,100 0,100",
	"    label: Hall",
	"  - area: 200,0 300,0 300,100 200,100",
	"    label: Cellar",
	"    id: cellar",
	"  - area: 0,0 400,0 400,400 0,400",
	"    label: Grounds",
	"  - at: 50, 50",
	"    label: Throne",
].join("\n");

function read(source = SOURCE): { scene: Scene; where: string[] } {
	const { block, problems } = readSceneBlock(source);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return { scene: block, where: problems.map((p) => p.where) };
}

const stroke = (mode: FogStroke["mode"], width: number, ...points: Array<[number, number]>): FogStroke => ({ mode, width, points: points.map(([x, y]) => ({ x, y })) });

describe("fog layers in a scene block", () => {
	it("read a file, cleared areas and a color, or just true before any brushing", () => {
		const { scene, where } = read();
		expect(where).toEqual([]);
		const [fog, mist] = fogLayers(scene);
		expect(fog.content).toEqual({ kind: "fog", file: "Drawings/Keep fog.svg", cleared: ["Hall", "cellar"], color: "#202830", soft: 0 });
		expect(mist.content).toEqual({ kind: "fog", file: "", cleared: [], color: "", soft: 0 });
		expect(mist.hidden).toBe(true);
	});

	it("write back as they were read", () => {
		const { scene } = read();
		expect(read(writeScene(scene)).scene.layers).toEqual(scene.layers);
		expect(writeScene(scene)).toContain("    fog: true\n");
		expect(writeScene(scene)).toContain("    cleared: [Hall, cellar]\n");
	});

	it("read soft edges as pixels, true for the usual, and write them back", () => {
		const soft = (value: string): { soft: number; where: string[] } => {
			const { scene, where } = read(["picture: keep.png", "layers:", "  - name: Fog", "    fog: true", `    soft: ${value}`].join("\n"));
			const content = scene.layers[0].content;
			return { soft: content.kind === "fog" ? content.soft : -1, where };
		};
		expect(soft("30")).toEqual({ soft: 30, where: [] });
		expect(soft("true")).toEqual({ soft: 24, where: [] });
		expect(soft("false").soft).toBe(0);
		expect(soft("fuzzy")).toEqual({ soft: 0, where: ["layers, item 1, soft"] });
		const { scene } = read(["picture: keep.png", "layers:", "  - name: Fog", "    fog: true", "    soft: 30"].join("\n"));
		expect(writeScene(scene)).toContain("    soft: 30\n");
	});

	it("won't hold fog and a picture in one layer", () => {
		const { scene, where } = read(["picture: keep.png", "layers:", "  - name: Both", "    fog: true", "    image: a.png"].join("\n"));
		expect(scene.layers).toEqual([]);
		expect(where).toEqual(["layers, item 1"]);
	});
});

describe("what fog clears", () => {
	it("finds cleared areas by label, id or another name, passing by points and names not there", () => {
		const { scene } = read();
		expect(clearedAreas(scene, [], ["Hall", "cellar", "Throne", "Moat"])).toHaveLength(2);
		expect(missingCleared(scene, [], ["Hall", "Throne", "Moat"])).toEqual(["Throne", "Moat"]);
	});

	it("covers what's not cleared, and strokes clear or cover again in order", () => {
		const { scene } = read();
		const areas = clearedAreas(scene, [], ["Hall"]);
		expect(underFog({ x: 50, y: 50 }, areas, [])).toBe(false);
		expect(underFog({ x: 150, y: 50 }, areas, [])).toBe(true);
		const cleared = [stroke("clear", 20, [140, 50], [160, 50])];
		expect(underFog({ x: 150, y: 55 }, areas, cleared)).toBe(false);
		expect(underFog({ x: 150, y: 75 }, areas, cleared)).toBe(true);
		expect(underFog({ x: 50, y: 50 }, areas, [stroke("cover", 10, [50, 50])])).toBe(true);
		expect(underFog({ x: 150, y: 50 }, areas, [...cleared, stroke("cover", 10, [150, 50])])).toBe(true);
	});

	it("reaches round a stroke's ends, and a dab is a circle", () => {
		expect(strokeCovers(stroke("clear", 20, [0, 0], [100, 0]), { x: 105, y: 5 })).toBe(true);
		expect(strokeCovers(stroke("clear", 20, [0, 0], [100, 0]), { x: 112, y: 0 })).toBe(false);
		expect(strokeCovers(stroke("clear", 20, [0, 0]), { x: 6, y: 6 })).toBe(true);
	});

	it("toggles an area under whatever name it's listed by, adding it by id or label", () => {
		const { scene } = read();
		expect(toggleArea(scene, [], ["Hall", "cellar"], { kind: "block", index: 1 })).toEqual(["Hall"]);
		expect(toggleArea(scene, [], ["Hall"], { kind: "block", index: 1 })).toEqual(["Hall", "cellar"]);
		expect(toggleArea(scene, [], [], { kind: "block", index: 2 })).toEqual(["Grounds"]);
		const note: NoteLandmark = { ...scene.landmarks[0], label: "", id: "", note: "Places/Crypt.md" };
		expect(toggleArea(scene, [note], [], { kind: "note", index: 0 })).toEqual(["Crypt"]);
	});

	it("picks the smallest area a click is in", () => {
		const { scene } = read();
		const areas = scene.landmarks.flatMap((l, index) => (l.shape.kind === "area" ? [{ ref: { kind: "block" as const, index }, points: l.shape.points }] : []));
		expect(areaAt({ x: 50, y: 50 }, areas)).toEqual({ kind: "block", index: 0 });
		expect(areaAt({ x: 150, y: 200 }, areas)).toEqual({ kind: "block", index: 2 });
		expect(areaAt({ x: 900, y: 900 }, areas)).toBeNull();
	});
});

describe("the strokes file", () => {
	it("saves and reads strokes in order, dabs included", () => {
		const strokes = [stroke("clear", 40, [10, 20], [30.25, 40]), stroke("cover", 12.5, [5, 5])];
		const svg = fogFileSvg(strokes, { width: 400, height: 300 });
		expect(svg).toContain('viewBox="0 0 400 300"');
		expect(readFogFile(svg)).toEqual([stroke("clear", 40, [10, 20], [30.3, 40]), stroke("cover", 12.5, [5, 5])]);
	});

	it("passes by paths that aren't strokes", () => {
		expect(readFogFile('<svg><path d="M0 0 L1 1"/><path data-lm-fog="clear" d="M1 1" stroke-width="0"/></svg>')).toEqual([]);
	});

	it("writes a dab as a line of no length", () => {
		expect(strokePath([{ x: 1, y: 2 }])).toBe("M1 2 L1 2");
	});

	it("thins a brushed line, keeping its end", () => {
		const points = [0, 1, 2, 3, 10, 11, 12].map((x) => ({ x, y: 0 }));
		expect(thinStroke(points, 5).map((p) => p.x)).toEqual([0, 10, 12]);
	});
});

describe("fog in words", () => {
	const content = (cleared: string[], file: string): FogContent => ({ kind: "fog", file, cleared, color: "", soft: 0 });
	it("says what's cleared", () => {
		expect(fogText(content([], ""))).toBe("Fog, all covered");
		expect(fogText(content(["Hall"], ""))).toBe("Fog: 1 area cleared");
		expect(fogText(content(["Hall", "Cellar"], "f.svg"))).toBe("Fog: 2 areas cleared, and brushed");
		expect(fogText(content([], "f.svg"))).toBe("Fog, brushed");
	});
});
