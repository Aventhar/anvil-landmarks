import { describe, expect, it } from "vitest";
import { freePath, movedPath, nested } from "../src/anvil-folder";

describe("moving with the Anvil folder", () => {
	it("maps paths inside the folder", () => {
		expect(movedPath("Anvil/Drawings/a.svg", "Anvil/Drawings", "Assets/Anvil/Drawings")).toBe("Assets/Anvil/Drawings/a.svg");
		expect(movedPath("Anvil/Drawings", "Anvil/Drawings", "B/Drawings")).toBe("B/Drawings");
		expect(movedPath("Anvil/Drawings-old/a.svg", "Anvil/Drawings", "B/Drawings")).toBeNull();
	});

	it("finds a free name", () => {
		const taken = new Set(["D/a.svg", "D/a 2.svg"]);
		expect(freePath("D/a.svg", (p) => taken.has(p))).toBe("D/a 3.svg");
		expect(freePath("D/b.svg", (p) => taken.has(p))).toBe("D/b.svg");
	});

	it("won't move a folder into itself", () => {
		expect(nested("Anvil/Drawings", "Anvil/Drawings/Anvil/Drawings")).toBe(true);
		expect(nested("Anvil/Drawings", "Other/Drawings")).toBe(false);
	});
});
