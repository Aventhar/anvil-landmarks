import { describe, expect, it } from "vitest";
import { DATA_VERSION, migrateData } from "../src/settings";

describe("saved settings", () => {
	it("starts at this version with nothing saved", () => {
		expect(migrateData(null).dataVersion).toBe(DATA_VERSION);
		expect(migrateData({}).dataVersion).toBe(DATA_VERSION);
	});

	it("keeps a newer version's number and the settings it added", () => {
		const data = migrateData({ dataVersion: DATA_VERSION + 1, toolbar: "below", futureSetting: { on: true } }) as unknown as Record<string, unknown>;
		expect(data.dataVersion).toBe(DATA_VERSION + 1);
		expect(data.futureSetting).toEqual({ on: true });
		expect(data.toolbar).toBe("below");
	});

	it("still cleans the settings it knows", () => {
		const data = migrateData({ toolbar: "sideways", decimals: 7 });
		expect(data.toolbar).toBe("over");
		expect(data.decimals).toBe("auto");
	});
});
