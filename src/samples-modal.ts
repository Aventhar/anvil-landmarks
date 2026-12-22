import { App, Modal, Notice, Setting } from "obsidian";
import { cleanFolder } from "./samples";
import { FolderSuggest } from "./kit/ui/pickers";
import { plural } from "./kit/text";
import { enterSubmits, focusFirst } from "./kit/ui/windows";

export interface SampleReport {
	/** Notes and pictures written. */
	written: number;
	/** Files left as they were, because something was already at that path. */
	kept: string[];
}

export interface SampleInstaller {
	installSamples(folder: string): Promise<SampleReport>;
	/** Where samples are offered to go: Samples in the Anvil folder. */
	samplesFolder(): string;
	manifest: { version: string };
}

export class SamplesModal extends Modal {
	private folder: string;
	private busy = false;

	constructor(
		app: App,
		private plugin: SampleInstaller
	) {
		super(app);
		this.folder = plugin.samplesFolder();
	}

	onOpen(): void {
		this.titleEl.setText("Install sample scenes");
		this.contentEl.createEl("p", {
			text:
				"Five finished scenes, one for each kind of use: a map, a floor plan, a garden, " +
				"a photograph to study and a design review, with the notes around them and " +
				"the pictures they show.",
		});
		this.contentEl.createEl("p", {
			text:
				`They're downloaded from the Anvil-Landmarks ${this.plugin.manifest.version} ` +
				"release on GitHub, about 1 MB. They go in the folder you choose; a file " +
				"already there by the same name is kept, not replaced.",
		});

		let install: HTMLButtonElement | null = null;
		new Setting(this.contentEl)
			.setName("Folder")
			.setDesc("A new folder is created if needed.")
			.addText((text) => {
				text.setValue(this.folder).onChange((value) => {
					this.folder = value;
					if (install) install.disabled = this.busy || !cleanFolder(value);
				});
				text.inputEl.addClass("lm-samples-folder");
				new FolderSuggest(this.app, text.inputEl);
				focusFirst(text.inputEl);
			});
		enterSubmits(this, () => install?.click());

		new Setting(this.contentEl)
			.addButton((btn) => btn.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((btn) => {
				install = btn.buttonEl;
				btn
					.setButtonText("Install")
					.setCta()
					.onClick(async () => {
						if (this.busy) return;
						this.busy = true;
						btn.setDisabled(true).setButtonText("Installing…");
						try {
							const report = await this.plugin.installSamples(this.folder);
							new Notice(describe(report, cleanFolder(this.folder)), 10000);
							this.close();
						} catch (err) {
							new Notice(
								`Couldn't install the samples: ${err instanceof Error ? err.message : String(err)}`
							);
							this.busy = false;
							btn.setDisabled(false).setButtonText("Install");
						}
					});
			});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

function describe(report: SampleReport, folder: string): string {
	const parts = [`Installed the sample scenes in ${folder}: ${plural(report.written, "file")} written`];
	if (report.kept.length) parts.push(`${report.kept.length} already there and kept`);
	return `${parts.join("; ")}.`;
}
