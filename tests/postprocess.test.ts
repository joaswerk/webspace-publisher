import { test } from "node:test";
import assert from "node:assert/strict";
import { injectHeadingIds, replaceSeriesList } from "../src/render/postprocess";
import { replaceTemplatePlaceholders } from "../src/render/placeholder";
import { CollisionError } from "../src/errors";

test("heading ids use the shared slug function", () => {
	const html = injectHeadingIds("<h2>Über den Start</h2>", "x.md");
	assert.match(html, /<h2 id="ueber-den-start">/);
});

test("heading collision aborts the build", () => {
	assert.throws(
		() => injectHeadingIds("<h2>Grüße</h2><h3>Gruesse</h3>", "x.md"),
		CollisionError,
	);
});

test("SERIES_LIST marker replaced, missing marker reported", () => {
	const [replaced, present] = replaceSeriesList("<p>SERIES_LIST</p>", [
		{ title: "Teil 1", url: "01.html" },
	]);
	assert.match(replaced, /<li><a href="01\.html">Teil 1<\/a><\/li>/);
	assert.equal(present, true);

	const [noMarker, present2] = replaceSeriesList("<p>kein Marker</p>", []);
	assert.equal(noMarker, "<p>kein Marker</p>");
	assert.equal(present2, false);
});

test("template placeholders are escaped except CONTENT", () => {
	const out = replaceTemplatePlaceholders(
		"<title>{{TITLE}}</title><div>{{CONTENT}}</div>",
		{
			TITLE: { escaped: 'A "<b>" & B' },
			CONTENT: { raw: "<p>gerendert</p>" },
		},
	);
	assert.match(out, /<title>A &quot;&lt;b&gt;&quot; &amp; B<\/title>/);
	assert.match(out, /<div><p>gerendert<\/p><\/div>/);
});
