import {
	MarkdownPostProcessorContext,
	MarkdownRenderChild,
	MarkdownView,
	Plugin,
	TFile,
	normalizePath,
	requestUrl,
} from "obsidian";
import { AnvilToolsApi, TOOLS_API_VERSION, TOOLS_PLUGIN_ID } from "./src/kit/contracts/tools";
import { anvilSubfolderOf } from "./src/kit/folders";
import { getApi } from "./src/kit/registry";
import { SampleFile, planSamples, sampleFileUrl, sha256Hex } from "./src/samples";
import { SampleReport } from "./src/samples-modal";
import { findSceneFences } from "./src/scene/fences";
import { SCENE_BLOCK_LANGUAGE, readSceneBlock } from "./src/scene/read";
import { Problem } from "./src/scene/types";
import { SCENE_VIEW_TYPE, SceneView, SceneViewState } from "./src/view/scene-view";
import { SceneViewer } from "./src/view/viewer";
import { LandmarksSettingTab } from "./src/settings-tab";

/**
 * Every sample file this build was made with, as [path from examples/, SHA-256],
 * written in by esbuild from the source (scripts/sample-files.mjs).
 */
declare const SAMPLE_FILES: Array<[string, string]>;

export default class AnvilLandmarksPlugin extends Plugin {
	async onload(): Promise<void> {
		this.registerView(SCENE_VIEW_TYPE, (leaf) => new SceneView(leaf));
		this.addSettingTab(new LandmarksSettingTab(this.app, this));

		this.registerMarkdownCodeBlockProcessor(SCENE_BLOCK_LANGUAGE, (source, el, ctx) => {
			el.addClass("anvil-landmarks");
			const { block, problems } = readSceneBlock(source);
			if (block?.kind === "scene") {
				const child = new MarkdownRenderChild(el);
				child.addChild(
					new SceneViewer(el, {
						app: this.app,
						scene: block,
						sourcePath: ctx.sourcePath,
						inTab: false,
						openInTab: () => void this.openBlockInTab(source, el, ctx),
					})
				);
				ctx.addChild(child);
			} else if (block?.kind === "window") {
				el.createDiv({
					cls: "lm-viewer-notice",
					text: `A window onto ${block.show}. Windows onto another note's scene come in a later version of Anvil-Landmarks.`,
				});
			}
			if (problems.length) drawProblems(el, problems, block !== null);
		});

		this.addCommand({
			id: "open-scene-in-tab",
			name: "Open scene in its own tab",
			checkCallback: (checking) => {
				const view = this.app.workspace.getActiveViewOfType(MarkdownView);
				const file = view?.file;
				if (!view || !file) return false;
				const fences = findSceneFences(view.editor.getValue());
				if (fences.length === 0) return false;
				if (!checking) {
					const line = view.editor.getCursor().line;
					const fence = fences.find((f) => line >= f.open && line <= f.close) ?? fences[0];
					void this.openInTab(file, fence.index);
				}
				return true;
			},
		});
	}

	/**
	 * Where samples are offered to go: Samples in the Anvil folder, which is Anvil-Tools'
	 * when it's installed. Landmarks has no Anvil folder setting of its own yet.
	 */
	samplesFolder(): string {
		const tools = getApi<AnvilToolsApi>(this.app, TOOLS_PLUGIN_ID, TOOLS_API_VERSION);
		return normalizePath(anvilSubfolderOf(tools?.anvilFolder?.() ?? "", "samples"));
	}

	/**
	 * Downloads the sample scenes this version was built with and installs them:
	 * pictures into the chosen folder, then the notes. A file already at a path is
	 * kept, never replaced.
	 */
	async installSamples(folder: string): Promise<SampleReport> {
		const version = this.manifest.version;
		if (SAMPLE_FILES.length === 0) throw new Error("this build has no samples to install.");
		// Checked against the fingerprints this very build took, so a file that isn't
		// the one published with this version is refused, and nothing is installed.
		const entries = await Promise.all(
			SAMPLE_FILES.map(async ([path, hash]): Promise<SampleFile> => {
				const response = await requestUrl({ url: sampleFileUrl(version, path), throw: false });
				if (response.status === 404) throw new Error(`no samples are published for version ${version}.`);
				if (response.status >= 400) throw new Error(`GitHub answered with status ${response.status}.`);
				if ((await sha256Hex(response.arrayBuffer)) !== hash) {
					throw new Error("the samples downloaded don't match the ones published with this version, so nothing was installed.");
				}
				return { path, data: new Uint8Array(response.arrayBuffer) };
			})
		);
		return this.writeSamples(entries, folder);
	}

	/** Writes downloaded samples into the vault: pictures first, so the scenes find them. */
	async writeSamples(entries: SampleFile[], folder: string): Promise<SampleReport> {
		const plan = planSamples(entries, folder);
		const report: SampleReport = { written: 0, kept: [] };
		for (const entry of [...plan.files, ...plan.notes]) {
			const path = normalizePath(entry.path);
			if (this.app.vault.getAbstractFileByPath(path)) {
				report.kept.push(path);
				continue;
			}
			await this.ensureFolder(path.slice(0, path.lastIndexOf("/")));
			await this.app.vault.createBinary(path, entry.data.slice().buffer);
			report.written++;
		}
		return report;
	}

	private async ensureFolder(folder: string): Promise<void> {
		if (!folder || this.app.vault.getAbstractFileByPath(folder)) return;
		await this.ensureFolder(folder.slice(0, Math.max(0, folder.lastIndexOf("/"))));
		await this.app.vault.createFolder(folder);
	}

	/** Which scene block in its note a drawn block is: by its line, or failing that its text. */
	private async openBlockInTab(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
		const file = this.app.vault.getFileByPath(ctx.sourcePath);
		if (!file) return;
		const fences = findSceneFences(await this.app.vault.cachedRead(file));
		const line = ctx.getSectionInfo(el)?.lineStart;
		const fence =
			fences.find((f) => f.open === line) ?? fences.find((f) => f.source.trim() === source.trim()) ?? fences[0];
		if (fence) await this.openInTab(file, fence.index);
	}

	/** Opens a scene in its own tab, or shows the tab it's already open in. */
	async openInTab(file: TFile, index: number): Promise<void> {
		const open = this.app.workspace.getLeavesOfType(SCENE_VIEW_TYPE).find((leaf) => {
			const state = leaf.getViewState().state;
			return state?.note === file.path && state.index === index;
		});
		if (open) {
			await this.app.workspace.revealLeaf(open);
			return;
		}
		const leaf = this.app.workspace.getLeaf("tab");
		const state: SceneViewState = { note: file.path, index };
		await leaf.setViewState({ type: SCENE_VIEW_TYPE, state, active: true });
	}
}

/** What's wrong with a block: errors in full, skipped parts folded away under a count. */
function drawProblems(el: HTMLElement, problems: Problem[], shown: boolean): void {
	const list = (parent: HTMLElement): void => {
		const ul = parent.createEl("ul");
		for (const problem of problems) {
			ul.createEl("li", {
				cls: problem.severity === "error" ? "lm-problem-error" : "",
				text: problem.where ? `${problem.where}: ${problem.message}` : problem.message,
			});
		}
	};
	if (!shown) {
		const box = el.createDiv({ cls: "lm-problems" });
		box.createDiv({ cls: "lm-problems-title", text: "This scene can't be shown" });
		list(box);
		return;
	}
	const details = el.createEl("details", { cls: "lm-problems" });
	details.createEl("summary", {
		cls: "lm-problems-title",
		text: problems.length === 1 ? "1 thing in this scene was skipped" : `${problems.length} things in this scene were skipped`,
	});
	list(details);
}
