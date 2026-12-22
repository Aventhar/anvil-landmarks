/**
 * The scene editor's Selected pane for a landmark in the block and for a note landmark: its
 * place, label, icon, link, review status, terrain and style, and making it a note.
 */

import { Notice, Setting, TextComponent } from "obsidian";
import { freeLandmarkId, landmarkLinkUrl, sceneIdFor } from "../landmark-link";
import { BlockLandmark } from "../scene/types";
import { measuring } from "../measure/current";
import { figures, figuresText, lengthText, sceneRuler } from "../measure/measure";
import { travelText, travelTimes } from "../measure/travel";
import { costText, DEFAULT_ROAD_WIDTH, findTerrain, hasTerrain, routeTerrain, terrainRegions, terrainText } from "../measure/terrain";
import { pathLength } from "../view/shapes";
import { iconText } from "../scene/write";
import { readIcon } from "../scene/values";
import { zoomField } from "../zoom-field";
import { blankLabelLook, blankLook, isBlankLabelLook, LabelLook, Look, mergeLooks, PIN_NAMES, PIN_SHAPE_NAMES, PIN_SHAPES, PIN_SIZES, PinShape, PinSize } from "../look";
import { drawLookRows, lookRows } from "../look-fields";
import { landmarkName, layerLocked } from "./draft";
import { lockedFields } from "../locked-fields";
import { addColorSwatch, colorName } from "../color-field";
import { KEEP_DESCRIPTION } from "../kit/ui/fields";
import { EditorState } from "./editor";
import type { SceneEditor } from "./editor";

/** The Selected pane for a landmark or a note landmark. */
export class LandmarkFields {
	constructor(private editor: SceneEditor) {}

	/**
	 * A landmark in the block: its pin, then its label, then where it is, then what it
	 * links to and what's done with it.
	 */
	landmarkFields(el: HTMLElement, index: number): void {
		const state = this.editor.state as EditorState;
		const { draft } = state;
		const landmark = draft.landmarks[index];
		el.createDiv({ cls: "lm-editor-pane-title", text: "Landmark" });

		this.pinFields(el, landmark);
		new Setting(el)
			.setName("Pin label text")
			.setDesc("Shown beside it, and the answer in study mode.")
			.addText((t) =>
				t.setValue(landmark.label).onChange((value) => {
					landmark.label = value.trim();
					this.editor.changed();
				})
			);
		if (landmark.label) this.labelFields(el, landmark);
		this.whereFields(el, landmark);

		new Setting(el)
			.setName("Link to")
			.setDesc("A note, such as [[Port Halloway]], or a web address.")
			.addText((t) =>
				t.setValue(landmark.link).onChange((value) => {
					landmark.link = value.trim();
					this.editor.changed(false, false);
				})
			);
		this.copyLinkField(el, () => {
			if (!landmark.id) {
				landmark.id = freeLandmarkId(draft, landmark.label || landmarkName(landmark));
				this.editor.changed(false, false);
			}
			return { landmark: landmark.id, landmarkNote: "" };
		});
		new Setting(el)
			.setName("Create note")
			.setDesc(
				"A note of its own, beside the scene's note, placed here by its properties: its label becomes " +
					"the note's name, and its link goes in the note. Created when you save."
			)
			.addButton((b) => b.setButtonText("Create associated note").onClick(() => this.editor.makeItANote(index)));
		this.reviewField(el, landmark);
		this.otherNamesField(el, landmark, "Other names study mode counts as right, separated by commas.");
	}

	/**
	 * Copy link: a link that opens the scene's tab on the landmark. What it needs, an id
	 * for a block landmark or for a scene past the note's first, is given in the draft.
	 */
	private copyLinkField(el: HTMLElement, named: () => { landmark: string; landmarkNote: string }): void {
		new Setting(el)
			.setName("Copy link")
			.setDesc("A link that opens this scene on the landmark, zoomed in, from any note or outside Obsidian.")
			.addButton((b) =>
				b.setButtonText("Copy to clipboard").onClick(() => {
					const state = this.editor.state as EditorState;
					const { draft, target } = state;
					const asked = named();
					if (!this.editor.host.noteIndex.isFirstScene(target.file.path, target.index) && !draft.id) {
						draft.id = sceneIdFor(target.index, []);
						this.editor.changed(false, false);
					}
					const link = { sceneNote: target.file.path, scene: draft.id, ...asked };
					void navigator.clipboard.writeText(landmarkLinkUrl(this.editor.app.vault.getName(), link)).then(() => {
						new Notice(this.editor.isDirty ? "Link copied. Save the scene for it to find the landmark." : "Link copied.");
					});
				})
			);
	}

	/** Other names study mode counts as right, at the end of a landmark's settings. */
	private otherNamesField(el: HTMLElement, landmark: BlockLandmark, desc: string): void {
		new Setting(el)
			.setName("Other landmark names")
			.setDesc(desc)
			.addText((t) =>
				t.setValue(landmark.aliases.join(", ")).onChange((value) => {
					landmark.aliases = value.split(",").map((a) => a.trim()).filter(Boolean);
					this.editor.changed(false, false);
				})
			);
	}

	/** A note landmark: the note, then the same as a block landmark's, its label the note's name unless set. */
	noteFields(el: HTMLElement, index: number): void {
		const state = this.editor.state as EditorState;
		const draft = state.notes[index];
		const { landmark } = draft;
		el.createDiv({ cls: "lm-editor-pane-title", text: "Note landmark" });

		const file = draft.created ? null : this.editor.app.vault.getFileByPath(landmark.note);
		const note = new Setting(el).setName("Note").setDesc(draft.created ? "A new note, created when you save." : landmark.note);
		note.settingEl.addClass(KEEP_DESCRIPTION);
		if (file) note.addExtraButton((b) => b.setIcon("file-text").setTooltip("Open the note").onClick(() => this.editor.host.openNote(file)));

		this.pinFields(el, landmark);
		new Setting(el)
			.setName(draft.created ? "Note name" : "Pin label text")
			.setDesc(
				draft.created
					? "The new note's name, and the landmark's label."
					: "Shown beside it, and the answer in study mode. Unset, it's the note's name."
			)
			.addText((t) => {
				const basename = file?.basename ?? "";
				t.setPlaceholder(basename).setValue(draft.created || landmark.label !== basename ? landmark.label : "");
				t.onChange((value) => {
					landmark.label = value.trim() || basename || "Landmark";
					this.editor.changed();
				});
			});
		if (landmark.label) this.labelFields(el, landmark);
		this.whereFields(el, landmark);

		if (!draft.created) this.copyLinkField(el, () => ({ landmark: "", landmarkNote: landmark.note }));
		this.reviewField(el, landmark);
		this.otherNamesField(el, landmark, "The note's aliases: other names study mode counts as right, separated by commas.");
		new Setting(el)
			.setName("Take it off the scene")
			.setDesc("Saving removes its landmark properties. The note itself stays, with everything else in it.")
			.addButton((b) =>
				b
					.setButtonText("Take it off")
					.setDisabled(layerLocked(state.draft, landmark.layer))
					.onClick(() => this.editor.deleteLandmark({ kind: "note", index }))
			);
	}

	/**
	 * Its pin, the same for a block landmark and a note: its color, the pin's background,
	 * size and shape, its icon and the icon's color, and a road's width.
	 */
	private pinFields(el: HTMLElement, landmark: BlockLandmark): void {
		const draft = (this.editor.state as EditorState).draft;
		// Only what has a pin: a point, or an area or path with an icon.
		const pinned = landmark.shape.kind === "point" || !!landmark.icon;
		new Setting(el)
			.setName("Primary color")
			.setDesc(
				landmark.color
					? `Its own: ${colorName(landmark.color)}, for its pin${landmark.shape.kind === "point" ? "" : " and outline"}.`
					: `The scene's color, from its style. Pick one to make this landmark stand out.`
			)
			.then((setting) =>
				addColorSwatch(setting, {
					app: this.editor.app,
					title: "Primary color",
					value: landmark.color,
					unset: draft.look?.color || this.editor.host.data.look.color || "var(--interactive-accent)",
					pick: (value) => {
						landmark.color = value;
						this.editor.changed(false, false);
						this.editor.renderSelected();
					},
				})
			)
			.addExtraButton((b) =>
				b
					.setIcon("rotate-ccw")
					.setTooltip("Back to the scene's color")
					.setDisabled(!landmark.color)
					.onClick(() => {
						landmark.color = "";
						this.editor.changed(true, false);
						this.editor.renderSelected();
					})
			);
		if (pinned) {
			this.pinColorField(el, landmark, "pinBackground", "Background color", "Inside its pin, behind the icon.", "var(--background-primary)");
			const scenes = PIN_NAMES[draft.look?.pin ?? this.editor.host.data.look.pin ?? "medium"];
			new Setting(el)
				.setName("Size")
				.setDesc("Its pin and icon. Make the capital bigger than the villages, or a minor note smaller.")
				.addDropdown((d) => {
					d.addOption("", `Scene's (${scenes})`);
					for (const size of PIN_SIZES) d.addOption(size, PIN_NAMES[size]);
					d.setValue(landmark.size ?? "").onChange((value) => {
						landmark.size = (value || null) as PinSize | null;
						this.editor.changed(true, false);
					});
				});
			const sceneShape = PIN_SHAPE_NAMES[draft.look?.pinShape ?? this.editor.host.data.look.pinShape ?? "round"];
			new Setting(el)
				.setName("Shape")
				.setDesc("Its pin's outline. Tell kinds of places apart at a glance: towns round, dungeons diamonds.")
				.addDropdown((d) => {
					d.addOption("", `Scene's (${sceneShape})`);
					for (const shape of PIN_SHAPES) d.addOption(shape, PIN_SHAPE_NAMES[shape]);
					d.setValue(landmark.pinShape ?? "").onChange((value) => {
						if (value) landmark.pinShape = value as PinShape;
						else delete landmark.pinShape;
						this.editor.changed(true, false);
					});
				});
		}

		const icon = new Setting(el).setName("Icon").setDesc("Such as lucide:anchor, or an emoji.");
		let iconInput: TextComponent | null = null;
		icon.addText((t) => {
			iconInput = t;
			t.setPlaceholder("lucide:map-pin").setValue(landmark.icon ? iconText(landmark.icon) : "");
			t.onChange((value) => {
				const text = value.trim();
				const read = text ? readIcon(text) : null;
				const valid = read === null || "value" in read;
				t.inputEl.toggleClass("lm-invalid", !valid);
				icon.settingEl.toggleClass(KEEP_DESCRIPTION, !valid);
				icon.setDesc(valid ? "Such as lucide:anchor, or an emoji." : read && "problem" in read ? `This ${read.problem}` : "");
				if (!valid) return;
				landmark.icon = read && "value" in read ? read.value : null;
				this.editor.changed(false, false);
			});
		});
		icon.addExtraButton((b) =>
			b
				.setIcon("smile-plus")
				.setTooltip("Choose an icon")
				.onClick(() =>
					this.editor.host.pickIcon(landmark.icon, (picked) => {
						iconInput?.setValue(iconText(picked));
						iconInput?.inputEl.removeClass("lm-invalid");
						icon.settingEl.removeClass(KEEP_DESCRIPTION);
						icon.setDesc("Such as lucide:anchor, or an emoji.");
						landmark.icon = picked;
						this.editor.changed(false, false);
						// An area or a path given its first icon gets a pin, and the pin's fields.
						if (!pinned) this.editor.renderSelected();
					})
				)
		);
		if (pinned) this.pinColorField(el, landmark, "iconColor", "Icon color", "Drawn icons only: emoji and pictures keep their colors.", "var(--text-normal)");
		if (landmark.shape.kind === "path" && landmark.terrain) this.lineWidthField(el, landmark);
	}

	/** Where it is, the same for a block landmark and a note: its layer, place, zooms and terrain. */
	private whereFields(el: HTMLElement, landmark: BlockLandmark): void {
		const { draft } = this.editor.state as EditorState;
		const locked = layerLocked(draft, landmark.layer);
		if (locked) el.createDiv({ cls: "lm-editor-hint", text: `On ${landmark.layer}, which is locked: it can't be moved, reshaped or taken off until the layer is unlocked.` });
		new Setting(lockedFields(el, locked))
			.setName("On layer")
			.setDesc("Shown and hidden with its layer.")
			.addDropdown((d) => {
				// Top layer first, as the tree lists them; the picture itself is under them all.
				for (const layer of [...draft.layers].reverse()) d.addOption(layer.name, layer.name);
				d.addOption("", "On the picture");
				d.setValue(landmark.layer).onChange((value) => {
					landmark.layer = value;
					this.editor.changed(true);
				});
			});

		const { shape } = landmark;
		const { units, decimals } = measuring();
		const measured = shape.kind === "point" ? [] : figures(shape.kind, shape.points, sceneRuler(draft, units), decimals);
		const notes = (this.editor.state as EditorState).notes.map((n) => n.landmark);
		const terrain = shape.kind === "path" ? routeTerrain(shape.points, terrainRegions([...draft.landmarks, ...notes])) : [];
		const through = hasTerrain(terrain) ? ` Through ${terrainText(terrain, measuring().terrains, sceneRuler(draft, units), decimals)}.` : "";
		const travel = shape.kind === "path" ? travelText(travelTimes(pathLength(shape.points), draft, measuring(), terrain)) : "";
		new Setting(el)
			.setClass(KEEP_DESCRIPTION)
			.setName("Position")
			.setDesc(
				shape.kind === "point"
					? `A point at ${Math.round(shape.at.x)}, ${Math.round(shape.at.y)}.`
					: `${shape.kind === "area" ? "An area" : "A path"} through ${shape.points.length} points. ${figuresText(shape.kind === "path" ? measured.slice(0, 1) : measured)}.${through}${travel ? ` ${travel}.` : ""}`
			);
		zoomField(el, "landmark", landmark.zoom, (range) => {
			landmark.zoom = range;
			this.editor.changed(true, false);
		});
		if (shape.kind !== "point") this.terrainField(el, landmark);
	}

	/** A pin's own color, over the scene's: its background or its icon's. */
	private pinColorField(el: HTMLElement, landmark: BlockLandmark, field: "pinBackground" | "iconColor", name: string, what: string, theme: string): void {
		const draft = (this.editor.state as EditorState).draft;
		const scenes = draft.look?.[field] || this.editor.host.data.look[field];
		const own = landmark[field];
		new Setting(el)
			.setName(name)
			.setDesc(own ? `Its own: ${colorName(own)}. ${what}` : `The scene's${scenes ? `: ${colorName(scenes)}` : ", from its style"}. ${what}`)
			.then((setting) =>
				addColorSwatch(setting, {
					app: this.editor.app,
					title: name,
					value: own ?? "",
					unset: scenes || theme,
					pick: (value) => {
						landmark[field] = value;
						this.editor.changed(false, false);
						this.editor.renderSelected();
					},
				})
			)
			.addExtraButton((b) =>
				b
					.setIcon("rotate-ccw")
					.setTooltip(`Back to the scene's ${name.toLowerCase()}`)
					.setDisabled(!own)
					.onClick(() => {
						delete landmark[field];
						this.editor.changed(true, false);
						this.editor.renderSelected();
					})
			);
	}

	/** Its place in a review: a number, and open or resolved. */
	private reviewField(el: HTMLElement, landmark: BlockLandmark): void {
		new Setting(el)
			.setName("Review")
			.setDesc("For comments pinned to the picture: open until they're dealt with. Its number shows on its pin.")
			.addText((t) =>
				t
					.setPlaceholder("No.")
					.setValue(landmark.number)
					.onChange((value) => {
						landmark.number = value.trim();
						this.editor.changed(false, false);
					})
					.inputEl.addClass("lm-review-number")
			)
			.addDropdown((d) =>
				d
					.addOptions({ "": "Not in a review", open: "Open", resolved: "Resolved" })
					.setValue(landmark.status ?? "")
					.onChange((value) => {
						landmark.status = value === "open" || value === "resolved" ? value : null;
						this.editor.changed(false, false);
					})
			);
	}

	/** A landmark's own label settings, each over the scene's look: how it looks, when it shows, and where. */
	private labelFields(el: HTMLElement, landmark: BlockLandmark): void {
		const draft = (this.editor.state as EditorState).draft;
		const rowsEl = el.createDiv();
		// The look's label fields, over the scene's merged look; written back as the landmark's own.
		const look: Look = { ...blankLook(), ...(landmark.labelLook ?? {}) };
		const draw = (): void => {
			rowsEl.empty();
			drawLookRows(
				rowsEl,
				lookRows(
					{
						app: this.editor.app,
						look,
						under: mergeLooks(this.editor.host.data.look, draft.look),
						underName: "scene's",
						fonts: () => this.editor.host.fontFamilies(),
						changed: (redraw) => {
							const own = blankLabelLook();
							for (const key of Object.keys(own) as Array<keyof LabelLook>) (own as Record<string, unknown>)[key] = look[key];
							landmark.labelLook = isBlankLabelLook(own) ? null : own;
							this.editor.changed(false, false);
							if (redraw) draw();
						},
					},
					"label"
				)
			);
		};
		draw();
	}

	/** An area's or a path's terrain: with one, a path is a road. */
	private terrainField(el: HTMLElement, landmark: BlockLandmark): void {
		const { terrains } = measuring();
		const path = landmark.shape.kind === "path";
		const known = findTerrain(terrains, landmark.terrain);
		new Setting(el)
			.setName("Terrain")
			.setDesc(
				path
					? "A path with a terrain is a road: travel along it goes at the terrain's cost. Terrains are set in Settings."
					: "Travel through it goes at the terrain's cost. Where areas overlap, the smallest counts. Terrains are set in Settings."
			)
			.addDropdown((d) => {
				d.addOption("", "None");
				for (const t of terrains) d.addOption(t.name, `${t.name} (${costText(t.cost)})`);
				if (landmark.terrain && !known) d.addOption(landmark.terrain, `${landmark.terrain} (not in Settings)`);
				d.setValue(known?.name ?? landmark.terrain).onChange((value) => {
					landmark.terrain = value;
					if (!value) landmark.width = null;
					this.editor.changed(false, false);
					this.editor.renderSelected();
				});
			});
	}

	/** A road's width: a path with a terrain, drawn as a band this wide that routes within travel on. */
	private lineWidthField(el: HTMLElement, landmark: BlockLandmark): void {
		const { units, decimals } = measuring();
		const ruler = sceneRuler((this.editor.state as EditorState).draft, units);
		const widthDesc = (w: number): string =>
			`How wide the road is, in picture pixels${ruler.scaled ? `: ${lengthText(w, ruler, decimals)} across` : ""}. Routes within it travel on the road. Empty for ${DEFAULT_ROAD_WIDTH} px.`;
		const width = new Setting(el).setName("Line width").setDesc(widthDesc(landmark.width ?? DEFAULT_ROAD_WIDTH));
		width.addText((t) => {
			t.inputEl.type = "number";
			t.inputEl.min = "1";
			t.setPlaceholder(String(DEFAULT_ROAD_WIDTH))
				.setValue(landmark.width ? String(landmark.width) : "")
				.onChange((value) => {
					const n = Number(value);
					landmark.width = value.trim() && n > 0 ? n : null;
					width.setDesc(widthDesc(landmark.width ?? DEFAULT_ROAD_WIDTH));
					this.editor.changed(false, false);
				});
		});
	}
}
