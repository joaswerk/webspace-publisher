import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTemplate, DEFAULT_TEMPLATE_DIR } from "../src/templates/templateResolver";

const reader = (files: Record<string, string>) => ({
	readText: async (p: string) => files[p] ?? null,
});

const withDefaults = (extra: Record<string, string>): Record<string, string> => ({
	[`${DEFAULT_TEMPLATE_DIR}/template.html`]: "<html>default</html>",
	[`${DEFAULT_TEMPLATE_DIR}/style.css`]: "/* default */",
	...extra,
});

test("template_dir wins over project and default", async () => {
	const set = await resolveTemplate(
		{ templateDir: "_WebPublish/_templates/custom", sitePath: "sites/s" },
		reader(
			withDefaults({
				"_WebPublish/_templates/custom/template.html": "<html>custom</html>",
				"_WebPublish/_templates/custom/style.css": "/* custom */",
				"sites/s/template/template.html": "<html>project</html>",
				"sites/s/template/style.css": "/* project */",
			}),
		),
	);
	assert.equal(set.htmlOrigin, "template-dir");
	assert.equal(set.templateHtml, "<html>custom</html>");
});

test("missing project style falls back per file", async () => {
	const set = await resolveTemplate(
		{ templateDir: "", sitePath: "sites/s" },
		reader(
			withDefaults({
				"sites/s/template/template.html": "<html>project</html>",
			}),
		),
	);
	assert.equal(set.htmlOrigin, "project");
	assert.equal(set.styleOrigin, "default");
});

test("path traversal in template_dir is rejected", async () => {
	await assert.rejects(
		() =>
			resolveTemplate(
				{ templateDir: "../../etc", sitePath: "sites/s" },
				reader({}),
			),
		/Traversal/,
	);
});

test("no template at all is a clear error", async () => {
	await assert.rejects(
		() => resolveTemplate({ templateDir: "", sitePath: "sites/s" }, reader({})),
		/Kein gültiges template\.html/,
	);
});
