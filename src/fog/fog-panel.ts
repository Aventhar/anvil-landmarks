/**
 * Clearing fog: a panel over the picture with the tools (clear an area, brush fog
 * away, brush it back), the brush's size, Undo and Cover everything. The viewer does
 * the clearing; this keeps the choices. While it's open the fog shows faintly, so
 * whoever runs the game sees what's under it.
 */

import { setIcon } from "obsidian";
import { FogContent, Layer } from "../scene/types";
import { fogText } from "./fog";

export type FogTool = "areas" | "clear" | "cover";

const TOOLS: Array<{ tool: FogTool; icon: string; name: string; hint: string }> = [
	{ tool: "areas", icon: "pointer", name: "Areas", hint: "Click an area to clear it, or click a cleared one to cover it again." },
	{ tool: "clear", icon: "eraser", name: "Clear", hint: "Drag over the fog to clear it. A click clears a spot." },
	{ tool: "cover", icon: "paintbrush", name: "Cover", hint: "Drag to put fog back." },
];

/** Brush sizes, on screen, in pixels. */
export const BRUSH_MIN = 10;
export const BRUSH_MAX = 240;

/** What's kept while fog is being cleared, so the panel comes back when the scene is drawn again. */
export interface FogSession {
	layer: string;
	tool: FogTool;
	brush: number;
}

export interface FogPanelHost {
	parent: HTMLElement;
	/** The scene's fog layers. */
	layers(): Array<Layer & { content: FogContent }>;
	/** Another layer chosen, or another tool or brush: the session changed. */
	changed(session: FogSession): void;
	canUndo(): boolean;
	undo(): void;
	coverAll(): void;
	/** The panel closed. */
	closed(): void;
}

export class FogPanel {
	private el: HTMLElement | null = null;

	constructor(
		private host: FogPanelHost,
		public session: FogSession
	) {}

	get open(): boolean {
		return this.el !== null;
	}

	show(): void {
		this.el ??= this.host.parent.createDiv({ cls: "lm-study lm-fog-panel", attr: { role: "region", "aria-label": "Fog" } });
		this.draw();
	}

	close(): void {
		if (!this.el) return;
		this.el.remove();
		this.el = null;
		this.host.closed();
	}

	/** Draws the panel again: after a change, so Undo and the layer's summary are right. */
	draw(): void {
		const el = this.el;
		if (!el) return;
		el.empty();
		const head = el.createDiv({ cls: "lm-study-head" });
		head.createDiv({ cls: "lm-study-title", text: "Fog" });
		const close = head.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "Done clearing fog" } });
		setIcon(close, "x");
		close.addEventListener("click", () => this.close());

		const layers = this.host.layers();
		const layer = layers.find((l) => l.name === this.session.layer) ?? layers[0];
		if (!layer) {
			el.createDiv({ cls: "lm-study-text", text: "This scene has no fog layer. Add one in the scene editor." });
			return;
		}
		if (layers.length > 1) {
			const select = el.createEl("select", { cls: "dropdown", attr: { "aria-label": "Fog layer" } });
			for (const l of layers) select.createEl("option", { text: l.name, value: l.name });
			select.value = layer.name;
			select.addEventListener("change", () => this.set({ layer: select.value }));
		}
		el.createDiv({ cls: "lm-fog-summary", text: fogText(layer.content) });

		const tools = el.createDiv({ cls: "lm-fog-tools", attr: { role: "radiogroup", "aria-label": "Tool" } });
		for (const { tool, icon, name } of TOOLS) {
			const b = tools.createEl("button", { cls: "lm-fog-tool", attr: { role: "radio", "aria-checked": String(tool === this.session.tool) } });
			b.toggleClass("is-active", tool === this.session.tool);
			setIcon(b.createSpan(), icon);
			b.createSpan({ text: name });
			b.addEventListener("click", () => this.set({ tool }));
		}
		el.createDiv({ cls: "lm-study-hint", text: TOOLS.find((t) => t.tool === this.session.tool)?.hint ?? "" });

		if (this.session.tool !== "areas") {
			const row = el.createEl("label", { cls: "lm-fog-brush" });
			row.createSpan({ text: "Brush" });
			const slider = row.createEl("input", { type: "range", attr: { min: String(BRUSH_MIN), max: String(BRUSH_MAX), step: "2", "aria-label": "Brush size" } });
			slider.value = String(this.session.brush);
			slider.addEventListener("input", () => {
				this.session = { ...this.session, brush: Number(slider.value) };
				this.host.changed(this.session);
			});
		}

		const row = el.createDiv({ cls: "lm-tour-buttons" });
		const undo = row.createEl("button", { text: "Undo" });
		undo.disabled = !this.host.canUndo();
		undo.addEventListener("click", () => this.host.undo());
		const cover = row.createEl("button", { text: "Cover everything" });
		cover.disabled = layer.content.cleared.length === 0 && !layer.content.file;
		cover.addEventListener("click", () => this.host.coverAll());
		el.createDiv({ cls: "lm-study-hint", text: "Shown faintly while you work. A view that shows this layer sees it solid." });
	}

	private set(change: Partial<FogSession>): void {
		this.session = { ...this.session, ...change };
		this.host.changed(this.session);
		this.draw();
	}
}
