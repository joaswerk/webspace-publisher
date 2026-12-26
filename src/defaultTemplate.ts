export const DEFAULT_TEMPLATE_HTML = `<!doctype html>
<html lang="{{LANG}}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{TITLE}}</title>
<meta name="description" content="{{DESCRIPTION}}">
<meta name="robots" content="{{ROBOTS}}">
<link rel="canonical" href="{{CANONICAL_URL}}">
<meta property="og:type" content="article">
<meta property="og:title" content="{{OG_TITLE}}">
<meta property="og:description" content="{{OG_DESCRIPTION}}">
<meta property="og:url" content="{{OG_URL}}">
{{FAVICON_HREF}}
{{STYLESHEET_HREF}}
</head>
<body>
<header class="aip-header">
{{MENU}}
</header>
<main class="aip-main">
<article class="aip-article">
{{META_INFO}}
{{CONTENT}}
{{PREV_NEXT}}
</article>
</main>
{{FOOTER}}
</body>
</html>
`;

export const DEFAULT_STYLE_CSS = `/* Webspace Publisher - schlichter Lesestil (Standard-Vorlage) */
:root {
  --aip-text: #1f2430;
  --aip-muted: #5b6272;
  --aip-accent: #2b5ea7;
  --aip-border: #d9dde5;
  --aip-bg: #fdfdfc;
  --aip-code-bg: #f2f4f7;
  --aip-max-width: 46rem;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  line-height: 1.65;
  color: var(--aip-text);
  background: var(--aip-bg);
}
.aip-header { border-bottom: 1px solid var(--aip-border); }
.aip-menu {
  max-width: var(--aip-max-width);
  margin: 0 auto;
  padding: 0.75rem 1rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.25rem;
}
.aip-menu a { color: var(--aip-accent); text-decoration: none; }
.aip-menu a:hover, .aip-menu a:focus { text-decoration: underline; }
.aip-menu-item--active { font-weight: 600; }
.aip-main {
  max-width: var(--aip-max-width);
  margin: 0 auto;
  padding: 1.5rem 1rem 3rem;
}
.aip-meta { color: var(--aip-muted); font-size: 0.9rem; }
.aip-article h1, .aip-article h2, .aip-article h3 { line-height: 1.3; }
.aip-article p, .aip-article ul, .aip-article ol, .aip-article blockquote, .aip-article pre, .aip-article table, .aip-article figure { margin-top: 0; margin-bottom: 1em; }
.aip-article h1, .aip-article h2, .aip-article h3, .aip-article h4, .aip-article h5, .aip-article h6 { margin-top: 1.6em; margin-bottom: 0.5em; }
.aip-article > :first-child { margin-top: 0; }
.aip-article ul, .aip-article ol { padding-left: 1.5em; }
.aip-article li { margin: 0.25em 0; }
.aip-article img { max-width: 100%; height: auto; }
.aip-article blockquote {
  margin: 1rem 0;
  padding: 0.25rem 1rem;
  border-left: 4px solid var(--aip-accent);
  color: var(--aip-muted);
}
.aip-article pre {
  background: var(--aip-code-bg);
  border: 1px solid var(--aip-border);
  border-radius: 6px;
  padding: 0.75rem 1rem;
  overflow-x: auto;
}
.aip-article code { background: var(--aip-code-bg); padding: 0.1em 0.3em; border-radius: 4px; }
.aip-article pre code { background: transparent; padding: 0; }
.aip-article table { border-collapse: collapse; width: 100%; }
.aip-article th, .aip-article td {
  border: 1px solid var(--aip-border);
  padding: 0.4rem 0.6rem;
  text-align: left;
  vertical-align: top;
  overflow-wrap: anywhere;
}
.aip-table-wrapper { overflow-x: auto; }
.aip-article .callout {
  border: 1px solid var(--aip-border);
  border-left: 4px solid var(--aip-accent);
  border-radius: 6px;
  padding: 0.75rem 1rem;
  margin: 1rem 0;
  background: var(--aip-code-bg);
}
.aip-article .callout-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-weight: 600;
}
.aip-article .callout-icon { display: none; }
.aip-article .callout-content > :first-child { margin-top: 0.5rem; }
.aip-article .callout-content > :last-child { margin-bottom: 0; }
.aip-series-list { padding-left: 1.25rem; }
.aip-pager {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.25rem;
  justify-content: space-between;
  margin-top: 2rem;
  padding-top: 1rem;
  border-top: 1px solid var(--aip-border);
}
.aip-pager a { color: var(--aip-accent); }
.aip-footer {
  border-top: 1px solid var(--aip-border);
  color: var(--aip-muted);
  font-size: 0.9rem;
}
.aip-footer p { max-width: var(--aip-max-width); margin: 0 auto; padding: 1rem; }
.aip-pdf-embed iframe { width: 100%; min-height: 32rem; border: 1px solid var(--aip-border); border-radius: 6px; }
@media (max-width: 40rem) {
  .aip-menu, .aip-main { padding-left: 0.75rem; padding-right: 0.75rem; }
  .aip-pager { flex-direction: column; }
}
`;
