import { describe, expect, it } from "vitest";
import {
	DEFAULT_STYLE,
	withRecentColor,
	textBox,
	DrawShape,
	draggedBox,
	drawingSvg,
	emptyDrawing,
	hitsShape,
	isBoxKind,
	movedShape,
	outline,
	plainColor,
	readDrawing,
	shapeAt,
	shapePath,
	thinned,
} from "../src/drawing/model";

const shape = (s: Partial<DrawShape>): DrawShape => ({
	kind: "path",
	points: [],
	closed: s.kind !== undefined && isBoxKind(s.kind),
	rotation: 0,
	style: { ...DEFAULT_STYLE },
	...s,
});
const size = { width: 200, height: 100 };

describe("drawings as SVG", () => {
	it("write each shape as a path that says what it is, and read them back", () => {
		const drawing = {
			...emptyDrawing(size),
			shapes: [
				shape({ points: [{ x: 1, y: 2 }, { x: 30, y: 40 }] }),
				shape({ kind: "rect", points: [{ x: 10, y: 10 }, { x: 50, y: 30 }], rotation: 15, style: { stroke: "#000", width: 2, fill: "#ff0" } }),
				shape({ kind: "ellipse", points: [{ x: 0, y: 0 }, { x: 40, y: 20 }], style: { stroke: "", width: 1, fill: "rgba(0,0,0,0.5)" } }),
				shape({ kind: "path", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], closed: true }),
			],
		};
		const svg = drawingSvg(drawing);
		expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="200" height="100" viewBox="0 0 200 100">/);
		expect(svg).toContain('data-lm-shape="{&quot;kind&quot;:&quot;path&quot;');
		expect(svg).toContain('fill="#ff0"');
		expect(readDrawing(svg, { width: 1, height: 1 })).toEqual(drawing);
	});

	it("keep what another app drew, and leave it as written", () => {
		const file = [
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 150">',
			'  <g id="theirs"><circle cx="5" cy="5" r="4"/></g>',
			'  <path d="M0 0L5 5" fill="none" stroke="#000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" data-lm-shape="{&quot;kind&quot;:&quot;path&quot;,&quot;points&quot;:[[0,0],[5,5]]}"/>',
			"</svg>",
		].join("\n");
		const drawing = readDrawing(file, size);
		expect(drawing.size).toEqual({ width: 300, height: 150 });
		expect(drawing.shapes).toHaveLength(1);
		expect(drawing.shapes[0].style).toEqual({ stroke: "#000", width: 3, fill: "" });
		expect(drawing.foreign).toBe('  <g id="theirs"><circle cx="5" cy="5" r="4"/></g>');
		const again = drawingSvg(drawing);
		expect(again).toContain('<g id="theirs"><circle cx="5" cy="5" r="4"/></g>');
		expect(readDrawing(again, size)).toEqual(drawing);
	});

	it("read a file that isn't an SVG as an empty drawing of the picture's size", () => {
		expect(readDrawing("not a picture", size)).toEqual(emptyDrawing(size));
	});

	it("skip a shape whose data can't be read, keeping it as written", () => {
		const bad = '<path d="M0 0" data-lm-shape="{oops"/>';
		const drawing = readDrawing(`<svg width="10" height="10">${bad}</svg>`, size);
		expect(drawing.shapes).toEqual([]);
		expect(drawing.foreign).toBe(bad);
	});
});

describe("shapes", () => {
	it("draw a box shape's outline, turned about its middle", () => {
		const square = shape({ kind: "rect", points: [{ x: 0, y: 0 }, { x: 10, y: 10 }], rotation: 90 });
		const points = outline(square).points.map((p) => ({ x: Math.round(p.x) + 0, y: Math.round(p.y) + 0 }));
		expect(points).toEqual([{ x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0 }]);
		expect(outline(shape({ kind: "hexagon", points: [{ x: 0, y: 0 }, { x: 40, y: 20 }] })).points).toHaveLength(6);
		expect(outline(shape({ kind: "triangle", points: [{ x: 0, y: 0 }, { x: 40, y: 20 }] })).points[0]).toEqual({ x: 20, y: 0 });
	});

	it("write an ellipse as two arcs and a lone point as a dot", () => {
		expect(shapePath(shape({ kind: "ellipse", points: [{ x: 0, y: 0 }, { x: 40, y: 20 }] }))).toBe("M0 10A20 10 0 1 0 40 10A20 10 0 1 0 0 10Z");
		expect(shapePath(shape({ points: [{ x: 3, y: 4 }] }))).toBe("M3 4h0");
	});

	it("are hit on their line, or inside when filled", () => {
		const line = shape({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], style: { stroke: "#000", width: 4, fill: "" } });
		expect(hitsShape(line, { x: 50, y: 5 }, 4)).toBe(true);
		expect(hitsShape(line, { x: 50, y: 9 }, 4)).toBe(false);
		const box = shape({ kind: "rect", points: [{ x: 0, y: 0 }, { x: 50, y: 50 }], style: { stroke: "#000", width: 2, fill: "" } });
		expect(hitsShape(box, { x: 25, y: 25 }, 2)).toBe(false);
		expect(hitsShape({ ...box, style: { ...box.style, fill: "#fff" } }, { x: 25, y: 25 }, 2)).toBe(true);
		const drawing = { ...emptyDrawing(size), shapes: [line, { ...box, style: { ...box.style, fill: "#fff" } }] };
		expect(shapeAt(drawing, { x: 10, y: 1 }, 2)).toBe(1);
		expect(shapeAt(drawing, { x: 90, y: 1 }, 2)).toBe(0);
		expect(shapeAt(drawing, { x: 190, y: 90 }, 2)).toBe(-1);
	});

	it("move, thin and drag out", () => {
		expect(movedShape(shape({ points: [{ x: 1, y: 1 }] }), 2, 3).points).toEqual([{ x: 3, y: 4 }]);
		const free = [0, 1, 2, 3, 10, 11, 20].map((x) => ({ x, y: 0 }));
		expect(thinned(free, 5).map((p) => p.x)).toEqual([0, 10, 20]);
		expect(draggedBox({ x: 0, y: 0 }, { x: 10, y: 4 }, true, "rect")).toEqual([{ x: 0, y: 0 }, { x: 10, y: 10 }]);
		const tri = draggedBox({ x: 0, y: 0 }, { x: -20, y: 5 }, true, "triangle");
		expect(tri[1].x).toBe(-20);
		expect(tri[1].y).toBeCloseTo(17.32, 2);
	});
});

describe("drawing colors", () => {
	it("keep a palette color as its value", () => {
		expect(plainColor("var(--anvil-color-rust, #a33b2a)")).toBe("#a33b2a");
		expect(plainColor("var(--x, rgb(1, 2, 3))")).toBe("rgb(1, 2, 3)");
		expect(plainColor("#123")).toBe("#123");
	});
});

describe("recent colors", () => {
	it("puts the color used first, once, whatever its case", () => {
		expect(withRecentColor(["#112233", "#AABBCC", "red"], "#aabbcc")).toEqual(["#aabbcc", "#112233", "red"]);
	});

	it("drops the oldest past the limit", () => {
		expect(withRecentColor(["a", "b", "c"], "d", 3)).toEqual(["d", "a", "b"]);
	});

	it("doesn't keep no color", () => {
		expect(withRecentColor(["red"], "  ")).toEqual(["red"]);
	});
});

describe("text in a drawing", () => {
	const text: DrawShape = {
		kind: "text",
		points: [{ x: 100, y: 50 }],
		closed: false,
		rotation: 30,
		style: { stroke: "#ffffff", width: 3, fill: "#222222" },
		text: { value: "Old <mill> & weir\nNorth bank", size: 20, font: "serif" },
	};

	it("is written as text, a line to a tspan, escaped", () => {
		const svg = drawingSvg({ size: { width: 400, height: 300 }, shapes: [text], foreign: "" });
		expect(svg).toContain('<text x="100" y="50" font-size="20" font-family="serif" fill="#222222" stroke="#ffffff" stroke-width="3"');
		expect(svg).toContain('transform="rotate(30 100 50)"');
		expect(svg).toContain(">Old &lt;mill&gt; &amp; weir</tspan>");
		expect(svg).toContain('<tspan x="100" dy="24">North bank</tspan>');
	});

	it("reads back as it was, beside what another app drew", () => {
		const svg = drawingSvg({ size: { width: 400, height: 300 }, shapes: [text], foreign: '  <text x="1" y="2">Theirs</text>' });
		const read = readDrawing(svg, { width: 1, height: 1 });
		expect(read.shapes).toEqual([text]);
		expect(read.foreign).toBe('  <text x="1" y="2">Theirs</text>');
	});

	it("is hit anywhere in its box, turned with it", () => {
		const flat = { ...text, rotation: 0 };
		const box = textBox(flat);
		expect(box.lines).toEqual(["Old <mill> & weir", "North bank"]);
		expect(box.h).toBeCloseTo(48);
		expect(hitsShape(flat, { x: 110, y: 60 }, 1)).toBe(true);
		expect(hitsShape(flat, { x: 90, y: 60 }, 1)).toBe(false);
		// Turned 90°, it hangs down from its corner, to the left.
		const down = { ...text, rotation: 90 };
		expect(hitsShape(down, { x: 90, y: 60 }, 1)).toBe(true);
		expect(outline(down).points[0]).toEqual({ x: 100, y: 50 });
	});

	it("moves by its corner", () => {
		expect(movedShape(text, 5, -5).points).toEqual([{ x: 105, y: 45 }]);
	});

	it("isn't read without words, or with an unknown font", () => {
		const blank = drawingSvg({ size: { width: 10, height: 10 }, shapes: [{ ...text, text: { value: "  ", size: 20, font: "serif" } }], foreign: "" });
		expect(readDrawing(blank, { width: 1, height: 1 }).shapes).toEqual([]);
		const odd = drawingSvg({ size: { width: 10, height: 10 }, shapes: [text], foreign: "" }).replace("&quot;serif&quot;", "&quot;Papyrus&quot;");
		expect(readDrawing(odd, { width: 1, height: 1 }).shapes[0].text?.font).toBe("sans-serif");
	});
});
