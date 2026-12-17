import { Problem } from "./scene/types";

/** What's wrong with a block: errors in full, skipped parts folded away under a count. */
export function drawProblems(el: HTMLElement, problems: Problem[], shown: boolean): void {
	const list = (parent: HTMLElement): void => {
		const ul = parent.createEl("ul");
		for (const problem of problems) {
			ul.createEl("li", {
				cls: problem.severity === "error" ? "lm-problem-error" : "",
				text: problem.where ? `${problem.where}: ${problem.message}` : problem.message,
			});
		}
	};
	if (!shown) {
		const box = el.createDiv({ cls: "lm-problems" });
		box.createDiv({ cls: "lm-problems-title", text: "This scene can't be shown" });
		list(box);
		return;
	}
	const details = el.createEl("details", { cls: "lm-problems" });
	details.createEl("summary", {
		cls: "lm-problems-title",
		text: problems.length === 1 ? "1 thing in this scene was skipped" : `${problems.length} things in this scene were skipped`,
	});
	list(details);
}
