import { App, Notice, Plugin, PluginSettingTab, Setting, SettingDefinition, SettingDefinitionItem, SettingGroupItem } from "obsidian";
import { PaletteStore } from "./kit/palette-store";
import { AnvilFolderFollower } from "./kit/anvil-folder";
import { DEFAULT_ANVIL_FOLDER, cleanAnvilFolder } from "./kit/folders";
import { SETTING_PROBLEM, SETTING_UNAVAILABLE, asCards, paletteListDefinition } from "./kit/ui/settings";
import { addCommitText, addDesktopOnlyBadge, addRowActions } from "./kit/ui/fields";
import { FolderSuggest } from "./kit/ui/pickers";
import { ExchangeFileModal, exportAs } from "./kit/ui/exchange";
import { plural } from "./kit/text";
import { SampleInstaller, SamplesModal } from "./samples-modal";
import { EditorMode, LandmarksData, MiddleButton, RightButton, ToolbarPlace, WheelZoom, copyName, putTerrain, putTravelMode, putUnit, readTerrain, readTravelMode, readUnitDef } from "./settings";
import { DECIMALS } from "./measure/measure";
import { UnitDef, Units, describeUnit, lengths, timeBase } from "./measure/units";
import { TravelModeDef } from "./measure/travel";
import { Definitions, LISTS, ListKey, Section, addImported, listBody, readList } from "./measure/exchange";
import { withoutFormerNames } from "./measure/renames";
import { TravelModeModal, terrainSummary } from "./travel-modals";
import { BuiltInUnitsModal, UnitModal } from "./unit-modal";
import { TerrainModal } from "./terrain-modal";
import { TerrainDef, costText } from "./measure/terrain";
import { BUILT_IN_PRESETS, GridPreset, allPresets, describePreset, readGridPreset } from "./grid-presets";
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
	pinShape: ["Pin shape", "Its pin's shape."],
	pinBackground: ["Pin background", "Its pin's background."],
	iconColor: ["Icon color", "Its icon's color."],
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

/** How settings and export files are read, item by item. */
const READERS = { unit: readUnitDef, mode: readTravelMode, terrain: readTerrain, grid: readGridPreset };

/** " Once called Horse: scenes that still say so find it.", for a row of something renamed. */
function formerText(item: { formerNames?: string[] }): string {
	const names = item.formerNames ?? [];
	return names.length ? ` Once called ${names.join(", ")}: scenes that still say so find it.` : "";
}

export type SettingsHost = Plugin &
	SampleInstaller & {
		data: LandmarksData;
		save(): Promise<void>;
		/** Following Anvil-Tools' Anvil folder (anvil-kit). */
		folders: AnvilFolderFollower;
		exportsFolder(): string;
		fontFamilies(): string[];
		pickIcon(current: LandmarkIcon | null, done: (icon: LandmarkIcon) => void): void;
		/** Renames a note property, or changes the prefix; says why it can't. */
		renameNoteProperty(key: NotePropertyKey | "prefix", name: string): Promise<string | null>;
		/** The suite's palette, shared with every Anvil plugin. */
		palette: PaletteStore;
	};

/**
 * Anvil-Landmarks' settings, in the suite's order: how scenes are viewed and edited,
 * their style and box, Colors, then the units, travel modes, terrains and grid presets
 * you make, each list ending in its Export and import row, then Note properties,
 * Samples and Files. Described as definitions, as in Anvil-Layouts, so Obsidian draws
 * them and its settings search finds them; each group is a card (anvil-kit's asCards).
 */
export class LandmarksSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: SettingsHost
	) {
		super(app, plugin);
	}

	getControlValue(key: string): unknown {
		if (key === "toolbar") return this.plugin.data.toolbar;
		if (key === "wheel") return this.plugin.data.wheel;
		if (key === "middleButton") return this.plugin.data.middleButton;
		if (key === "rightButton") return this.plugin.data.rightButton;
		if (key === "decimals") return DECIMAL_KEYS[DECIMALS.indexOf(this.plugin.data.decimals)];
		return undefined;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === "toolbar") this.plugin.data.toolbar = value as ToolbarPlace;
		if (key === "wheel") this.plugin.data.wheel = value as WheelZoom;
		if (key === "middleButton") this.plugin.data.middleButton = value as MiddleButton;
		if (key === "rightButton") this.plugin.data.rightButton = value as RightButton;
		if (key === "decimals") this.plugin.data.decimals = DECIMALS[Math.max(0, DECIMAL_KEYS.indexOf(String(value)))];
		await this.plugin.save();
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const { plugin } = this;
		const styleOptions = {
			app: this.app,
			look: plugin.data.look,
			under: null,
			fonts: () => plugin.fontFamilies(),
			changed: (redraw: boolean) => {
				void plugin.save().then(() => {
					if (redraw) this.update();
				});
			},
		};
		return asCards([
			{
				type: "group",
				heading: "Viewing and editing",
				items: [
					{
						name: "Toolbar",
						desc:
							"Where a scene's toolbar sits: over the picture, taking no room, or in a " +
							"strip of its own above or below it, so it never covers the picture. The " +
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
					{
						name: "Open the scene editor as",
						desc:
							"A dialog sits over the workspace and closes when you're done. A window " +
							"can sit beside the note the scene is in. A tab sits among your notes. " +
							"On mobile, scenes are for viewing.",
						render: (setting) => {
							addDesktopOnlyBadge(setting.nameEl);
							setting.addDropdown((d) =>
								d
									.addOptions({ modal: "A dialog over Obsidian", window: "A separate window", tab: "A tab" })
									.setValue(plugin.data.editorMode)
									.onChange(async (value) => {
										plugin.data.editorMode = value as EditorMode;
										await plugin.save();
									})
							);
						},
					},
				],
			},
			{
				type: "group",
				heading: "Style",
				items: [
					{
						name: "Landmarks in every scene",
						desc: "Left as the theme's, each follows your theme. A scene can change any of these for itself, under Style in the scene editor's scene settings, and a landmark can have a color of its own.",
					},
					...lookRows(styleOptions),
				],
			},
			{
				type: "group",
				heading: "Box",
				items: [
					{
						name: "The box every scene shows in",
						desc: "Its border, a line or a picture, its corners, shadow, matte and background, like a block in Anvil-Layouts. A scene can change any of these for itself, under Box in the scene editor's scene settings.",
					},
					...lookRows(styleOptions, "box"),
				],
			},
			paletteListDefinition({
				app: this.app,
				palette: plugin.palette,
				pluginName: "Anvil-Landmarks",
				exportsFolder: () => plugin.exportsFolder(),
				changed: () => this.update(),
				desc: "Every color field offers these, at the top of its picker, in every Anvil plugin. Change one here and everything using it follows.",
			}),
			{
				type: "list",
				heading: "Units",
				addItem: { name: "New unit", action: () => this.editUnit(null, "length") },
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
					this.builtInItem("time"),
					...this.unitItems("time"),
					{
						name: "New unit of time",
						desc: "Your own: a watch of 4 h, a turn of 10 min, a tenday.",
						render: (setting) => {
							setting.addButton((btn) => btn.setButtonText("Add…").onClick(() => this.editUnit(null, "time")));
						},
					},
					this.exchangeItem("units", "Your own units and units of time. The built-in ones are in every vault already."),
				],
			},
			{
				type: "list",
				heading: "Travel",
				emptyState: "No travel modes yet. Add one with +, or import a file of them below.",
				addItem: { name: "New travel mode", action: () => this.editMode(null) },
				items: [...this.modeItems(), this.exchangeItem("travel", "Ways of traveling, with their speeds. Scenes choose which they show.")],
			},
			{
				type: "list",
				heading: "Terrains",
				emptyState: "No terrains yet. Add one with +, or import a file of them below.",
				addItem: { name: "New terrain", action: () => this.editTerrain(null) },
				items: [...this.terrainItems(), this.exchangeItem("terrains", "Ground that slows travel or speeds it, with each travel mode's own costs.")],
			},
			{
				type: "list",
				heading: "Grid presets",
				addItem: { name: "New grid preset", action: () => this.editPreset(null) },
				items: [
					{
						name: "Built-in presets",
						desc: `${BUILT_IN_PRESETS.map((p) => p.name).join("; ")}. Add a grid to a scene from any preset, in the editor or the scene sidebar.`,
					},
					...this.presetItems(),
					this.exchangeItem("grids", "Your own grid presets. The built-in ones are in every vault already."),
				],
			},
			{
				type: "group",
				heading: "Note properties",
				items: this.propertyItems(),
			},
			{
				type: "group",
				heading: "Samples",
				items: [
					{
						name: "Sample scenes",
						desc:
							"Five finished scenes with the notes around them: a map, a floor plan, a " +
							"garden, a photograph to study and a design review. Downloaded from " +
							`GitHub into a folder you choose, ${plugin.samplesFolder()} unless you change it.`,
						render: (setting) => {
							setting.addButton((btn) => btn.setButtonText("Install…").onClick(() => new SamplesModal(this.app, plugin).open()));
						},
					},
				],
			},
			{
				type: "group",
				heading: "Files",
				items: [
					{
						name: "Use Anvil folder location from Anvil-Tools settings",
						desc: plugin.folders.toggleDesc(),
						render: (setting) => {
							const unavailable = plugin.folders.unavailable();
							setting.addToggle((toggle) =>
								toggle
									.setValue(plugin.data.useToolsFolder)
									.setDisabled(unavailable !== null)
									.onChange(async (on) => {
										await plugin.folders.setFollowing(on);
										this.update();
									})
							);
							if (unavailable) setting.settingEl.addClass(SETTING_UNAVAILABLE);
						},
					},
					{
						name: "Anvil folder",
						desc: plugin.folders.folderDesc(
							"Anvil-Landmarks keeps drawings in its Drawings folder, exports in Exports and its samples in " +
								"Samples/Landmarks, and reads icon pictures from Vectors and Raster. Changing it moves Drawings and the samples."
						),
						render: (setting) => this.folderField(setting),
					},
				],
			},
		]);
	}

	/**
	 * The Anvil folder, taken when the field is left rather than at each letter: a
	 * change moves files, here and perhaps in Anvil-Tools.
	 */
	private folderField(setting: Setting): void {
		addCommitText(setting, {
			value: cleanAnvilFolder(this.plugin.data.folder),
			placeholder: DEFAULT_ANVIL_FOLDER,
			label: "Anvil folder",
			commit: async (value) => {
				await this.plugin.folders.set(value);
			},
		});
		const input = setting.controlEl.querySelector("input");
		if (!input) return;
		new FolderSuggest(this.app, input);
		// A folder chosen from the suggestions is taken at once, as leaving the field would.
		input.addEventListener("input", (evt) => {
			if (!evt.isTrusted) input.dispatchEvent(new FocusEvent("blur"));
		});
	}

	/**
	 * The names of the properties a landmark note has. A name is taken when the field is
	 * left, not while it's typed; notes that use the name it had still work.
	 */
	private propertyItems(): SettingGroupItem[] {
		const { data } = this.plugin;
		const field = (key: NotePropertyKey | "prefix", value: string, placeholder: string, label: string) => (setting: Setting) =>
			addCommitText(setting, {
				value,
				placeholder,
				label,
				commit: async (name) => {
					const problem = await this.plugin.renameNoteProperty(key, name);
					if (!problem) this.update();
					return problem;
				},
			});
		return [
			{
				name: "Prefix",
				desc: "What every property's name starts with, as in every Anvil plugin: anv- unless you change it. Blank for none.",
				render: field("prefix", data.notePrefix, "anv-", "Prefix"),
			},
			...NOTE_PROPERTY_KEYS.map(
				(key): SettingGroupItem => ({
					name: PROPERTY_HELP[key][0],
					desc: PROPERTY_HELP[key][1],
					render: field(key, data.noteProperties[key] ?? "", notePropertyName(key, data.notePrefix), `${PROPERTY_HELP[key][0]} property`),
				})
			),
			{
				name: "Notes with an old name",
				desc: `Renaming a property doesn't leave notes behind: those that use a name it had still work. "Rename old landmark properties" gives them the names in use, and changes them in your bases too.`,
			},
		];
	}

	// --------------------------------------------------------------- units

	/** A row for each of the user's own units, of length or of time, to edit or delete. */
	private unitItems(kind: "length" | "time"): SettingDefinition[] {
		const key = kind === "time" ? "timeUnits" : "units";
		const defs = this.plugin.data[key];
		const problems = new Units(defs, kind === "time" ? timeBase() : lengths()).problems;
		return defs.map((def) => {
			const problem = problems.find((p) => p.name === def.name);
			const symbol = def.symbol ? ` (${def.symbol})` : "";
			return {
				name: `${def.name}${symbol}`,
				desc: problem ? `${def.name} ${problem.problem} Change it, or add what it needs.` : `${describeUnit(def)}.${formerText(def)}`,
				render: (setting: Setting) => {
					if (problem) setting.settingEl.addClass(SETTING_PROBLEM);
					addRowActions(setting, {
						edit: () => this.editUnit(def, kind),
						delete: {
							app: this.app,
							name: def.name,
							detail: "Scenes, speeds and units written in it won't find it anymore.",
							run: () => this.change(() => (this.plugin.data[key] = this.plugin.data[key].filter((u) => u !== def))),
						},
					});
				},
			};
		});
	}

	/** The built-in units, as you have them, and the button to change how they're written. */
	private builtInItem(kind: "length" | "time"): SettingDefinition {
		const base = kind === "time" ? timeBase() : lengths();
		const shown = base.defs.map((d) => `${d.symbol ? `${d.name} (${d.symbol})` : d.name}${base.hidden?.has(d.name) ? ", not offered" : ""}`);
		return {
			name: kind === "time" ? "Built-in units of time" : "Built-in units",
			desc: `${shown.join("; ")}.`,
			render: (setting) => {
				setting.addButton((btn) =>
					btn.setButtonText("Edit…").onClick(() => {
						const own = kind === "time" ? this.plugin.data.timeUnits : this.plugin.data.units;
						new BuiltInUnitsModal(this.app, kind, this.plugin.data.builtInUnits, own, (tweaks) => {
							void this.change(() => (this.plugin.data.builtInUnits = tweaks));
						}).open();
					})
				);
			},
		};
	}

	private editUnit(def: UnitDef | null, kind: "length" | "time"): void {
		const key = kind === "time" ? "timeUnits" : "units";
		const others = this.plugin.data[key].filter((u) => u !== def);
		new UnitModal(this.app, def, others, (unit) => void this.change(() => (this.plugin.data[key] = putUnit(this.plugin.data[key], def, unit))), kind).open();
	}

	// --------------------------------------------------------------- travel

	/** A row for each travel mode, to edit, duplicate or delete. */
	private modeItems(): SettingDefinition[] {
		const { data } = this.plugin;
		return data.travel.map((mode) => ({
			name: `${mode.icon ? `${mode.icon} ` : ""}${mode.name}`,
			desc:
				`${mode.speed}${mode.hoursPerDay ? `, ${mode.hoursPerDay} hours of travel a day` : ", around the clock"}` +
				`${mode.ground !== undefined ? `, ${costText(mode.ground)} on open ground` : ""}.${formerText(mode)}`,
			render: (setting: Setting) =>
				addRowActions(setting, {
					edit: () => this.editMode(mode),
					duplicate: () => void this.change(() => data.travel.push({ ...withoutFormerNames(mode), name: copyName(mode.name, data.travel) })),
					delete: {
						app: this.app,
						name: mode.name,
						detail: "Scenes that list it won't show its travel times anymore.",
						run: () => this.change(() => (data.travel = data.travel.filter((m) => m !== mode))),
					},
				}),
		}));
	}

	private editMode(mode: TravelModeDef | null): void {
		const { data } = this.plugin;
		new TravelModeModal(
			this.app,
			mode,
			data.travel.filter((m) => m !== mode),
			new Units(data.units),
			data.timeUnits,
			(changed) => void this.change(() => putTravelMode(data, mode, changed)),
			(current, done) => this.plugin.pickIcon(current, done)
		).open();
	}

	// --------------------------------------------------------------- terrains

	/** A row for each terrain, to edit, duplicate or delete. */
	private terrainItems(): SettingDefinition[] {
		const { data } = this.plugin;
		return data.terrains.map((terrain) => ({
			name: terrain.name,
			desc: `${terrainSummary(terrain)}.${formerText(terrain)}`,
			render: (setting: Setting) => {
				if (terrain.color) {
					const dot = createSpan({ cls: "lm-terrain-dot" });
					dot.setCssProps({ "--lm-terrain-color": terrain.color });
					setting.nameEl.prepend(dot);
				}
				addRowActions(setting, {
					edit: () => this.editTerrain(terrain),
					duplicate: () =>
						void this.change(() =>
							data.terrains.push({ ...withoutFormerNames(terrain), modes: { ...terrain.modes }, name: copyName(terrain.name, data.terrains) })
						),
					delete: {
						app: this.app,
						name: terrain.name,
						detail: "Areas and roads that name it count as open ground.",
						run: () => this.change(() => (data.terrains = data.terrains.filter((t) => t !== terrain))),
					},
				});
			},
		}));
	}

	private editTerrain(terrain: TerrainDef | null): void {
		const { data } = this.plugin;
		new TerrainModal(this.app, terrain, data.terrains.filter((t) => t !== terrain), data.travel, (changed) => {
			void this.change(() => putTerrain(data.terrains, terrain, changed));
		}).open();
	}

	// --------------------------------------------------------------- grid presets

	/** A row for each of your own grid presets, to edit, duplicate or delete. */
	private presetItems(): SettingDefinition[] {
		const { data } = this.plugin;
		return data.gridPresets.map((preset) => ({
			name: preset.name,
			desc: `${describePreset(preset)}.`,
			render: (setting: Setting) =>
				addRowActions(setting, {
					edit: () => this.editPreset(preset),
					duplicate: () =>
						void this.change(() =>
							data.gridPresets.push({ ...preset, name: copyName(preset.name, allPresets(data.gridPresets).map((p) => p.preset)) })
						),
					delete: {
						app: this.app,
						name: preset.name,
						detail: "Grids already added to scenes stay as they are.",
						run: () => this.change(() => (data.gridPresets = data.gridPresets.filter((p) => p !== preset))),
					},
				}),
		}));
	}

	private editPreset(preset: GridPreset | null): void {
		const { data } = this.plugin;
		new GridPresetModal(this.app, preset, data.gridPresets, (changed) => {
			void this.change(() => {
				const index = preset ? data.gridPresets.indexOf(preset) : -1;
				if (index >= 0) data.gridPresets[index] = changed;
				else data.gridPresets.push(changed);
			});
		}).open();
	}

	// --------------------------------------------------------------- export and import

	/** Units, units of time, travel modes, terrains and grid presets, as exports and imports carry them. */
	private definitions(): Definitions {
		const { units, timeUnits, travel, terrains, gridPresets } = this.plugin.data;
		return { units, timeUnits, travel, terrains, grids: gridPresets };
	}

	/** A list's "Export and import" row: Export, then Import…. */
	private exchangeItem(list: ListKey, what: string): SettingDefinition {
		const { kind } = LISTS[list];
		const count = LISTS[list].sections.reduce((n, key) => n + this.definitions()[key].length, 0);
		return {
			id: `${list}-exchange`,
			name: `Export and import ${kind.what}`,
			desc:
				`${what} Export saves them to a file in ${this.plugin.exportsFolder()}. Import adds a file's ${kind.what}: ` +
				`ones you have already are skipped, and one whose name you use comes in as "Name (imported)".`,
			render: (setting) => {
				setting.addButton((b) =>
					b
						.setButtonText("Export")
						.setDisabled(count === 0)
						.onClick(() => void this.exportList(list))
				);
				setting.addButton((b) => b.setButtonText("Import…").onClick(() => this.importList(list)));
			},
		};
	}

	/** Writes one list to a file in the Exports folder, without the names its things had before. */
	private async exportList(list: ListKey): Promise<void> {
		const body = listBody(this.definitions(), list);
		const clean = Object.fromEntries(Object.entries(body).map(([key, items]) => [key, (items as Array<{ name: string }>).map(withoutFormerNames)]));
		await exportAs(this.app, this.plugin.exportsFolder(), LISTS[list].file, LISTS[list].kind, clean);
	}

	/** Adds a file's things to one list: an export of it, or a file of definitions from before 1.8.0. */
	private importList(list: ListKey): void {
		const { kind, one } = LISTS[list];
		new ExchangeFileModal(this.app, kind.what, this.plugin.exportsFolder(), async (file) => {
			const read = readList(await this.app.vault.read(file), list, READERS);
			if ("problem" in read) {
				// A full sentence, as the kit's imports say it; an older reader's starts lowercase.
				new Notice(/^[a-z]/.test(read.problem) ? `This file ${read.problem}` : read.problem);
				return;
			}
			const { data } = this.plugin;
			const builtIn = (section: Section, name: string): boolean => {
				if (section === "units") return new Units([], lengths()).find(name) !== null;
				if (section === "timeUnits") return new Units([], timeBase()).find(name) !== null;
				if (section === "grids") return BUILT_IN_PRESETS.some((p) => p.name.toLowerCase() === name.trim().toLowerCase());
				return false;
			};
			const { definitions, added, skipped } = addImported(this.definitions(), read.definitions, builtIn);
			if (!added.length) {
				new Notice(`You have every ${one} in this file already.`);
				return;
			}
			await this.change(() =>
				Object.assign(data, {
					units: definitions.units,
					timeUnits: definitions.timeUnits,
					travel: definitions.travel,
					terrains: definitions.terrains,
					gridPresets: definitions.grids,
				})
			);
			new Notice(`Imported ${plural(added.length, one)}: ${added.join(", ")}.` + (skipped ? ` Left out ${plural(skipped, one)} you have already.` : ""));
		}).open();
	}

	/** Makes a change to settings, saves them and redraws the tab. */
	private async change(make: () => unknown): Promise<void> {
		make();
		await this.plugin.save();
		this.update();
	}
}
