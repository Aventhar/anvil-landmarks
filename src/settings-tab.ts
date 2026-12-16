import { App, Plugin, PluginSettingTab, SettingDefinitionItem, SettingGroupItem } from "obsidian";
import { SampleInstaller, SamplesModal } from "./samples-modal";
import { DEFAULT_ANVIL_FOLDER, cleanAnvilFolder } from "./kit/folders";
import { EditorMode, LandmarksData, ToolbarPlace } from "./settings";
import { DECIMALS } from "./measure/measure";

/** The decimal places as the dropdown names them: words, as numbers would be put first. */
const DECIMAL_KEYS = ["auto", "none", "one", "two", "three"];
import { UnitDef, Units, describeUnit } from "./measure/units";
import { UnitModal } from "./unit-modal";

export type SettingsHost = Plugin &
	SampleInstaller & {
		data: LandmarksData;
		save(): Promise<void>;
		toolsFolderUnavailable(): string | null;
		followsTools(): boolean;
		setAnvilFolder(value: unknown): Promise<void>;
		setUseToolsFolder(on: boolean): Promise<void>;
	};

/**
 * Anvil-Landmarks' settings. Units, travel modes and the Anvil folder join as their
 * build steps arrive (see DESIGN.md, Build order). Described as definitions, as in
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

	getControlValue(key: string): unknown {
		if (key === "editorMode") return this.plugin.data.editorMode;
		if (key === "toolbar") return this.plugin.data.toolbar;
		if (key === "folder") return cleanAnvilFolder(this.plugin.data.folder);
		if (key === "decimals") return DECIMAL_KEYS[DECIMALS.indexOf(this.plugin.data.decimals)];
		return undefined;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		// Saved, and moved, by the plugin: perhaps in Anvil-Tools.
		if (key === "folder") return this.plugin.setAnvilFolder(value);
		if (key === "editorMode") this.plugin.data.editorMode = value as EditorMode;
		if (key === "toolbar") this.plugin.data.toolbar = value as ToolbarPlace;
		if (key === "decimals") this.plugin.data.decimals = DECIMALS[Math.max(0, DECIMAL_KEYS.indexOf(String(value)))];
		await this.plugin.save();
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
				],
			},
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
					...this.unitItems(),
					{
						name: "Add a unit",
						desc:
							"Built in: mm, cm, m, km, in, ft, yd, mi and nautical miles, all converting to " +
							"one another. Add your own: a league of 3 mi, a hex of 6 mi, or a unit of its " +
							"own for an invented world.",
						render: (setting) => {
							setting.addButton((btn) => btn.setButtonText("Add…").onClick(() => this.editUnit(null)));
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
						desc:
							"A dialog sits over the workspace and closes when you are done. A window " +
							"can sit beside the note the scene is in. A tab sits among your notes. " +
							"Desktop only: on mobile, scenes are for viewing.",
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
		];
	}

	/** A row for each of the user's own units, to change or remove. */
	private unitItems(): SettingGroupItem[] {
		const defs = this.plugin.data.units;
		const problems = new Units(defs).problems;
		return defs.map((def) => {
			const problem = problems.find((p) => p.name === def.name);
			const symbol = def.symbol ? ` (${def.symbol})` : "";
			return {
				name: `${def.name}${symbol}`,
				desc: problem ? `${def.name} ${problem.problem} Change it, or add what it needs.` : describeUnit(def),
				render: (setting) => {
					if (problem) setting.settingEl.addClass("lm-setting-problem");
					setting.addExtraButton((b) => b.setIcon("pencil").setTooltip("Change").onClick(() => this.editUnit(def)));
					setting.addExtraButton((b) =>
						b
							.setIcon("trash-2")
							.setTooltip("Remove")
							.onClick(async () => {
								this.plugin.data.units = this.plugin.data.units.filter((u) => u !== def);
								await this.plugin.save();
								this.update();
							})
					);
				},
			};
		});
	}

	private editUnit(def: UnitDef | null): void {
		const others = this.plugin.data.units.filter((u) => u !== def);
		new UnitModal(this.app, def, others, (unit) => {
			const units = this.plugin.data.units;
			const index = def ? units.indexOf(def) : -1;
			if (index >= 0) units[index] = unit;
			else units.push(unit);
			void this.plugin.save().then(() => this.update());
		}).open();
	}

	/** What the Anvil-Tools folder row says, with why it's greyed out when it is. */
	private useToolsFolderDesc(): string {
		const unavailable = this.plugin.toolsFolderUnavailable();
		const base =
			"On, Anvil-Landmarks uses the Anvil folder set in Anvil-Tools, and changing it here changes it " +
			"for every Anvil plugin. Off, Anvil-Landmarks keeps a folder of its own.";
		return unavailable ? `${base} ${unavailable} Until then, the folder below is used as it is.` : base;
	}
}
