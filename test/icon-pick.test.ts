import { describe, expect, it } from "vitest";
import { iconOfPick, pickOf } from "../src/icon-pick";
import { LandmarkIcon } from "../src/scene/types";
import { iconText } from "../src/scene/write";

const id = (name: string): string => `lucide-${name}`;

describe("an icon and the glyph picker", () => {
	it("opens on the icon's own tab", () => {
		expect(pickOf({ kind: "lucide", name: "anchor" }, id)).toEqual({ source: "icon", show: "lucide-anchor", font: "" });
		expect(pickOf({ kind: "emoji", char: "🔥" }, id)).toEqual({ source: "emoji", show: "🔥", font: "" });
		expect(pickOf({ kind: "glyph", font: "Pathfinder Icons", char: "" }, id, "Other")).toEqual({
			source: "character",
			show: "",
			font: "Pathfinder Icons",
		});
		expect(pickOf({ kind: "image", path: "Icons/tower.png" }, id)).toEqual({ source: "svg", show: "Icons/tower.png", font: "" });
	});

	it("opens on Icons with no icon, keeping the last font", () => {
		expect(pickOf(null, id, "Pathfinder Icons")).toEqual({ source: "icon", show: "", font: "Pathfinder Icons" });
	});

	it("turns each pick back into the icon it was", () => {
		const icons: LandmarkIcon[] = [
			{ kind: "lucide", name: "anchor" },
			{ kind: "emoji", char: "🏰" },
			{ kind: "glyph", font: "Pathfinder Icons", char: ":" },
			{ kind: "image", path: "Ω Assets/Anvil/Vectors/tower.svg" },
		];
		for (const icon of icons) expect(iconOfPick(pickOf(icon, id))).toEqual(icon);
	});

	it("writes a picked icon without the lucide- prefix", () => {
		const icon = iconOfPick({ source: "icon", show: "lucide-castle", font: "" });
		expect(icon && iconText(icon)).toBe("lucide:castle");
	});

	it("keeps an icon from outside Lucide by its own id", () => {
		expect(iconOfPick({ source: "icon", show: "dice", font: "" })).toEqual({ kind: "lucide", name: "dice" });
	});

	it("makes nothing from an empty pick or a character with no font", () => {
		expect(iconOfPick({ source: "emoji", show: "", font: "" })).toBeNull();
		expect(iconOfPick({ source: "character", show: "A", font: "" })).toBeNull();
	});
});
