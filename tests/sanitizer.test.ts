import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeHtml } from "../src/security/htmlSanitizer";

test("script elements are removed", () => {
	const out = sanitizeHtml("<p>ok</p><script>alert(1)</script>");
	assert.doesNotMatch(out, /script/i);
	assert.match(out, /<p>ok<\/p>/);
});

test("event handlers are stripped", () => {
	const out = sanitizeHtml('<img src="x.png" onerror="alert(1)">');
	assert.doesNotMatch(out, /onerror/i);
	assert.match(out, /<img src="x.png">/);
});

test("javascript: URLs are neutralized", () => {
	const out = sanitizeHtml('<a href="javascript:alert(1)">klick</a>');
	assert.doesNotMatch(out, /javascript:/i);
});

test("iframes and objects are removed", () => {
	const out = sanitizeHtml('<iframe src="https://evil.example"></iframe><object data="x"></object>');
	assert.doesNotMatch(out, /iframe|object/i);
});
