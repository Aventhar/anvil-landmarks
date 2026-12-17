import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { Scene } from "../src/scene/types";
import { StudySession, choicesFor, hits, isRight, normalAnswer, studyItems, studyScopes } from "../src/study/study";

const scene = (source: string): Scene => {
	const { block, problems } = readSceneBlock(source);
	expect(problems).toEqual([]);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
};

const moon = scene(
	[
		"picture: moon.jpg",
		"layers:",
		"  - name: Craters",
		"  - name: Hidden",
		"    hidden: true",
		"landmarks:",
		"  - at: 100, 100",
		"    label: Tycho",
		"  - at: 200, 100",
		"    label: Copernicus",
		"    layer: Craters",
		"  - area: 0,0 50,0 50,50 0,50",
		"    label: Mare Imbrium",
		"    aliases: [Sea of Showers]",
		"  - path: 300,0 300,100",
		"    label: Rima Ariadaeus",
		"  - at: 10, 10",
		"  - at: 20, 20",
		"    label: Secret",
		"    layer: Hidden",
		"views:",
		"  Craters only: [Craters]",
	].join("\n")
);

/** A fixed random source, so shuffles are the same each run. */
const fixed = (): (() => number) => {
	let n = 0.37;
	return () => (n = (n * 9301 + 0.49297) % 1);
};

describe("what study asks about", () => {
	it("takes landmarks shown with a name", () => {
		expect(studyItems(moon, [], { kind: "all" }).map((i) => i.answer)).toEqual(["Tycho", "Copernicus", "Mare Imbrium", "Rima Ariadaeus"]);
	});

	it("narrows to a layer or a view", () => {
		expect(studyItems(moon, [], { kind: "layer", name: "Craters" }).map((i) => i.answer)).toEqual(["Copernicus"]);
		// A view covers its layers and what's on the picture itself.
		expect(studyItems(moon, [], { kind: "view", name: "Craters only" })).toHaveLength(4);
		expect(studyScopes(moon, []).map((s) => s.name)).toEqual(["Everything shown", "View: Craters only", "Layer: Craters", "Layer: Hidden"]);
	});
});

describe("answers", () => {
	it("ignore case, accents, punctuation and spaces, and take other names", () => {
		expect(normalAnswer("  Mare  Imbrium! ")).toBe("mare imbrium");
		expect(normalAnswer("Île-de-France")).toBe("ile de france");
		const [, , imbrium] = studyItems(moon, [], { kind: "all" });
		expect(isRight(imbrium, "mare imbrium")).toBe(true);
		expect(isRight(imbrium, "sea of showers")).toBe(true);
		expect(isRight(imbrium, "Mare")).toBe(false);
		expect(isRight(imbrium, "")).toBe(false);
	});

	it("offer four choices with the right one among them, no repeats", () => {
		const items = studyItems(moon, [], { kind: "all" });
		const choices = choicesFor(items[0], items, fixed());
		expect(choices).toHaveLength(4);
		expect(choices).toContain("Tycho");
		expect(new Set(choices).size).toBe(4);
		expect(choicesFor(items[0], items.slice(0, 2), fixed())).toHaveLength(2);
	});
});

describe("where a click counts", () => {
	const [tycho, , imbrium, rima] = studyItems(moon, [], { kind: "all" });

	it("near a point, inside an area, along a path", () => {
		expect(hits(tycho.landmark, { x: 110, y: 100 }, 15)).toBe(true);
		expect(hits(tycho.landmark, { x: 130, y: 100 }, 15)).toBe(false);
		expect(hits(imbrium.landmark, { x: 25, y: 25 }, 5)).toBe(true);
		expect(hits(imbrium.landmark, { x: 53, y: 25 }, 5)).toBe(true);
		expect(hits(imbrium.landmark, { x: 70, y: 25 }, 5)).toBe(false);
		expect(hits(rima.landmark, { x: 304, y: 50 }, 5)).toBe(true);
		expect(hits(rima.landmark, { x: 300, y: 120 }, 5)).toBe(false);
	});
});

describe("a session", () => {
	it("asks each once, scores, and lists the missed", () => {
		const items = studyItems(moon, [], { kind: "all" });
		const session = new StudySession("what", items, items, fixed());
		expect(new Set(session.order.map((i) => i.answer))).toEqual(new Set(items.map((i) => i.answer)));
		const first = session.current;
		session.answer(false);
		session.answer(true);
		session.answer(true);
		expect(session.done).toBe(false);
		session.answer(true);
		expect(session.done).toBe(true);
		expect(session.current).toBeNull();
		expect(session.summary()).toBe("3 of 4 right");
		expect(session.missed()).toEqual([first]);
	});

	it("in reveal mode, takes answers in any order, once each", () => {
		const items = studyItems(moon, [], { kind: "all" });
		const session = new StudySession("reveal", items, items, fixed());
		session.answerItem(items[2].ref, true);
		session.answerItem(items[2].ref, false);
		session.answerItem(items[0].ref, false);
		expect(session.results.map((r) => [r.item.answer, r.right])).toEqual([
			["Mare Imbrium", true],
			["Tycho", false],
		]);
		expect(session.answered(items[0].ref)).toBe(true);
		expect(session.answered(items[1].ref)).toBe(false);
		expect(session.current && session.answered(session.current.ref)).toBe(false);
	});
});
