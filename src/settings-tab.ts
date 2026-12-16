import { App, Plugin, PluginSettingTab, SettingDefinitionItem } from "obsidian";
import { SampleInstaller, SamplesModal } from "./samples-modal";
import { EditorMode, LandmarksData } from "./settings";

export type SettingsHost = Plugin &
	SampleInstaller & {
		data: LandmarksData;
		save(): Promise<void>;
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
		return undefined;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === "editorMode") this.plugin.data.editorMode = value as EditorMode;
		await this.plugin.save();
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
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
}
