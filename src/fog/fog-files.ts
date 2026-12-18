/**
 * Writing fog: a fog layer's cleared areas into its scene block, and its strokes into
 * their SVG file in the Anvil folder's Drawings, made the first time and named in the
 * block.
 */

import { App, Notice, TFile, normalizePath } from "obsidian";
import { freePath } from "../anvil-folder";
import { ensureFolder } from "../exchange/scene-exchange";
import { changeScene } from "../sidebar/changes";
import { findSceneFences } from "../scene/fences";
import { readSceneBlock } from "../scene/read";
import { FogContent } from "../scene/types";
import { findPicture } from "../view/picture";
import { FogHost } from "../view/viewer";
import { fogFileName, fogFileSvg } from "./fog";

/** The fog host for a scene: its note, which scene in it, and where drawings go. */
export function fogHost(app: App, target: { file: TFile; index: number }, drawingsFolder: () => string): FogHost {
	const change = async (layer: string, edit: (content: FogContent) => void): Promise<void> => {
		let problem = "";
		await app.vault.process(target.file, (text) => {
			const result = changeScene(text, target.index, (scene) => {
				const found = scene.layers.find((l) => l.name === layer);
				if (found?.content.kind === "fog") edit(found.content);
				else problem = `The fog layer "${layer}" isn't in the scene any more.`;
			});
			if ("problem" in result) {
				problem = result.problem;
				return text;
			}
			return result.text;
		});
		if (problem) new Notice(problem);
	};

	return {
		change,
		async saveStrokes(layer, strokes, size) {
			const text = await app.vault.read(target.file);
			const fence = findSceneFences(text)[target.index];
			const block = fence ? readSceneBlock(fence.source).block : null;
			const found = block?.kind === "scene" ? block.layers.find((l) => l.name === layer) : undefined;
			if (found?.content.kind !== "fog") return void new Notice(`The fog layer "${layer}" isn't in the scene any more.`);
			const svg = fogFileSvg(strokes, size);
			const file = found.content.file ? findPicture(app, found.content.file, target.file.path) : null;
			if (file) {
				await app.vault.modify(file, svg);
				return;
			}
			// The first strokes: a file of their own, named in the block.
			const folder = drawingsFolder();
			await ensureFolder(app, folder);
			const path = freePath(normalizePath(`${folder}/${fogFileName(target.file.basename)}`), (p) => app.vault.getAbstractFileByPath(p) !== null);
			await app.vault.create(path, svg);
			await change(layer, (content) => (content.file = path));
		},
	};
}
