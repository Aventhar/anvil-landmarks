// A stand-in for the "obsidian" module, which only exists inside the app. Modules
// under test import these names, and some extend the classes at load time, so each
// has to exist; none of them is called by the code the tests reach.
import { parse, stringify } from "yaml";

export class App {}
export class TFile {}
export class Component {}
export class Events {}
export class MarkdownRenderChild extends Component {
	constructor(public containerEl?: unknown) {
		super();
	}
}
export class MarkdownRenderer {}
export class Modal {}
export class Notice {}
export class MarkdownView {}
export class Setting {}
export const Platform = { isMobile: false, isDesktopApp: true };
export const parseYaml = (text: string): unknown => parse(text);
export const stringifyYaml = (value: unknown): string => stringify(value);
export const normalizePath = (path: string): string => path;
export class SuggestModal {}
export class FuzzySuggestModal {}
