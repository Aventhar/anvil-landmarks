import { Plugin } from "obsidian";
import { SCENE_BLOCK_LANGUAGE, readSceneBlock } from "./src/scene/read";
import { Problem, SceneBlock } from "./src/scene/types";

export default class AnvilLandmarksPlugin extends Plugin {
	async onload(): Promise<void> {
		this.registerMarkdownCodeBlockProcessor(SCENE_BLOCK_LANGUAGE, (source, el) => {
			el.addClass("anvil-landmarks");
			const { block, problems } = readSceneBlock(source);
			if (block) drawSummary(el, block);
			if (problems.length) drawProblems(el, problems, block !== null);
		});
	}
}

/**
 * Until the viewer is built: what the block describes, so a scene can be written and
 * checked now.
 */
function drawSummary(el: HTMLElement, block: SceneBlock): void {
	const box = el.createDiv({ cls: "lm-problems" });
	if (block.kind === "window") {
		box.createDiv({ cls: "lm-problems-title", text: `A window onto ${block.show}` });
		return;
	}
	box.createDiv({ cls: "lm-problems-title", text: `A scene of ${block.picture}` });
	const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;
	box.createDiv({ text: `${count(block.layers.length, "layer")}, ${count(block.landmarks.length, "landmark")}.` });
}

function drawProblems(el: HTMLElement, problems: Problem[], shown: boolean): void {
	const box = el.createDiv({ cls: "lm-problems" });
	box.createDiv({
		cls: "lm-problems-title",
		text: shown ? "Some of this scene was skipped" : "This scene can't be shown",
	});
	const list = box.createEl("ul");
	for (const problem of problems) {
		list.createEl("li", {
			cls: problem.severity === "error" ? "lm-problem-error" : "",
			text: problem.where ? `${problem.where}: ${problem.message}` : problem.message,
		});
	}
}
