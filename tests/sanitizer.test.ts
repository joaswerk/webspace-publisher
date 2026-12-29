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

test("Text mit Gleichheitszeichen bleibt vollständig, auch in Code", () => {
	for (const s of ["<p>Kurs online = kostenlos für alle</p>", '<code>onclick="los()" href="javascript:x"</code>', "<p>2 &lt; 3 < 4 on = 1</p>"]) {
		assert.equal(sanitizeHtml(s), s);
	}
});

test("Attribute werden wie im Browser gelesen: Tricks helfen nicht", () => {
	for (const s of [
		'<img src="a>b" onerror="x()">',
		"<img/onerror=x()/src=a>",
		"<img src=x\nonerror = 'x()'>",
		`<a b'c href="'>" onclick=x()>`,
		'<!--><img src=x onerror=x()>-->',
		'<img src="x" onerror="x()',
		'<a "x>" ><img onerror=x()>',
	]) {
		assert.doesNotMatch(sanitizeHtml(s), /x\(\)/, s);
	}
	assert.equal(sanitizeHtml('<a href="java&#115;cript:x()">k</a>'), '<a href="#">k</a>');
	assert.equal(sanitizeHtml('<a href=" JavaScript:x()" title="on = 1">k</a>'), '<a href="#" title="on = 1">k</a>');
	assert.equal(sanitizeHtml('<img src="x.png" alt="online = gut" width="3">'), '<img src="x.png" alt="online = gut" width="3">');
});
