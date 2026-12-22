import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { findSceneFences } from "../src/scene/fences";
import { readSceneBlock } from "../src/scene/read";
import { Scene } from "../src/scene/types";
import { newSceneBlock, replaceFence, writeScene, yamlString } from "../src/scene/write";

const scene = (source: string): Scene => {
	const { block, problems } = readSceneBlock(source);
	expect(problems).toEqual([]);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
};

describe("yamlString", () => {
	it("leaves plain text bare and quotes what YAML would misread", () => {
		expect(yamlString("Port Halloway")).toBe("Port Halloway");
		expect(yamlString("Water shutoff, under the sink")).toBe("Water shutoff, under the sink");
		expect(yamlString("[[Port Halloway]]")).toBe('"[[Port Halloway]]"');
		expect(yamlString("yes")).toBe('"yes"');
		expect(yamlString("42")).toBe('"42"');
		expect(yamlString("Note: read me")).toBe('"Note: read me"');
		expect(yamlString("a # b")).toBe('"a # b"');
		expect(yamlString(" padded")).toBe('" padded"');
		expect(yamlString('say "hi"')).toBe('say "hi"');
		expect(yamlString('"quoted"')).toBe('"\\"quoted\\""');
	});

	it("reads back as the same text", () => {
		for (const text of ["yes", "1.5", "- dash", "a: b", "[[x]]", "'single'", "#tag", "tab\there", "%", "@me", "x, y"]) {
			expect(scene(`picture: p.png\nlandmarks:\n  - at: 1, 2\n    label: ${yamlString(text)}`).landmarks[0].label).toBe(text.trim());
		}
	});
});

describe("writeScene", () => {
	it("writes every setting, and reads back as the same scene", () => {
		const source = [
			"format: 1",
			"picture: \"[[map.png]]\"",
			"size: 4096 x 3072",
			"scale: 70 px = 5 ft",
			"calibrated: 120,40 820,40 = 50 ft",
			"grid: hex 70 offset 10,5",
			"units: mi",
			"travel: [On foot, \"Cart, laden\"]",
			"calendar: Harptos",
			"view-size: 800 x 400",
			"align: left",
			"layers:",
			"  - name: GM",
			"    image: gm.png",
			"    at: 10, 20",
			"    size: 300 x 200",
			"    scale: 10 px = 1 ft",
			"    opacity: 0.6",
			"    hidden: true",
			"    locked: true",
			"  - name: Routes",
			"    drawing: routes.svg",
			"  - name: Pins",
			"landmarks:",
			"  - at: 1240.5, 860",
			"    label: \"Bell: drowned\"",
			"    aliases: [Bell, \"Old, sunk bell\"]",
			"    link: \"[[Drowned Bell]]\"",
			"    icon: \"glyph:Pathfinder Icons::\"",
			"    layer: GM",
			"    id: bell",
			"  - area: 300,200 900,200 900,640",
			"  - path: 0,0 10,10",
			"    icon: emoji:🔥",
			"views:",
			"  Player: [Routes]",
			"  \"GM: all\": [GM, Routes, Pins]",
		].join("\n");
		const read = scene(source);
		expect(scene(writeScene(read))).toEqual(read);
	});

	it("writes the sample scenes exactly as they were written by hand", () => {
		const root = join(__dirname, "..", "examples", "Anvil-Landmarks Examples");
		const fences = readdirSync(root)
			.filter((name) => name.endsWith(".md"))
			.flatMap((name) => findSceneFences(readFileSync(join(root, name), "utf8")))
			.filter((fence) => readSceneBlock(fence.source).block?.kind === "scene");
		expect(fences).toHaveLength(6);
		for (const fence of fences) expect(writeScene(scene(fence.source))).toBe(`${fence.source}\n`);
	});

	it("leaves defaults out", () => {
		expect(writeScene(scene("picture: p.png\nlayers:\n  - name: A\n    opacity: 1\n    hidden: false"))).toBe(
			"picture: p.png\nlayers:\n  - name: A\n"
		);
	});
});

describe("replaceFence", () => {
	it("replaces one block's contents and nothing else", () => {
		const note = "# Title\n\n```anvil-landmarks\npicture: a.png\n```\n\nText\n\n```anvil-landmarks\npicture: b.png\n```\n";
		const fence = findSceneFences(note)[1];
		expect(replaceFence(note, fence, "picture: c.png\nheight: 300\n")).toBe(
			"# Title\n\n```anvil-landmarks\npicture: a.png\n```\n\nText\n\n```anvil-landmarks\npicture: c.png\nheight: 300\n```\n"
		);
	});

	it("keeps a list item's indent and the note's line endings", () => {
		const note = "- Item\n  ```anvil-landmarks\n  picture: a.png\n  ```\r\n".replace(/\n/g, "\r\n").replace(/\r\r/g, "\r");
		const fence = findSceneFences(note)[0];
		const next = replaceFence(note, fence, "picture: b.png\nlandmarks:\n  - at: 1, 2\n");
		expect(next).toBe("- Item\r\n  ```anvil-landmarks\r\n  picture: b.png\r\n  landmarks:\r\n    - at: 1, 2\r\n  ```\r\n");
		expect(findSceneFences(next)[0].source).toBe("picture: b.png\nlandmarks:\n  - at: 1, 2");
	});

	it("closes a block left open", () => {
		const note = "```anvil-landmarks\npicture: a.png";
		expect(replaceFence(note, findSceneFences(note)[0], "picture: b.png\n")).toBe("```anvil-landmarks\npicture: b.png\n```");
	});
});

describe("a new scene block", () => {
	it("names the picture, and reads back as a scene of it", () => {
		const text = newSceneBlock("Maps/Saltmarsh: harbor.png", { line: 3, ch: 0 });
		expect(text).toBe('```anvil-landmarks\npicture: "Maps/Saltmarsh: harbor.png"\n```\n');
		const [fence] = findSceneFences(text);
		expect(scene(fence.source).picture).toBe("Maps/Saltmarsh: harbor.png");
	});

	it("starts on a line of its own", () => {
		expect(newSceneBlock("map.png", { line: 2, ch: 5 }).startsWith("\n\n```")).toBe(true);
		expect(newSceneBlock("map.png", { line: 0, ch: 0 }).startsWith("\n```")).toBe(true);
	});
});
