/**
 * Reading an `anvil-landmarks` code block's text: YAML first, then the checks in
 * validate.ts. A block that isn't valid YAML says where, rather than throwing.
 */

import { parseYaml } from "obsidian";
import { ReadResult } from "./types";
import { validateScene } from "./validate";

export const SCENE_BLOCK_LANGUAGE = "anvil-landmarks";

export function readSceneBlock(source: string): ReadResult {
	let parsed: unknown;
	try {
		parsed = parseYaml(source);
	} catch (error) {
		const detail = error instanceof Error ? error.message.split("\n")[0] : "";
		return {
			block: null,
			problems: [
				{
					severity: "error",
					where: "",
					message: `The block can't be read as settings${detail ? `: ${detail}` : "."} Check its indents and colons.`,
				},
			],
		};
	}
	return validateScene(parsed);
}
