import { afterEach, describe, expect, it } from "vitest";
import { readPinShape } from "../src/scene/values";
import { blankLook, boxBorderCss, fontCss, isBlankLook, labelLookCss, labelOffset, lookCss, lookLines, mergeLooks, pinShapeClasses, readLabelPosition, readLook, readLookValue, readSavedLook } from "../src/look";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { noteProperties, readNoteLandmark } from "../src/scene/note-landmark";
import { Units, setUnitTweaks, timeBase } from "../src/measure/units";
import { durationText, timeUnitsFor } from "../src/measure/travel";
import { readUnitTweaks } from "../src/settings";

describe("the look", () => {
	it("reads a scene's look, warning about what it can't", () => {
		const warnings: string[] = [];
		const look = readLook(
			{ pin: "Large", color: "#c0392b", labels: "hover", lift: "no", "label-background": "none", "label-font": "Cinzel", "label-size": "14px", glow: true, "label-color": "#zz" },
			(where, message) => warnings.push(`${where}: ${message}`)
		);
		expect(look).toEqual({ ...blankLook(), pin: "large", color: "#c0392b", labels: "pointed", lift: false, labelBackground: "none", labelFont: "Cinzel", labelSize: 14 });
		expect(warnings).toHaveLength(2);
		expect(warnings[0]).toMatch(/^look, glow/);
		expect(warnings[1]).toMatch(/^look, label-color: should be a color/);
		expect(readLook("big", () => undefined)).toBeNull();
	});

	it("puts a scene's look over the vault's", () => {
		const vault = { ...blankLook(), pin: "small" as const, color: "teal", labelSize: 12 };
		const scene = { ...blankLook(), color: "#ff0000", lift: false };
		expect(mergeLooks(vault, scene)).toEqual({ ...blankLook(), pin: "small", color: "#ff0000", lift: false, labelSize: 12 });
		expect(mergeLooks(vault, null)).toEqual(vault);
	});

	it("becomes CSS properties and classes", () => {
		const { props, classes } = lookCss({ ...blankLook(), pin: "large", labels: "never", labelBackground: "none", labelFont: "var(--font-text)" });
		expect(props["--lm-look-pin"]).toBe("36px");
		expect(props["--lm-look-color"]).toBe("");
		expect(props["--lm-look-label-background"]).toBe("transparent");
		expect(props["--lm-look-label-font"]).toBe("var(--font-text)");
		expect(classes).toMatchObject({ "is-labels-pointed": false, "is-labels-clicked": false, "is-labels-never": true, "is-no-lift": false, "is-labels-bare": true, "is-no-label-shadow": false });
		expect(Object.entries(classes).filter(([cls, on]) => cls.startsWith("is-pins-") && on)).toEqual([]);
		expect(fontCss('Old "Map"')).toBe('"Old Map", var(--font-interface)');
	});

	it("reads pin shapes, as written and in other words", () => {
		expect(["round", "Circle", "teardrop", "map pin", "Square", "rhombus", "triangle", "Triangle up", "triangle-down", "down triangle", "pointing down"].map(readPinShape)).toEqual([
			"round",
			"round",
			"teardrop",
			"teardrop",
			"square",
			"diamond",
			"triangle",
			"triangle",
			"triangle-down",
			"triangle-down",
			null,
		]);
		expect(readPinShape("hexagon")).toBeNull();
		expect(readPinShape("down square")).toBeNull();
		const look = readLook({ "pin-shape": "Diamond" }, () => undefined);
		expect(look?.pinShape).toBe("diamond");
		expect(lookCss(look ?? blankLook()).classes).toMatchObject({ "is-pins-diamond": true, "is-pins-square": false, "is-pins-teardrop": false });
		expect(lookLines(look, (s) => s)).toEqual(["look:", "  pin-shape: diamond"]);
		expect(pinShapeClasses("is-pin", "round")).toMatchObject({ "is-pin-round": true, "is-pin-triangle": false });
	});

	it("reads, draws and writes pins' background, icons' color and labels' shadow", () => {
		const warnings: string[] = [];
		const look = readLook({ "pin-background": "#1e1e1e", "icon-color": "gold", "label-shadow": "no" }, (where, message) => warnings.push(`${where}: ${message}`));
		expect(warnings).toEqual([]);
		expect(look).toEqual({ ...blankLook(), pinBackground: "#1e1e1e", iconColor: "gold", labelShadow: false });
		const { props, classes } = lookCss(look ?? blankLook());
		expect(props["--lm-look-pin-background"]).toBe("#1e1e1e");
		expect(props["--lm-look-icon-color"]).toBe("gold");
		expect(classes["is-no-label-shadow"]).toBe(true);
		expect(lookLines(look, (s) => s)).toEqual(["look:", "  pin-background: #1e1e1e", "  icon-color: gold", "  label-shadow: false"]);
		expect(readSavedLook({ pinBackground: "white", labelShadow: false })).toEqual({ ...blankLook(), pinBackground: "white", labelShadow: false });
		expect(mergeLooks({ ...blankLook(), labelShadow: false }, { ...blankLook(), labelShadow: true }).labelShadow).toBe(true);
	});

	it("reads the box a scene shows in", () => {
		const warnings: string[] = [];
		const look = readLook(
			{
				border: "6px",
				"border-style": "Double",
				"border-color": "#3f3426",
				"corner-radius": 12,
				shadow: "soft",
				matte: 16,
				background: "ivory",
				"border-picture": "frames/gilt.png",
				"border-slice": "40px",
				"border-repeat": "round",
			},
			(where, message) => warnings.push(`${where}: ${message}`)
		);
		expect(warnings).toEqual([]);
		expect(look).toEqual({
			...blankLook(),
			boxBorder: 6,
			boxBorderStyle: "double",
			boxBorderColor: "#3f3426",
			boxRadius: 12,
			boxShadow: "soft",
			boxMatte: 16,
			boxBackground: "ivory",
			boxPicture: "frames/gilt.png",
			boxPictureSlice: "40",
			boxPictureRepeat: "round",
		});
		readLook({ border: 99, "border-style": "wavy", shadow: "huge", "border-slice": "80%", "border-repeat": "tile", matte: -1 }, (where) => warnings.push(where));
		expect(warnings).toEqual(["look, border", "look, border-style", "look, shadow", "look, border-slice", "look, border-repeat", "look, matte"]);
		expect(readLook({ border: "none" }, () => undefined)?.boxBorder).toBe(0);
	});

	it("draws the box's border from what's set, else the usual thin line", () => {
		expect(boxBorderCss(blankLook())).toBe("");
		expect(boxBorderCss({ ...blankLook(), boxBorder: 4 })).toBe("4px solid var(--background-modifier-border)");
		expect(boxBorderCss({ ...blankLook(), boxBorderColor: "red", boxBorderStyle: "dashed" })).toBe("1px dashed red");
		expect(boxBorderCss({ ...blankLook(), boxBorder: 0, boxBorderColor: "red" })).toBe("none");
		const { props } = lookCss({ ...blankLook(), boxRadius: 0, boxShadow: "strong", boxMatte: 8, boxBackground: "#fff" });
		expect(props).toMatchObject({ "--lm-box-border": "", "--lm-box-radius": "0px", "--lm-box-shadow": "var(--shadow-l)", "--lm-box-matte": "8px", "--lm-box-background": "#fff" });
		expect(lookLines({ ...blankLook(), boxBorder: 0, boxPicture: "gilt.png" }, (s) => s)).toEqual(["look:", "  border: 0", "  border-picture: gilt.png"]);
	});

	it("goes round the block with landmarks' colors, and onto notes", () => {
		const source = ["picture: p.png", "look:", "  pin: small", "  labels: pointed", "  label-color: \"#222\"", "landmarks:", "  - at: 1, 2", "    label: Inn", "    color: crimson"].join("\n");
		const { block, problems } = readSceneBlock(source);
		expect(problems).toEqual([]);
		if (block?.kind !== "scene") throw new Error("not a scene");
		expect(block.look).toMatchObject({ pin: "small", labels: "pointed", labelColor: "#222" });
		expect(block.landmarks[0].color).toBe("crimson");
		const text = writeScene(block);
		expect(text).toContain("look:\n  pin: small\n  labels: pointed\n  label-color: \"#222\"\n");
		expect(readSceneBlock(text).block).toEqual(block);
		expect(noteProperties(block.landmarks[0], "[[Map]]", "Inn")["anv-landmark-color"]).toBe("crimson");
		const note = readNoteLandmark({ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-color": "#0a0" }, { path: "Inn.md", basename: "Inn" });
		expect("landmark" in note && note.landmark.color).toBe("#0a0");
	});

	it("writes nothing for a look that sets nothing", () => {
		const { block } = readSceneBlock("picture: p.png\nlook:\n  pin: medium\n");
		if (block?.kind !== "scene" || !block.look) throw new Error("not a scene");
		block.look.pin = null;
		expect(isBlankLook(block.look)).toBe(true);
		expect(writeScene(block)).not.toContain("look");
	});

	it("reads saved settings, dropping what's wrong", () => {
		expect(readSavedLook({ pin: "huge", color: "#123456", labelSize: 99, lift: false })).toEqual({ ...blankLook(), color: "#123456", lift: false });
		expect(readSavedLook(null)).toEqual(blankLook());
	});
});

describe("built-in units, your way", () => {
	afterEach(() => setUnitTweaks({}));

	it("rename a unit and keep its old spellings", () => {
		setUnitTweaks({ meter: { name: "metre", plural: "", hidden: false } });
		const units = new Units();
		expect(units.find("m")?.def.name).toBe("metre");
		expect(units.find("metres")?.def.name).toBe("metre");
		expect(units.find("meters")?.def.name).toBe("metre");
		expect(units.find("Meter")?.def.name).toBe("metre");
	});

	it("leave a hidden unit out of the menus, but still read it", () => {
		setUnitTweaks({ "nautical mile": { name: "", plural: "", hidden: true } });
		const units = new Units();
		const mile = units.find("mi");
		const nmi = units.find("nmi");
		if (!mile || !nmi) throw new Error("missing");
		expect(units.family(mile).map((u) => u.def.symbol)).not.toContain("nmi");
		expect(units.family(nmi).map((u) => u.def.symbol)).toContain("nmi");
	});

	it("rename a unit of time, and times use it", () => {
		setUnitTweaks({ day: { name: "march", plural: "marches", hidden: false } });
		const times = timeUnitsFor([], 8);
		expect(durationText(8 * 3600 * 2 + 3600, times)).toBe("2 marches 1 h");
		expect(times.find("day")?.def.name).toBe("march");
		expect(times.find("d")?.def.name).toBe("march");
		expect(times.find("week")?.factor).toBe(7 * 8 * 3600);
		expect(new Units([{ name: "tenday", plural: "", symbol: "", equals: { amount: 10, unit: "day" } }], timeBase(8)).problems).toEqual([]);
	});

	it("are read from settings only for built-in units", () => {
		expect(readUnitTweaks({ meter: { name: "metre", hidden: "yes" }, day: { hidden: true, name: "sol" }, league: { name: "x" }, mile: {} })).toEqual({
			meter: { name: "metre", plural: "", hidden: false },
			day: { name: "sol", plural: "", hidden: false },
		});
	});

	it("saved under the old British names, are read as today's", () => {
		expect(readUnitTweaks({ kilometre: { hidden: true }, metre: { name: "metre" } })).toEqual({
			kilometer: { name: "", plural: "", hidden: true },
			meter: { name: "metre", plural: "", hidden: false },
		});
	});
});

describe("label positions and when labels show", () => {
	it("reads a position in any order or spelling", () => {
		expect(readLabelPosition("top left")).toBe("top-left");
		expect(readLabelPosition("Left-Top")).toBe("top-left");
		expect(readLabelPosition("below")).toBe("bottom");
		expect(readLabelPosition("bottom_right")).toBe("bottom-right");
		expect(readLabelPosition("left right")).toBeNull();
		expect(readLabelPosition("middle")).toBeNull();
		expect(readLabelPosition("")).toBeNull();
	});

	it("turns a position into which way the label sits", () => {
		expect(labelOffset("top-left")).toEqual({ x: -1, y: -1 });
		expect(labelOffset("right")).toEqual({ x: 1, y: 0 });
		expect(labelOffset("bottom")).toEqual({ x: 0, y: 1 });
	});

	it("reads persistent, on hover and on click", () => {
		expect(readLookValue("labels", "persistent")).toEqual({ value: "always" });
		expect(readLookValue("labels", "on hover")).toEqual({ value: "pointed" });
		expect(readLookValue("labels", "On click")).toEqual({ value: "clicked" });
		expect(readLookValue("labels", "clicked")).toEqual({ value: "clicked" });
		expect("problem" in readLookValue("labels", "sometimes")).toBe(true);
	});

	it("gives a scene's position and On click to its viewer", () => {
		const look = readLook({ labels: "clicked", "label-position": "top-right" }, () => undefined) ?? blankLook();
		const css = lookCss(look);
		expect(css.props["--lm-look-label-x"]).toBe("1");
		expect(css.props["--lm-look-label-y"]).toBe("-1");
		expect(css.classes["is-labels-clicked"]).toBe(true);
		expect(lookCss(blankLook()).props["--lm-look-label-x"]).toBe("");
		expect(lookLines(look, (s) => s)).toContain("  label-position: top-right");
	});

	it("gives a landmark's own label settings to its mark", () => {
		const css = labelLookCss({ labels: "never", labelPosition: "left", labelColor: "red", labelBackground: "none", labelFont: "", labelSize: 12 });
		expect(css.props).toMatchObject({ "--lm-mark-label-x": "-1", "--lm-mark-label-y": "0", "--lm-mark-label-color": "red", "--lm-mark-label-size": "12px" });
		expect(css.classes).toMatchObject({ "is-label-bare": true, "has-label-shown": true, "is-label-never": true, "has-label-background": false });
	});
});
