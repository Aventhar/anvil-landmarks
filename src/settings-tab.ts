import { App, Plugin, PluginSettingTab, SettingDefinitionItem } from "obsidian";
import { SampleInstaller, SamplesModal } from "./samples-modal";

/**
 * Anvil-Landmarks' settings. Few for now: units, travel modes and the Anvil folder
 * join as their build steps arrive (see DESIGN.md, Build order). Described as
 * definitions, as in Anvil-Layouts, so Obsidian draws them and its settings search
 * finds them; each group is a bordered card, as in every Anvil plugin.
 */
export class LandmarksSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: Plugin & SampleInstaller
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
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
