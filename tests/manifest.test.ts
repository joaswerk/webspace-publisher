import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("manifest.json und package.json haben dieselbe Version", () => {
	const manifest = JSON.parse(readFileSync("manifest.json", "utf8")) as { version: string };
	const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
	assert.equal(manifest.version, pkg.version);
});
