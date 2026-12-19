import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { Scene } from "../src/scene/types";
import { canvasText, sceneCanvas } from "../src/exchange/canvas";
import { ReadCanvas, canvasScene, colorOfCanvas, pictureNode, readCanvas, readCard } from "../src/exchange/canvas-import";

const SOURCE = [
	"picture: garden.png",
	"size: 1000 x 800",
	"landmarks:",
	"  - at: 100, 200",
	"    label: Greenhouse",
	'    link: "[[Greenhouse]]"',
	'    color: "#33aa77"',
	"  - area: [[400, 400], [600, 400], [600, 700], [400, 700]]",
	"    label: Pond",
	"    status: open",
	"    number: 4",
	"  - at: 900, 100",
	"    label: Shed",
	"tours:",
	"  - name: Walk",
	"    stops: [Greenhouse, Pond, Shed]",
].join("\n");

function scene(): Scene {
	const { block } = readSceneBlock(SOURCE);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
}

function canvas(text: string): ReadCanvas {
	const read = readCanvas(text);
	if ("problem" in read) throw new Error(read.problem);
	return read;
}

describe("a scene from a canvas", () => {
	it("comes back from an exported scene: places, links, review, colors and tours", () => {
		let n = 0;
		const data = sceneCanvas(
			{ name: "Garden", scene: scene(), notes: [], picture: { path: "Maps/garden.png", size: { width: 1000, height: 800 } }, layers: [] },
			{ layers: true, tours: true },
			() => `n${++n}`
		);
		const read = canvas(canvasText(data));
		const picture = pictureNode(read);
		expect(picture?.background).toBe("Maps/garden.png");
		if (!picture) return;
		const { scene: made, skipped } = canvasScene(read, picture, { width: 1000, height: 800 });
		expect(skipped).toEqual([]);
		expect(made.picture).toBe("Maps/garden.png");
		const byLabel = Object.fromEntries(made.landmarks.map((l) => [l.label, l]));
		expect(byLabel.Greenhouse.shape).toEqual({ kind: "point", at: { x: 100, y: 200 } });
		expect(byLabel.Greenhouse.link).toBe("[[Greenhouse]]");
		expect(byLabel.Greenhouse.color).toBe("#33aa77");
		expect(byLabel.Pond.shape.kind).toBe("area");
		expect(byLabel.Pond).toMatchObject({ status: "open", number: "4", color: "" });
		expect(made.landmarks).toHaveLength(3);
		expect(made.tours).toEqual([
			{
				name: "Walk",
				zoom: null,
				stops: ["Greenhouse", "Pond", "Shed"].map((landmark) => ({ landmark, text: "", zoom: null })),
			},
		]);
	});

	it("scales places from a picture drawn at another size, and makes the other pictures layers", () => {
		const read = canvas(
			JSON.stringify({
				nodes: [
					{ id: "a", type: "file", file: "Maps/map.png", x: 100, y: 100, width: 500, height: 400 },
					{ id: "b", type: "file", file: "Maps/overlay.png", x: 200, y: 150, width: 100, height: 50 },
					{ id: "c", type: "text", text: "## Old mill\n[[Mill]]", x: 340, y: 290, width: 20, height: 20, color: "4" },
					{ id: "d", type: "file", file: "Places/Inn.md", x: 590, y: 490, width: 20, height: 20 },
					{ id: "e", type: "link", url: "https://example.com", x: 0, y: 0, width: 10, height: 10 },
				],
				edges: [{ id: "x", fromNode: "c", toNode: "z" }],
			})
		);
		const picture = pictureNode(read);
		expect(picture?.id).toBe("a");
		if (!picture) return;
		const { scene: made, skipped } = canvasScene(read, { ...picture }, { width: 1000, height: 800 });
		expect(made.layers).toEqual([
			expect.objectContaining({ name: "overlay", content: { kind: "image", file: "Maps/overlay.png" }, at: { x: 200, y: 100 }, size: { width: 200, height: 100 } }),
		]);
		expect(made.landmarks[0]).toMatchObject({ label: "Old mill", link: "[[Mill]]", shape: { kind: "point", at: { x: 500, y: 400 } }, color: "#08b94e" });
		expect(made.landmarks[1]).toMatchObject({ label: "Inn", link: "[[Places/Inn|Inn]]", shape: { kind: "point", at: { x: 1000, y: 800 } } });
		expect(skipped).toEqual(["a web page card", "an arrow that joins something that isn't a landmark"]);
	});

	it("reads cards as people write them", () => {
		expect(readCard("**Greenhouse**\n\n3 · Resolved\n\nhttps://example.com")).toEqual({ label: "Greenhouse", link: "https://example.com", status: "resolved", number: "3" });
		expect(readCard("[[Tomatoes]]")).toEqual({ label: "Tomatoes", link: "[[Tomatoes]]", status: null, number: "" });
		expect(readCard("Open\nmore words")).toMatchObject({ label: "Open" });
		expect(colorOfCanvas("#ABCDEF")).toBe("#abcdef");
		expect(colorOfCanvas("purple")).toBe("");
	});

	it("refuses what isn't a canvas, and finds no picture on one without", () => {
		expect(readCanvas("nope")).toHaveProperty("problem");
		expect(pictureNode(canvas('{"nodes":[{"id":"a","type":"text","text":"hi","x":0,"y":0,"width":1,"height":1}]}'))).toBeNull();
	});
});
