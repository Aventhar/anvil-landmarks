import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { Scene } from "../src/scene/types";
import { NoteLandmark } from "../src/scene/note-landmark";
import { CanvasNode, NOTE_SIZE, TEXT_WIDTH, canvasColor, canvasText, cardText, sceneCanvas } from "../src/exchange/canvas";

const SOURCE = [
	"picture: garden.png",
	"size: 1000 x 800",
	"layers:",
	"  - name: Plan",
	"    image: plan.png",
	"  - name: Secret",
	"    hidden: true",
	"landmarks:",
	"  - at: 100, 200",
	"    label: Greenhouse",
	"    link: \"[[Greenhouse]]\"",
	"    color: \"#3a7\"",
	"  - area: [[400, 400], [600, 400], [600, 700]]",
	"    label: Pond",
	"  - path: [[0, 0], [200, 0]]",
	"    label: Hedge",
	"    status: open",
	"    number: 4",
	"  - at: 50, 50",
	"    label: Buried",
	"    layer: Secret",
	"tours:",
	"  - name: Walk",
	"    stops: [Greenhouse, Pond, Tomatoes, Nowhere]",
].join("\n");

function read(): Scene {
	const { block } = readSceneBlock(SOURCE);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
}

function ids(): () => string {
	let n = 0;
	return () => `n${++n}`;
}

const tomatoes = (s: Scene): NoteLandmark => ({ ...s.landmarks[0], shape: { kind: "point", at: { x: 800, y: 100 } }, label: "Tomatoes", link: "", color: "", note: "Plants/Tomatoes.md" });

function build(choices = { layers: true, tours: true }) {
	const scene = read();
	return sceneCanvas(
		{
			name: "Garden",
			scene,
			notes: [tomatoes(scene)],
			picture: { path: "Maps/garden.png", size: { width: 1000, height: 800 } },
			layers: [{ layer: scene.layers[0], path: "Maps/plan.png", at: { x: 10, y: 20 }, size: { width: 300, height: 200 } }],
		},
		choices,
		ids()
	);
}

const byText = (nodes: CanvasNode[], text: string): CanvasNode | undefined => nodes.find((n) => n.type === "text" && n.text.includes(text));

describe("a scene as a canvas", () => {
	it("puts the picture at its full size first, then the layers shown, as groups with them behind", () => {
		const { nodes } = build();
		expect(nodes[0]).toEqual({ id: "n1", type: "group", label: "Garden", background: "Maps/garden.png", backgroundStyle: "cover", x: 0, y: 0, width: 1000, height: 800 });
		expect(nodes[1]).toMatchObject({ type: "group", label: "Plan", background: "Maps/plan.png", x: 10, y: 20, width: 300, height: 200 });
		expect(build({ layers: false, tours: true }).nodes.some((n) => n.type === "group" && n.background === "Maps/plan.png")).toBe(false);
	});

	it("centers a point's card on it, with its name, link and color", () => {
		const card = byText(build().nodes, "Greenhouse");
		expect(card).toMatchObject({ type: "text", width: TEXT_WIDTH, color: "#33aa77" });
		expect(card && card.x + card.width / 2).toBe(100);
		expect(card && card.y + card.height / 2).toBe(200);
		expect(card?.type === "text" && card.text).toBe("**Greenhouse**\n\n[[Greenhouse]]");
	});

	it("makes an area a group round its outline, with no card when there's nothing more to say", () => {
		const { nodes } = build();
		expect(nodes.find((n) => n.type === "group" && n.label === "Pond")).toMatchObject({ x: 400, y: 400, width: 200, height: 300 });
		expect(byText(nodes, "Pond")).toBeUndefined();
		// Groups come before cards, so Canvas draws them underneath.
		expect(nodes.findIndex((n) => n.type === "group" && n.label === "Pond")).toBeLessThan(nodes.findIndex((n) => n.type === "text"));
	});

	it("colors an area without its own color by its terrain, else the scene's", () => {
		const scene = read();
		const input = { name: "Garden", scene, notes: [], picture: { path: "Maps/garden.png", size: { width: 1000, height: 800 } }, layers: [] };
		const pond = (nodes: CanvasNode[]): CanvasNode | undefined => nodes.find((n) => n.type === "group" && n.label === "Pond");
		expect(pond(sceneCanvas(input, { layers: false, tours: false }, ids()).nodes)?.color).toBeUndefined();
		expect(pond(sceneCanvas({ ...input, areaColor: "#a33b2a" }, { layers: false, tours: false }, ids()).nodes)?.color).toBe("#a33b2a");
		scene.landmarks[1].terrain = "Water";
		const watery = { ...input, areaColor: "#a33b2a", terrainColor: (t: string) => (t === "Water" ? "#3a6fa0" : "") };
		expect(pond(sceneCanvas(watery, { layers: false, tours: false }, ids()).nodes)?.color).toBe("#3a6fa0");
	});

	it("puts a path's card halfway along, with its review line and status color", () => {
		const card = byText(build().nodes, "Hedge");
		expect(card?.type === "text" && card.text).toBe("**Hedge**\n\n4 · Open");
		expect(card).toMatchObject({ color: "1" });
		expect(card && card.x + card.width / 2).toBe(100);
	});

	it("gives a note landmark its note, and leaves out landmarks on hidden layers", () => {
		const { nodes } = build();
		const note = nodes.find((n) => n.type === "file" && n.file === "Plants/Tomatoes.md");
		expect(note).toMatchObject({ x: 800 - NOTE_SIZE.width / 2, y: 100 - NOTE_SIZE.height / 2 });
		expect(byText(nodes, "Buried")).toBeUndefined();
	});

	it("draws tours as arrows between stops found, named on the first", () => {
		const { nodes, edges } = build();
		const green = byText(nodes, "Greenhouse")?.id;
		const pond = nodes.find((n) => n.type === "group" && n.label === "Pond")?.id;
		const tomato = nodes.find((n) => n.type === "file" && n.file === "Plants/Tomatoes.md")?.id;
		expect(edges.map((e) => [e.fromNode, e.toNode])).toEqual([
			[green, pond],
			[pond, tomato],
		]);
		expect(edges[0]).toMatchObject({ label: "Walk", fromSide: "right", toSide: "left", toEnd: "arrow" });
		expect(edges[1].label).toBeUndefined();
		expect(build({ layers: true, tours: false }).edges).toEqual([]);
	});

	it("writes JSON with tabs, as Obsidian does", () => {
		expect(canvasText({ nodes: [], edges: [] })).toBe('{\n\t"nodes": [],\n\t"edges": []\n}');
	});
});

describe("canvas helpers", () => {
	it("keep hex colors, spell out short ones, and drop the rest", () => {
		expect(canvasColor("#AABBCC")).toBe("#aabbcc");
		expect(canvasColor("#abc")).toBe("#aabbcc");
		expect(canvasColor("red")).toBeUndefined();
		expect(canvasColor("")).toBeUndefined();
		expect(canvasColor("var(--anvil-color-rust, #A33B2A)")).toBe("#a33b2a");
	});

	it("write a card's number without a status", () => {
		const scene = read();
		expect(cardText({ ...scene.landmarks[0], link: "", number: "A2" })).toBe("**Greenhouse**\n\nA2");
	});
});
