import { describe, expect, it } from "vitest";
import {
	ReadPackage,
	SCENE_KIND,
	ScenePackage,
	fromBase64,
	groupRefs,
	noteIconRefs,
	packageText,
	planFiles,
	readPackage,
	refMap,
	repointNote,
	repointScene,
	sceneRefs,
	toBase64,
	usedDefinitions,
} from "../src/exchange/scene-package";
import { readSceneBlock } from "../src/scene/read";
import { Scene } from "../src/scene/types";

const scene = (source: string): Scene => {
	const { block, problems } = readSceneBlock(source);
	expect(problems).toEqual([]);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
};

const SOURCE = [
	"picture: Maps/reach.png",
	"scale: 70 px = 3 league",
	"travel: [Horse]",
	"layers:",
	"  - name: Frame",
	"    frame: frame.svg",
	"  - name: Roads",
	"    drawing: Anvil/Drawings/roads.svg",
	"  - name: Hexes",
	"    grid: hex 1 watchmile",
	"landmarks:",
	"  - at: 10, 20",
	"    label: Tower",
	"    icon: image:Anvil/Vectors/tower.svg",
	"overlays:",
	"  - name: Compass",
	"    image: Maps/reach.png",
	"    at: top right",
].join("\n");

const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);

describe("base64", () => {
	it("round-trips any bytes, and refuses what isn't base64", () => {
		for (const length of [0, 1, 2, 3, 4, 5, 255]) {
			const data = new Uint8Array(length).map((_, i) => (i * 37) % 256);
			expect(fromBase64(toBase64(data))).toEqual(data);
		}
		expect(toBase64(bytes(77, 97, 110))).toBe("TWFu");
		expect(fromBase64("not base64!")).toBeNull();
		expect(fromBase64("TWF")).toBeNull();
	});
});

describe("exporting a scene", () => {
	it("finds every file it names, once each, by kind", () => {
		expect(sceneRefs(scene(SOURCE))).toEqual([
			{ role: "picture", ref: "Maps/reach.png" },
			{ role: "picture", ref: "frame.svg" },
			{ role: "drawing", ref: "Anvil/Drawings/roads.svg" },
			{ role: "icon", ref: "Anvil/Vectors/tower.svg" },
		]);
	});

	it("carries a file named two ways once, with both names", () => {
		const grouped = groupRefs(
			[
				{ role: "picture", ref: "reach.png" },
				{ role: "picture", ref: "Maps/reach.png" },
				{ role: "picture", ref: "gone.png" },
			],
			(ref) => (ref === "gone.png" ? null : "Maps/reach.png")
		);
		expect(grouped.files).toEqual([{ role: "picture", path: "Maps/reach.png", refs: ["reach.png", "Maps/reach.png"] }]);
		expect(grouped.missing).toEqual(["gone.png"]);
	});

	it("takes the units and travel modes it uses, and the units they're defined by", () => {
		const defs = {
			units: [
				{ name: "league", plural: "leagues", symbol: "lea", equals: { amount: 3, unit: "mi" } },
				{ name: "watchmile", plural: "", symbol: "", equals: { amount: 2, unit: "marchday" } },
				{ name: "marchday", plural: "", symbol: "", equals: { amount: 10, unit: "mi" } },
				{ name: "cubit", plural: "", symbol: "", equals: { amount: 18, unit: "in" } },
			],
			timeUnits: [{ name: "watch", plural: "watches", symbol: "", equals: { amount: 4, unit: "h" } }],
			travel: [
				{ name: "Horse", icon: "", speed: "10 leagues per watch", hoursPerDay: 8 },
				{ name: "On foot", icon: "", speed: "3 mph", hoursPerDay: 8 },
			],
			terrains: [
				{ name: "Forest", cost: 2, color: "", modes: {} },
				{ name: "Swamp", cost: 3, color: "", modes: {} },
			],
		};
		const used = usedDefinitions(scene(SOURCE), defs, ["forest"]);
		expect(used.terrains.map((t) => t.name)).toEqual(["Forest"]);
		expect(used.travel.map((m) => m.name)).toEqual(["Horse"]);
		expect(used.units.map((u) => u.name)).toEqual(["league", "watchmile", "marchday"]);
		expect(used.timeUnits.map((u) => u.name)).toEqual(["watch"]);
	});

	it("finds icon pictures in a landmark note", () => {
		expect(noteIconRefs('---\nlandmark-on: "[[Map]]"\nlandmark-icon: "image:Icons/tomato.png"\n---\n')).toEqual(["Icons/tomato.png"]);
	});
});

const pkg = (over: Partial<ScenePackage> = {}): ScenePackage => ({
	kind: SCENE_KIND,
	formatVersion: 1,
	name: "Reach",
	block: SOURCE,
	note: null,
	blockIndex: 0,
	files: [
		{ role: "picture", name: "reach.png", refs: ["Maps/reach.png"], data: toBase64(bytes(1, 2, 3)) },
		{ role: "drawing", name: "roads.svg", refs: ["Anvil/Drawings/roads.svg"], data: toBase64(bytes(4)) },
		{ role: "icon", name: "tower.svg", refs: ["Anvil/Vectors/tower.svg"], data: toBase64(bytes(5)) },
		{ role: "picture", name: "frame.png", refs: ["frame.svg"], data: toBase64(bytes(6)) },
	],
	notes: [],
	definitions: { units: [], timeUnits: [], travel: [], terrains: [] },
	...over,
});

const read = (p: ScenePackage = pkg()): ReadPackage => {
	const result = readPackage(packageText(p));
	if ("problem" in result) throw new Error(result.problem);
	return result;
};

describe("importing a scene", () => {
	it("reads what it wrote, decoding every file first", () => {
		const r = read();
		expect(r.pkg).toEqual(pkg());
		expect(r.bytes[0]).toEqual(bytes(1, 2, 3));
	});

	it("refuses a damaged file, a newer format, and other files, before writing anything", () => {
		const damaged = pkg();
		damaged.files[1].data = "%%%";
		expect(readPackage(packageText(damaged))).toEqual({ problem: "has roads.svg in it damaged. Nothing was imported." });
		const problem = (text: string): string => {
			const result = readPackage(text);
			return "problem" in result ? result.problem : "";
		};
		expect(problem(packageText(pkg({ formatVersion: 2 })))).toMatch(/newer/);
		expect(problem('{"kind":"anvil-landmarks-units"}')).toMatch(/isn't an Anvil-Landmarks scene/);
		expect(problem("nope")).toMatch(/JSON/);
	});

	it("puts pictures beside the note and the plugin's files in the Anvil folder, never over another file", () => {
		const places = { folder: "Maps/Reach", drawings: "Anvil/Drawings", vectors: "Anvil/Vectors", raster: "Anvil/Raster" };
		const vault = new Map<string, Uint8Array>([
			["Maps/Reach/reach.png", bytes(1, 2, 3)],
			["Anvil/Drawings/roads.svg", bytes(9)],
		]);
		const r = read();
		const planned = planFiles(r, places, (p) => vault.get(p) ?? null);
		expect(planned).toEqual([
			{ path: "Maps/Reach/reach.png", reused: true, renamed: false },
			{ path: "Anvil/Drawings/roads 2.svg", reused: false, renamed: true },
			{ path: "Anvil/Vectors/tower.svg", reused: false, renamed: false },
			{ path: "Maps/Reach/frame.png", reused: false, renamed: false },
		]);
		const map = refMap(r, planned);
		const moved = repointScene(scene(SOURCE), map);
		expect(moved.picture).toBe("Maps/Reach/reach.png");
		expect(moved.layers.map((l) => ("file" in l.content ? l.content.file : ""))).toEqual(["Maps/Reach/frame.png", "Anvil/Drawings/roads 2.svg", ""]);
		expect(moved.landmarks[0].icon).toEqual({ kind: "image", path: "Anvil/Vectors/tower.svg" });
		expect(moved.overlays[0].content).toEqual({ kind: "image", file: "Maps/Reach/reach.png" });
	});

	it("points a landmark note's icon picture at where it landed", () => {
		const map = new Map([["Icons/tomato.png", "Anvil/Raster/tomato 2.png"]]);
		expect(repointNote('anv-landmark-icon: "image:Icons/tomato.png"\nother: x', map)).toBe('anv-landmark-icon: "image:Anvil/Raster/tomato 2.png"\nother: x');
	});
});
