import { BuildReport } from "../export/siteBuilder";
import { ShareBuildReport } from "../share/shareBuilder";

export const REPORT_DIR = "_WebPublish/_reports";

function pad(n: number): string {
	return String(n).padStart(2, "0");
}

/** `2026-12-17_14-05-09_export-der-site-beispiel.md` (local time, safe characters only). */
export function reportFileName(date: Date, label: string): string {
	const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
	const slug = label
		.normalize("NFC")
		.toLowerCase()
		.replace(/ä/g, "ae")
		.replace(/ö/g, "oe")
		.replace(/ü/g, "ue")
		.replace(/ß/g, "ss")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 50);
	return `${stamp}${slug ? `_${slug}` : ""}.md`;
}

function list(title: string, items: string[]): string {
	return items.length === 0 ? "" : `\n## ${title}\n\n${items.map((i) => `- ${i}`).join("\n")}\n`;
}

export function formatSiteReport(report: BuildReport, target: string, label: string, date: Date): string {
	return (
		`# ${label}\n\n` +
		`- Zeitpunkt: ${date.toLocaleString("de-DE")}\n` +
		`- Site: ${report.siteId}\n` +
		`- Ziel: ${target}\n` +
		`- ${report.written.length} Datei(en) geschrieben, ${report.warnings.length} Warnung(en)\n` +
		list(`Warnungen (${report.warnings.length})`, report.warnings.map((w) => `${w.sourcePath}: ${w.message}`)) +
		list("Aus dem Exportordner entfernt (nicht mehr aktuell)", report.removed ?? []) +
		list("Neu angelegte Indexseiten (nur neue Dateien, nichts überschrieben)", report.createdIndexPages ?? []) +
		list("Ausgeschlossene Entwürfe (draft)", report.excludedDrafts) +
		list("Nur für Snippets (snippet_only: true)", report.excludedSnippetOnly) +
		list(
			"Extern geladene Dateien (export_external_assets)",
			(report.externalAssets ?? []).map((a) => `${a.url} -> ${a.file}`),
		) +
		list("Geschriebene Dateien", report.written)
	);
}

export function formatShareReport(
	report: ShareBuildReport,
	target: string,
	label: string,
	date: Date,
	extra: { naming: string; expiresAt?: string },
): string {
	return (
		`# ${label}\n\n` +
		`- Zeitpunkt: ${date.toLocaleString("de-DE")}\n` +
		`- Link: ${report.url}\n` +
		`- Namensschema: ${extra.naming === "filename" ? "Dateiname (erratbar)" : "Token"}\n` +
		(extra.expiresAt ? `- expires_at: ${extra.expiresAt}\n` : "") +
		`- Ziel: ${target}/${report.folder}\n` +
		list("Hinweise", report.notices) +
		list("Aus dem Exportordner entfernt (nicht mehr aktuell)", report.removed ?? []) +
		list(`Warnungen (${report.warnings.length})`, report.warnings.map((w) => `${w.sourcePath}: ${w.message}`)) +
		list("Geschriebene Dateien", report.written)
	);
}

export interface UploadReportInput {
	target: string;
	localRoot: string;
	added: string[];
	changed: string[];
	unchanged: number;
	/** Files in the export folder that do not belong to the export and are never uploaded. */
	foreign?: string[];
	uploaded: boolean;
	failure?: string;
	exportId?: string;
	/** Local folder with the copies of the replaced server files. */
	backupDir?: string;
}

export function formatUploadReport(input: UploadReportInput, label: string, date: Date): string {
	return (
		`# ${label}\n\n` +
		`- Zeitpunkt: ${date.toLocaleString("de-DE")}\n` +
		`- Ziel: ${input.target}\n` +
		`- Lokaler Ordner: ${input.localRoot}\n` +
		(input.exportId ? `- Export-ID: ${input.exportId}\n` : "") +
		`- Ergebnis: ${input.uploaded ? "hochgeladen" : "NICHT hochgeladen"}\n` +
		(input.backupDir ? `- Sicherung der ersetzten Serverdateien: ${input.backupDir}\n` : "") +
		(input.failure ? `- Fehler: ${input.failure}\n` : "") +
		`- ${input.added.length} neu, ${input.changed.length} geändert, ${input.unchanged} unverändert (übersprungen)\n` +
		"- Auf dem Server wird nichts gelöscht.\n" +
		list("Neue Dateien", input.added) +
		list("Geänderte Dateien", input.changed) +
		list("Nicht hochgeladen, weil sie nicht zum Export gehören", input.foreign ?? [])
	);
}
