import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";
import { createHash } from "crypto";
import { parse } from "yaml";
import { SAMPLES_ROOT, SampleFile, cleanFolder, planSamples, sampleFileUrl, sha256Hex } from "../src/samples";
import { SAMPLES_ROOT as BUILD_ROOT, sampleFiles } from "../scripts/sample-files.mjs";
import { findSceneFences } from "../src/scene/fences";
import { readSceneBlock } from "../src/scene/read";
import { readNoteLandmark } from "../src/scene/note-landmark";
import { sceneIndexFor, sceneLinkParts } from "../src/scene/scene-link";
import { Scene } from "../src/scene/types";

const text = (entry: SampleFile): string => new TextDecoder().decode(entry.data);

describe("sample downloads", () => {
	it("come from the repository as tagged for the version", () => {
		expect(sampleFileUrl("1.0.0", `${SAMPLES_ROOT}/Attachments/photos/moon.jpg`)).toBe(
			"https://raw.githubusercontent.com/Aventhar/anvil-landmarks/1.0.0/examples/Anvil-Landmarks%20Examples/Attachments/photos/moon.jpg"
		);
	});

	it("are checked by SHA-256, as the build writes it", async () => {
		const data = new TextEncoder().encode("abc");
		expect(await sha256Hex(data.buffer)).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
	});
});

describe("cleanFolder", () => {
	it("trims and normalizes", () => {
		expect(cleanFolder("  /Anvil/ Samples \\ ")).toBe("Anvil/Samples");
		expect(cleanFolder("   ")).toBe("");
		expect(cleanFolder("../outside")).toBe("");
	});
});

describe("planSamples", () => {
	const entries = (): SampleFile[] =>
		[
			[`${SAMPLES_ROOT}/Scene.md`, `picture: ${SAMPLES_ROOT}/Attachments/a.svg\n[[Other]]`],
			[`${SAMPLES_ROOT}/Attachments/a.svg`, `<svg/>`],
			[`${SAMPLES_ROOT}/../escape.md`, "no"],
			[`${SAMPLES_ROOT}/a\\..\\..\\escape.md`, "no"],
			["Elsewhere/stray.md", "no"],
		].map(([path, body]) => ({ path, data: new TextEncoder().encode(body) }));

	it("points every sample path at the chosen folder", () => {
		const plan = planSamples(entries(), "Library/Samples/");
		expect(plan.files.map((f) => f.path)).toEqual(["Library/Samples/Attachments/a.svg"]);
		expect(plan.notes.map((f) => f.path)).toEqual(["Library/Samples/Scene.md"]);
		expect(text(plan.notes[0])).toBe("picture: Library/Samples/Attachments/a.svg\n[[Other]]");
	});

	it("needs a folder, and some scenes", () => {
		expect(() => planSamples(entries(), " / ")).toThrow(/Choose a folder/);
		expect(() => planSamples(entries().slice(1, 2), "Samples")).toThrow(/no scenes/);
	});
});

/** The samples as they ship, from the repository's examples folder. */
describe("the published samples", () => {
	const root = join(__dirname, "..", "examples", SAMPLES_ROOT);
	const walk = (dir: string): string[] =>
		readdirSync(dir).flatMap((name) => {
			const path = join(dir, name);
			return statSync(path).isDirectory() ? walk(path) : [path];
		});
	const files = walk(root).filter((path) => !path.split(/[\\/]/).pop()?.startsWith("."));
	const entries: SampleFile[] = files.map((path) => ({
		path: `${SAMPLES_ROOT}/${relative(root, path).split("\\").join("/")}`,
		data: new Uint8Array(readFileSync(path)),
	}));
	const notes = entries.filter((e) => e.path.endsWith(".md"));
	const scenes = notes.flatMap((note) => findSceneFences(text(note)).map((fence) => ({ note, fence })));
	const noteNames = new Set(notes.map((n) => n.path.split("/").pop()!.replace(/\.md$/, "")));

	/** The pixel size of a picture as shipped: an SVG's width and height, or a JPEG's frame. */
	const pictureSize = (path: string): [number, number] => {
		const data = readFileSync(join(root, "..", path));
		if (path.endsWith(".svg")) {
			const svg = /<svg[^>]*\bwidth="(\d+)"[^>]*\bheight="(\d+)"/.exec(data.toString("utf8"));
			return [Number(svg![1]), Number(svg![2])];
		}
		for (let i = 2; i < data.length; ) {
			const marker = data[i + 1];
			if (marker >= 0xc0 && marker <= 0xc3) return [data.readUInt16BE(i + 7), data.readUInt16BE(i + 5)];
			i += 2 + data.readUInt16BE(i + 2);
		}
		throw new Error(`no size found in ${path}`);
	};

	it("are each fingerprinted by the build, in a fixed order", () => {
		const built = sampleFiles(join(__dirname, "..", "examples")) as Array<[string, string]>;
		expect(BUILD_ROOT).toBe(SAMPLES_ROOT);
		expect(built.map(([path]) => path)).toEqual(entries.map((e) => e.path).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
		const byPath = new Map(built);
		for (const entry of entries) {
			expect(byPath.get(entry.path)).toBe(createHash("sha256").update(entry.data).digest("hex"));
		}
	});

	it("are five scenes and four windows, each read with nothing skipped", () => {
		const kinds = scenes.map(({ note, fence }) => {
			const { block, problems } = readSceneBlock(fence.source);
			expect(problems, note.path).toEqual([]);
			return block?.kind;
		});
		expect(kinds.filter((k) => k === "scene")).toHaveLength(5);
		expect(kinds.filter((k) => k === "window")).toHaveLength(4);
	});

	it("record the size their pictures really are", () => {
		for (const { note, fence } of scenes) {
			const { block } = readSceneBlock(fence.source);
			if (block?.kind !== "scene") continue;
			expect(pictureSize(block.picture), note.path).toEqual([block.size?.width, block.size?.height]);
			for (const layer of block.layers) {
				if (layer.content.kind === "image") {
					expect(pictureSize(layer.content.file), `${note.path} → ${layer.name}`).toEqual([block.size?.width, block.size?.height]);
				}
			}
		}
	});

	it("name only files that ship with them, and link only notes that do", () => {
		const pattern = new RegExp(`${SAMPLES_ROOT}/[^"\\n)|\\]]+`, "g");
		for (const note of notes) {
			for (const ref of text(note).match(pattern) ?? []) {
				expect(existsSync(join(root, "..", ref.trim())), `${note.path} → ${ref}`).toBe(true);
			}
			for (const [, target] of text(note).matchAll(/\[\[([^\]|#]+)/g)) {
				expect(noteNames.has(target), `${note.path} → [[${target}]]`).toBe(true);
			}
		}
	});

	it("place their note landmarks on a sample scene, inside its picture", () => {
		const landmarkNotes = notes.filter((n) => text(n).includes("anv-landmark-on:"));
		expect(landmarkNotes.length).toBeGreaterThan(0);
		let onSeveral = 0;
		for (const note of landmarkNotes) {
			const front = parse(/^---\n([\s\S]*?)\n---/.exec(text(note))![1]) as Record<string, unknown>;
			const on = front["anv-landmark-on"];
			const links = Array.isArray(on) ? on.map(String) : [String(on)];
			if (links.length > 1) onSeveral++;
			links.forEach((link, place) => {
				const parts = sceneLinkParts(link);
				const inNote = scenes
					.filter((s) => s.note.path.endsWith(`/${parts.note}.md`))
					.map((s) => readSceneBlock(s.fence.source).block)
					.filter((b): b is Scene => b?.kind === "scene");
				const block = inNote[sceneIndexFor(inNote.map((b) => b.id), parts.scene)];
				expect(block, `${note.path} → ${link}`).toBeDefined();
				if (!block.size) throw new Error(`${link} has no size`);
				const read = readNoteLandmark(front, { path: note.path, basename: "x" }, Array.isArray(on) ? place : -1);
				if (!("landmark" in read)) throw new Error(`${note.path}: ${read.problem}`);
				const { shape } = read.landmark;
				for (const { x, y } of shape.kind === "point" ? [shape.at] : shape.points) {
					expect(x >= 0 && x <= block.size.width && y >= 0 && y <= block.size.height, `${note.path} on ${link} at ${x}, ${y}`).toBe(true);
				}
			});
		}
		expect(onSeveral, "a note on several scenes").toBeGreaterThan(0);
	});

	it("install anywhere", () => {
		const plan = planSamples(entries, "Somewhere Else");
		expect(plan.notes.map(text).join("\n")).not.toContain(`${SAMPLES_ROOT}/`);
		expect(plan.notes.length + plan.files.length).toBe(entries.length);
	});
});
