import { App, Notice, Plugin, PluginSettingTab, Setting, SettingDefinitionItem, SettingGroupItem } from "obsidian";
import { PaletteStore } from "./kit/palette-store";
import { drawPaletteRow } from "./kit/ui/color-picker";
import { SampleInstaller, SamplesModal } from "./samples-modal";
import { DEFAULT_ANVIL_FOLDER, cleanAnvilFolder } from "./kit/folders";
import { EditorMode, LandmarksData, MiddleButton, RightButton, ToolbarPlace, WheelZoom } from "./settings";
import { DECIMALS } from "./measure/measure";
import { UnitDef, Units, describeUnit, lengths, timeBase } from "./measure/units";
import { BuiltInUnitsModal, UnitModal } from "./unit-modal";
import { TravelModeDef } from "./measure/travel";
import { Definitions } from "./measure/exchange";
import { ExportModal, ImportFileModal, TravelModeModal, importFile, terrainSummary } from "./travel-modals";
import { TerrainModal } from "./terrain-modal";
import { TerrainDef, costText } from "./measure/terrain";
import { BUILT_IN_PRESETS, GridPreset, describePreset } from "./grid-presets";
import { GridPresetModal } from "./grid-modals";
import { lookRows } from "./look-fields";
import type { LandmarkIcon } from "./scene/types";
import { NOTE_PROPERTY_KEYS, NotePropertyKey, notePropertyName } from "./scene/note-landmark";

/** What each note property says, for its setting. */
const PROPERTY_HELP: Record<NotePropertyKey, [string, string]> = {
	on: ["On", "The scene a note's landmark is on, as a link: or a list of them, for a note on several scenes."],
	at: ["At", "Where a pin goes, as two numbers in picture pixels."],
	area: ["Area", "The corners of an area."],
	path: ["Path", "The points along a path."],
	icon: ["Icon", "The landmark's icon."],
	layer: ["Layer", "The layer it's on."],
	label: ["Label", "Its label, when not the note's name."],
	zoom: ["Zoom", "The zooms it shows at."],
	color: ["Color", "Its color."],
	size: ["Size", "Its pin size."],
	labelShown: ["Label shown", "When its label shows."],
	labelPosition: ["Label position", "Where its label sits."],
	labelColor: ["Label color", "Its label's color."],
	labelBackground: ["Label background", "Its label's background."],
	labelFont: ["Label font", "Its label's font."],
	labelSize: ["Label size", "Its label's text size."],
	status: ["Status", "Its review status."],
	number: ["Number", "Its number, for a review."],
	terrain: ["Terrain", "The terrain of an area or path, for travel times."],
	width: ["Width", "A path's width."],
};

/** The decimal places as the dropdown names them: words, as numbers would be put first. */
const DECIMAL_KEYS = ["auto", "none", "one", "two", "three"];

/** A setting's description, marked "Desktop only", as the suite marks what can't work on phones and tablets. */
function desktopOnly(text: string): DocumentFragment {
	return createFragment((frag) => {
		frag.createSpan({ cls: "lm-desktop-only", text: "Desktop only" });
		frag.appendText(text);
	});
}

export type SettingsHost = Plugin &
	SampleInstaller & {
		data: LandmarksData;
		save(): Promise<void>;
		toolsFolderUnavailable(): string | null;
		followsTools(): boolean;
		setAnvilFolder(value: unknown): Promise<void>;
		setUseToolsFolder(on: boolean): Promise<void>;
		exportsFolder(): string;
		fontFamilies(): string[];
		pickIcon(current: LandmarkIcon | null, done: (icon: LandmarkIcon) => void): void;
		/** Renames a note property, or changes the prefix; says why it can't. */
		renameNoteProperty(key: NotePropertyKey | "prefix", name: string): Promise<string | null>;
		/** The suite's palette, shared with every Anvil plugin. */
		palette: PaletteStore;
	};

/**
 * Anvil-Landmarks' settings: viewing and the editor first, then the look, measuring,
 * travel and grids, then sharing and files. Described as definitions, as in
 * Anvil-Layouts, so Obsidian draws them and its settings search finds them; each
 * group is a bordered card, as in every Anvil plugin.
 */
export class LandmarksSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: SettingsHost
	) {
		super(app, plugin);
	}

	/**
	 * The names of the properties a landmark note has. A name is taken when the field is
	 * left, not while it's typed; notes that use the name it had still work.
	 */
	private propertyItems(): SettingGroupItem[] {
		const { data } = this.plugin;
		const field = (key: NotePropertyKey | "prefix", value: string, placeholder: string) => (setting: Setting) => {
			setting.addText((text) => {
				text.setPlaceholder(placeholder).setValue(value);
				const take = (): void => {
					if (text.getValue().trim() === value.trim()) return;
					void this.plugin.renameNoteProperty(key, text.getValue()).then((problem) => {
						if (problem) new Notice(problem);
						this.update();
					});
				};
				text.inputEl.addEventListener("blur", take);
				text.inputEl.addEventListener("keydown", (event) => {
					if (event.key === "Enter") text.inputEl.blur();
				});
			});
		};
		return [
			{
				name: "Prefix",
				desc: "What every property's name starts with, as in every Anvil plugin: anv- unless you change it. Blank for none.",
				render: field("prefix", data.notePrefix, "anv-"),
			},
			...NOTE_PROPERTY_KEYS.map(
				(key): SettingGroupItem => ({
					name: PROPERTY_HELP[key][0],
					desc: PROPERTY_HELP[key][1],
					render: field(key, data.noteProperties[key] ?? "", notePropertyName(key, data.notePrefix)),
				})
			),
			{
				name: "Notes with an old name",
				desc: `Renaming a property doesn't leave notes behind: those that use a name it had still work. "Rename old landmark properties" gives them the names in use, and changes them in your bases too.`,
			},
		];
	}

	getControlValue(key: string): unknown {
		if (key === "editorMode") return this.plugin.data.editorMode;
		if (key === "toolbar") return this.plugin.data.toolbar;
		if (key === "wheel") return this.plugin.data.wheel;
		if (key === "middleButton") return this.plugin.data.middleButton;
		if (key === "rightButton") return this.plugin.data.rightButton;
		if (key === "folder") return cleanAnvilFolder(this.plugin.data.folder);
		if (key === "decimals") return DECIMAL_KEYS[DECIMALS.indexOf(this.plugin.data.decimals)];
		return undefined;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		// Saved, and moved, by the plugin: perhaps in Anvil-Tools.
		if (key === "folder") return this.plugin.setAnvilFolder(value);
		if (key === "editorMode") this.plugin.data.editorMode = value as EditorMode;
		if (key === "toolbar") this.plugin.data.toolbar = value as ToolbarPlace;
		if (key === "wheel") this.plugin.data.wheel = value as WheelZoom;
		if (key === "middleButton") this.plugin.data.middleButton = value as MiddleButton;
		if (key === "rightButton") this.plugin.data.rightButton = value as RightButton;
		if (key === "decimals") this.plugin.data.decimals = DECIMALS[Math.max(0, DECIMAL_KEYS.indexOf(String(value)))];
		await this.plugin.save();
	}

	/**
	 * The suite's palette, the same list as in every Anvil plugin's settings: named
	 * colors every color field offers. Changing one changes it everywhere.
	 */
	private colorsList(): SettingDefinitionItem {
		const { palette } = this.plugin;
		return {
			type: "list",
			heading: "Colors",
			emptyState:
				"Named colors every color field offers, at the top of its picker, in every Anvil " +
				"plugin. Change one here and everything using it follows.",
			addItem: palette.readOnly
				? undefined
				: {
						name: "Add color",
						action: () => {
							void palette.add("New color", "#888888").then(() => this.update());
						},
					},
			items: [
				...(palette.readOnly
					? [
							{
								name: "Saved by a newer version",
								desc: "An Anvil plugin newer than this one saved these colors. Update Anvil-Landmarks to change them.",
							},
						]
					: []),
				...palette.colors().map((color) => ({
					id: color.id,
					name: color.name,
					render: (setting: Setting) => {
						drawPaletteRow(setting, palette, color, {
							confirmDelete: () =>
								setting.settingEl.win.confirm(
									`Delete the color “${color.name}”? Everything using it, in every Anvil plugin, keeps its look: ` +
										"the color is written into each place it was used instead."
								),
							changed: () => this.update(),
						});
					},
				})),
			],
		};
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				type: "group",
				heading: "Viewing",
				cls: "lm-settings-card",
				items: [
					{
						name: "Toolbar",
						desc:
							"Where a scene's zoom buttons sit: over the picture, taking no room, or in a " +
							"strip of their own above or below it, so they never cover the picture. The " +
							"strip also shows the pointer's position.",
						control: {
							type: "dropdown",
							key: "toolbar",
							options: {
								over: "Over the picture",
								above: "In a strip above it",
								below: "In a strip below it",
							},
						},
					},
					{
						name: "Wheel in notes",
						desc:
							"In a note, whether the mouse wheel zooms a scene only with Ctrl or ⌘ held, so " +
							"the note still scrolls past it, or always. In a scene's own tab the wheel always zooms.",
						control: {
							type: "dropdown",
							key: "wheel",
							options: { modifier: "Zoom with Ctrl or ⌘", always: "Always zoom" },
						},
					},
					{
						name: "Middle mouse button",
						desc: "Dragging with the middle button pans the picture, wherever it starts. Or a middle click fits the whole picture.",
						control: {
							type: "dropdown",
							key: "middleButton",
							options: { pan: "Pan", fit: "Fit the whole picture", none: "Nothing" },
						},
					},
					{
						name: "Right mouse button",
						desc: "Dragging with the right button pans the picture, wherever it starts, in place of the menu.",
						control: {
							type: "dropdown",
							key: "rightButton",
							options: { pan: "Pan", none: "Nothing" },
						},
					},
				],
			},
			{
				type: "group",
				heading: "Editor",
				cls: "lm-settings-card",
				items: [
					{
						name: "Open the scene editor as",
						desc: desktopOnly(
							"A dialog sits over the workspace and closes when you are done. A window " +
								"can sit beside the note the scene is in. A tab sits among your notes. " +
								"On mobile, scenes are for viewing."
						),
						control: {
							type: "dropdown",
							key: "editorMode",
							options: {
								modal: "A dialog over Obsidian",
								window: "A separate window",
								tab: "A tab",
							},
						},
					},
				],
			},
			{
				type: "group",
				heading: "Samples",
				cls: "lm-settings-card",
				items: [
					{
						name: "Sample scenes",
						desc:
							"Five finished scenes with the notes around them: a map, a floor plan, a " +
							"garden, a photograph to study and a design review. Downloaded from " +
							"GitHub into a folder you choose.",
						render: (setting) => {
							setting.addButton((btn) =>
								btn.setButtonText("Install…").onClick(() => {
									new SamplesModal(this.app, this.plugin).open();
								})
							);
						},
					},
				],
			},
			{
				type: "group",
				heading: "Look",
				cls: "lm-settings-card",
				items: [
					{
						name: "Landmarks in every scene",
						desc: "Left as the theme's, each follows your theme. A scene can change any of these for itself, under Look in the scene editor's scene settings, and a landmark can have a color of its own.",
					},
					...lookRows({
						app: this.app,
						look: this.plugin.data.look,
						under: null,
						fonts: () => this.plugin.fontFamilies(),
						changed: (redraw) => {
							void this.plugin.save().then(() => {
								if (redraw) this.update();
							});
						},
					}),
				],
			},
			{
				type: "group",
				heading: "Box",
				cls: "lm-settings-card",
				items: [
					{
						name: "The box every scene shows in",
						desc: "Its border, a line or a picture, its corners, shadow, matte and background, like a block in Anvil-Layouts. A scene can change any of these for itself, under Box in the scene editor's scene settings.",
					},
					...lookRows(
						{
							app: this.app,
							look: this.plugin.data.look,
							under: null,
							fonts: () => this.plugin.fontFamilies(),
							changed: (redraw) => {
								void this.plugin.save().then(() => {
									if (redraw) this.update();
								});
							},
						},
						"box"
					),
				],
			},
			this.colorsList(),
			{
				type: "group",
				heading: "Measuring",
				cls: "lm-settings-card",
				items: [
					{
						name: "Decimal places",
						desc: "How exactly measurements are written. Automatic shows fewer the bigger the number: 3.25 m, 42.6 m, 1,200 km.",
						control: {
							type: "dropdown",
							key: "decimals",
							options: { auto: "Automatic", none: "None", one: "One", two: "Two", three: "Three" },
						},
					},
					this.builtInItem("length"),
					...this.unitItems("length"),
					{
						name: "Add a unit",
						desc:
							"The built-in units all convert to one another. Add your own: a league of 3 mi, a hex of 6 mi, or a unit of its " +
							"own for an invented world.",
						render: (setting) => {
							setting.addButton((btn) => btn.setButtonText("Add…").onClick(() => this.editUnit(null, "length")));
						},
					},
					this.builtInItem("time"),
					...this.timeUnitItems(),
					{
						name: "Add a unit of time",
						desc: "Add your own: a watch of 4 h, a turn of 10 min, a tenday.",
						render: (setting) => {
							setting.addButton((btn) => btn.setButtonText("Add…").onClick(() => this.editUnit(null, "time")));
						},
					},
				],
			},
			{
				type: "group",
				heading: "Travel",
				cls: "lm-settings-card",
				items: [
					...this.modeItems(),
					{
						name: "Add a travel mode",
						desc:
							"A way of traveling, with a speed in any units: 3 mph, 30 mi per day, 5 knots. " +
							"Scenes choose which modes they show, and measured paths say how long each takes.",
						render: (setting) => {
							setting.addButton((btn) => btn.setButtonText("Add…").onClick(() => this.editMode(null)));
						},
					},
					...this.terrainItems(),
					{
						name: "Add a terrain",
						desc:
							"Ground that slows travel or speeds it: forest ×2, a road ×0.5, water impassable. " +
							"Give areas a terrain, or a path one to make it a road, and travel through them counts at its cost.",
						render: (setting) => {
							setting.addButton((btn) => btn.setButtonText("Add…").onClick(() => this.editTerrain(null)));
						},
					},
				],
			},
			{
				type: "group",
				heading: "Grids",
				cls: "lm-settings-card",
				items: [
					{
						name: "Built-in presets",
						desc: `${BUILT_IN_PRESETS.map((p) => p.name).join("; ")}. Add a grid to a scene from any preset, in the editor or the scene sidebar.`,
					},
					...this.presetItems(),
					{
						name: "Add a grid preset",
						desc: "Cells, size and style kept under a name, to add to any scene. Or save a scene's grid as a preset from the editor.",
						render: (setting) => {
							setting.addButton((btn) => btn.setButtonText("Add…").onClick(() => this.editPreset(null)));
						},
					},
				],
			},
			{
				type: "group",
				heading: "Note properties",
				cls: "lm-settings-card",
				items: this.propertyItems(),
			},
			{
				type: "group",
				heading: "Import and export",
				cls: "lm-settings-card",
				items: [
					{
						name: "Units, travel modes, terrains and grids",
						desc: `Export some or all of your units, units of time, travel modes, terrains and grid presets to a file in ${this.plugin.exportsFolder()}, or import one. Importing never replaces yours without asking.`,
						render: (setting) => {
							setting.addButton((btn) =>
								btn.setButtonText("Export…").onClick(() => new ExportModal(this.app, this.definitions(), this.plugin.exportsFolder()).open())
							);
							setting.addButton((btn) =>
								btn.setButtonText("Import…").onClick(() =>
									new ImportFileModal(this.app, (file) => {
										void importFile(this.app, file, this.definitions(), async (definitions) => {
											Object.assign(this.plugin.data, {
												units: definitions.units,
												timeUnits: definitions.timeUnits,
												travel: definitions.travel,
												terrains: definitions.terrains,
												gridPresets: definitions.grids,
											});
											await this.plugin.save();
											this.update();
										});
									}).open()
								)
							);
						},
					},
				],
			},
			{
				type: "group",
				heading: "Files",
				cls: "lm-settings-card",
				items: [
					{
						name: "Use Anvil folder location from Anvil-Tools settings",
						desc: this.useToolsFolderDesc(),
						render: (setting) => {
							const unavailable = this.plugin.toolsFolderUnavailable();
							setting.addToggle((toggle) =>
								toggle
									.setValue(this.plugin.data.useToolsFolder)
									.setDisabled(unavailable !== null)
									.onChange(async (on) => {
										await this.plugin.setUseToolsFolder(on);
										this.update();
									})
							);
							if (unavailable) setting.settingEl.addClass("lm-setting-unavailable");
						},
					},
					{
						name: "Anvil folder",
						desc:
							(this.plugin.followsTools()
								? "Anvil-Tools' folder, shared by every Anvil plugin that uses it: changing it here changes it there. "
								: "") +
							"Anvil-Landmarks keeps drawings in its Drawings folder, exports in Exports and its samples in " +
							"Samples, and reads icon pictures from Vectors and Raster. Changing it moves Drawings and the " +
							"samples. Files you put elsewhere stay there.",
						control: { type: "folder", key: "folder", placeholder: DEFAULT_ANVIL_FOLDER, includeRoot: false },
					},
				],
			},
		];
	}

	/** A row for each of the user's own units, of length or of time, to edit or delete. */
	private unitItems(kind: "length" | "time"): SettingGroupItem[] {
		const key = kind === "time" ? "timeUnits" : "units";
		const defs = this.plugin.data[key];
		const problems = new Units(defs, kind === "time" ? timeBase() : lengths()).problems;
		return defs.map((def) => {
			const problem = problems.find((p) => p.name === def.name);
			const symbol = def.symbol ? ` (${def.symbol})` : "";
			return {
				name: `${def.name}${symbol}`,
				desc: problem ? `${def.name} ${problem.problem} Change it, or add what it needs.` : describeUnit(def),
				render: (setting) => {
					if (problem) setting.settingEl.addClass("lm-setting-problem");
					setting.addExtraButton((b) => b.setIcon("pencil").setTooltip("Edit").onClick(() => this.editUnit(def, kind)));
					this.deleteButton(setting, `Delete the unit “${def.name}”?`, () => {
						this.plugin.data[key] = this.plugin.data[key].filter((u) => u !== def);
					});
				},
			};
		});
	}

	/** A row's Delete button, asking first, as every Anvil plugin does before deleting what you made. */
	private deleteButton(setting: Setting, question: string, remove: () => void): void {
		setting.addExtraButton((b) =>
			b
				.setIcon("trash-2")
				.setTooltip("Delete")
				.onClick(() => {
					if (!setting.settingEl.win.confirm(question)) return;
					remove();
					void this.plugin.save().then(() => this.update());
				})
		);
	}

	/** The built-in units, as you have them, and the button to change how they're written. */
	private builtInItem(kind: "length" | "time"): SettingGroupItem {
		const base = kind === "time" ? timeBase() : lengths();
		const shown = base.defs.map((d) => `${d.symbol ? `${d.name} (${d.symbol})` : d.name}${base.hidden?.has(d.name) ? ", not offered" : ""}`);
		return {
			name: kind === "time" ? "Built-in units of time" : "Built-in units",
			desc: `${shown.join("; ")}.`,
			render: (setting) => {
				setting.addButton((btn) =>
					btn.setButtonText("Change…").onClick(() => {
						const own = kind === "time" ? this.plugin.data.timeUnits : this.plugin.data.units;
						new BuiltInUnitsModal(this.app, kind, this.plugin.data.builtInUnits, own, (tweaks) => {
							this.plugin.data.builtInUnits = tweaks;
							void this.plugin.save().then(() => this.update());
						}).open();
					})
				);
			},
		};
	}

	private timeUnitItems(): SettingGroupItem[] {
		return this.unitItems("time");
	}

	private editUnit(def: UnitDef | null, kind: "length" | "time"): void {
		const key = kind === "time" ? "timeUnits" : "units";
		const others = this.plugin.data[key].filter((u) => u !== def);
		new UnitModal(
			this.app,
			def,
			others,
			(unit) => {
				const units = this.plugin.data[key];
				const index = def ? units.indexOf(def) : -1;
				if (index >= 0) units[index] = unit;
				else units.push(unit);
				void this.plugin.save().then(() => this.update());
			},
			kind
		).open();
	}

	/** A row for each travel mode, to edit or delete. */
	private modeItems(): SettingGroupItem[] {
		return this.plugin.data.travel.map((mode) => ({
			name: `${mode.icon ? `${mode.icon} ` : ""}${mode.name}`,
			desc: `${mode.speed}${mode.hoursPerDay ? `, ${mode.hoursPerDay} hours of travel a day` : ", around the clock"}${mode.ground !== undefined ? `, ${costText(mode.ground)} on open ground` : ""}.`,
			render: (setting) => {
				setting.addExtraButton((b) => b.setIcon("pencil").setTooltip("Edit").onClick(() => this.editMode(mode)));
				this.deleteButton(setting, `Delete the travel mode “${mode.name}”?`, () => {
					this.plugin.data.travel = this.plugin.data.travel.filter((m) => m !== mode);
				});
			},
		}));
	}

	/** A row for each terrain, to edit or delete. */
	private terrainItems(): SettingGroupItem[] {
		return this.plugin.data.terrains.map((terrain) => ({
			name: terrain.name,
			desc: `${terrainSummary(terrain)}.`,
			render: (setting) => {
				if (terrain.color) {
					const dot = createSpan({ cls: "lm-terrain-dot" });
					dot.setCssProps({ "--lm-terrain-color": terrain.color });
					setting.nameEl.prepend(dot);
				}
				setting.addExtraButton((b) => b.setIcon("pencil").setTooltip("Edit").onClick(() => this.editTerrain(terrain)));
				this.deleteButton(setting, `Delete the terrain “${terrain.name}”?`, () => {
					this.plugin.data.terrains = this.plugin.data.terrains.filter((t) => t !== terrain);
				});
			},
		}));
	}

	private editTerrain(terrain: TerrainDef | null): void {
		const { data } = this.plugin;
		new TerrainModal(this.app, terrain, data.terrains.filter((t) => t !== terrain), data.travel, (changed) => {
			const index = terrain ? data.terrains.indexOf(terrain) : -1;
			if (index >= 0) data.terrains[index] = changed;
			else data.terrains.push(changed);
			void this.plugin.save().then(() => this.update());
		}).open();
	}

	/** A row for each of your own grid presets, to edit or delete. */
	private presetItems(): SettingGroupItem[] {
		return this.plugin.data.gridPresets.map((preset) => ({
			name: preset.name,
			desc: `${describePreset(preset)}.`,
			render: (setting) => {
				setting.addExtraButton((b) => b.setIcon("pencil").setTooltip("Edit").onClick(() => this.editPreset(preset)));
				this.deleteButton(setting, `Delete the grid preset “${preset.name}”?`, () => {
					this.plugin.data.gridPresets = this.plugin.data.gridPresets.filter((p) => p !== preset);
				});
			},
		}));
	}

	private editPreset(preset: GridPreset | null): void {
		const { data } = this.plugin;
		new GridPresetModal(this.app, preset, data.gridPresets, (changed) => {
			const index = preset ? data.gridPresets.indexOf(preset) : -1;
			if (index >= 0) data.gridPresets[index] = changed;
			else data.gridPresets.push(changed);
			void this.plugin.save().then(() => this.update());
		}).open();
	}

	private editMode(mode: TravelModeDef | null): void {
		const { data } = this.plugin;
		new TravelModeModal(
			this.app,
			mode,
			data.travel.filter((m) => m !== mode),
			new Units(data.units),
			data.timeUnits,
			(changed) => {
				const index = mode ? data.travel.indexOf(mode) : -1;
				// Terrains' costs for a mode follow it when it's renamed.
				if (mode && changed.name !== mode.name) {
					for (const terrain of data.terrains) {
						const key = Object.keys(terrain.modes).find((k) => k.toLowerCase() === mode.name.toLowerCase());
						if (key === undefined) continue;
						const cost = terrain.modes[key];
						delete terrain.modes[key];
						terrain.modes[changed.name] = cost;
					}
				}
				if (index >= 0) data.travel[index] = changed;
				else data.travel.push(changed);
				void this.plugin.save().then(() => this.update());
			},
			(current, done) => this.plugin.pickIcon(current, done)
		).open();
	}

	/** Units, units of time, travel modes, terrains and grid presets, as exports and imports carry them. */
	private definitions(): Definitions {
		const { units, timeUnits, travel, terrains, gridPresets } = this.plugin.data;
		return { units, timeUnits, travel, terrains, grids: gridPresets };
	}

	/** What the Anvil-Tools folder row says, with why it's grayed out when it is. */
	private useToolsFolderDesc(): string {
		const unavailable = this.plugin.toolsFolderUnavailable();
		const base =
			"On, Anvil-Landmarks uses the Anvil folder set in Anvil-Tools, and changing it here changes it " +
			"for every Anvil plugin. Off, Anvil-Landmarks keeps a folder of its own, and its own colors, " +
			"apart from the other Anvil plugins'.";
		return unavailable ? `${base} ${unavailable} Until then, the folder below is used as it is.` : base;
	}
}
