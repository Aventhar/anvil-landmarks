import { describe, expect, it } from "vitest";
import { closeUpZoom, freeLandmarkId, idFromLabel, landmarkLinkUrl, readLandmarkLink, sceneIdFor } from "../src/landmark-link";
import { readSceneBlock } from "../src/scene/read";
import { Scene } from "../src/scene/types";

function scene(): Scene {
	const { block } = readSceneBlock(
		["picture: map.png", "landmarks:", "  - at: [10, 10]", "    label: Old Mill", "    id: old-mill", "  - at: [20, 20]", "    label: Ford"].join("\n")
	);
	if (block?.kind !== "scene") throw new Error("no scene");
	return block;
}

describe("links to a landmark", () => {
	it("writes a link with only the parts it has, encoded", () => {
		const url = landmarkLinkUrl("My Vault", { sceneNote: "Maps/Salt marsh.md", scene: "", landmark: "old-mill", landmarkNote: "" });
		expect(url).toBe("obsidian://anvil-landmarks?vault=My%20Vault&scene-note=Maps%2FSalt%20marsh.md&landmark=old-mill");
	});

	it("reads a link back from Obsidian's parameters", () => {
		const url = landmarkLinkUrl("V", { sceneNote: "A.md", scene: "harbor", landmark: "", landmarkNote: "Towns/Greyford.md" });
		const params = Object.fromEntries(new URL(url.replace("obsidian://anvil-landmarks", "http://x/")).searchParams);
		expect(readLandmarkLink(params)).toEqual({ sceneNote: "A.md", scene: "harbor", landmark: "", landmarkNote: "Towns/Greyford.md" });
	});

	it("needs a scene note and a landmark", () => {
		expect(readLandmarkLink({ landmark: "x" })).toBeNull();
		expect(readLandmarkLink({ "scene-note": "A.md" })).toBeNull();
	});

	it("makes ids from labels, unique in the scene", () => {
		expect(idFromLabel("Old Mill")).toBe("old-mill");
		expect(idFromLabel("  Café: Nørd's ")).toBe("cafe-nørd-s");
		expect(freeLandmarkId(scene(), "Old Mill")).toBe("old-mill-2");
		expect(freeLandmarkId(scene(), "Ford")).toBe("ford");
		expect(freeLandmarkId(scene(), "!!")).toBe("landmark");
	});

	it("names a scene past the note's first", () => {
		expect(sceneIdFor(1, [])).toBe("scene-2");
		expect(sceneIdFor(1, ["", "scene-2"])).toBe("scene-3");
	});

	it("zooms in on a landmark, within its range and never below the fit", () => {
		const view = { width: 1000, height: 600 };
		expect(closeUpZoom({ kind: "point", at: { x: 0, y: 0 } }, null, 0.2, view)).toBe(1);
		expect(closeUpZoom({ kind: "point", at: { x: 0, y: 0 } }, { min: null, max: 0.5 }, 0.2, view)).toBe(0.5);
		expect(closeUpZoom({ kind: "point", at: { x: 0, y: 0 } }, null, 1.5, view)).toBe(1.5);
		const area = { kind: "area" as const, points: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 100 }] };
		expect(closeUpZoom(area, null, 0.1, view)).toBeCloseTo(0.2);
	});
});
