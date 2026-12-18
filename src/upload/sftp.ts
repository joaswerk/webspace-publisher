/**
 * SFTP upload through the system's own `sftp` program (OpenSSH, present on macOS and
 * Linux). The batch is fed through stdin, so no password prompt can appear: the
 * login works with an SSH key only.
 */

export interface SftpConfig {
	host: string;
	port: number;
	user: string;
	keyPath: string;
}

function hasControlChars(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		if (value.charCodeAt(i) < 32) {
			return true;
		}
	}
	return false;
}

export function validateSftpConfig(cfg: SftpConfig): string[] {
	const problems: string[] = [];
	if (!/^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(cfg.host)) {
		problems.push("Server (Host) fehlt oder enthält ungültige Zeichen");
	}
	if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(cfg.user)) {
		problems.push("Benutzername fehlt oder enthält ungültige Zeichen");
	}
	if (!Number.isInteger(cfg.port) || cfg.port < 1 || cfg.port > 65535) {
		problems.push("Port ist ungültig");
	}
	if (!cfg.keyPath.trim()) {
		problems.push("Pfad zur SSH-Schlüsseldatei fehlt");
	}
	return problems;
}

/** The remote folder must be an absolute path below the root, without "..". Returns a problem or null. */
export function validateRemotePath(path: string): string | null {
	const p = path.trim();
	if (!p.startsWith("/")) {
		return "Der Zielordner auf dem Server muss mit / beginnen";
	}
	if (p.replace(/\/+/g, "/") === "/") {
		return "Der Zielordner darf nicht das Hauptverzeichnis des Servers sein";
	}
	if (p.split("/").includes("..")) {
		return 'Der Zielordner darf kein ".." enthalten';
	}
	if (hasControlChars(p)) {
		return "Der Zielordner enthält Steuerzeichen";
	}
	return null;
}

export function normalizeRemoteBase(path: string): string {
	return path.trim().replace(/\/+/g, "/").replace(/\/?$/, "/");
}

/** Quotes one argument for the sftp batch language (double quotes, backslash escapes). */
export function quoteSftpArg(value: string): string {
	if (hasControlChars(value)) {
		throw new Error(`Ungültiger Dateiname (Steuerzeichen): ${JSON.stringify(value)}`);
	}
	return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function remoteDirsFor(base: string, rels: string[]): string[] {
	const dirs = new Set<string>();
	const baseParts = base.split("/").filter(Boolean);
	for (let i = 1; i <= baseParts.length; i++) {
		dirs.add(`/${baseParts.slice(0, i).join("/")}`);
	}
	for (const rel of rels) {
		const parts = rel.split("/");
		parts.pop();
		for (let i = 1; i <= parts.length; i++) {
			dirs.add(`${base}${parts.slice(0, i).join("/")}`);
		}
	}
	return [...dirs].sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
}

/** Name of the temporary upload file next to its target. */
export function tmpNameFor(finalRemote: string, suffix: string): string {
	return `${finalRemote}.tmp-${suffix}`;
}

/**
 * Atomic upload batch: folders first (a failing mkdir for an existing folder is ignored
 * by the leading "-"), then per file: upload to a temporary name and rename over the
 * target, so an interrupted transfer never leaves a half-written file at the real name.
 * Never deletes anything.
 */
export function buildAtomicPutBatch(remoteBase: string, localRoot: string, rels: string[], suffix: string): string {
	const base = normalizeRemoteBase(remoteBase);
	const root = localRoot.replace(/\/+$/, "");
	const lines: string[] = [];
	for (const d of remoteDirsFor(base, rels)) {
		lines.push(`-mkdir ${quoteSftpArg(d)}`);
	}
	for (const rel of rels) {
		const target = `${base}${rel}`;
		const tmp = tmpNameFor(target, suffix);
		lines.push(`put ${quoteSftpArg(`${root}/${rel}`)} ${quoteSftpArg(tmp)}`);
		lines.push(`rename ${quoteSftpArg(tmp)} ${quoteSftpArg(target)}`);
	}
	return `${lines.join("\n")}\n`;
}

/** Removes the temporary files of an aborted upload (only names this plugin created). */
export function buildTmpCleanupBatch(remoteBase: string, rels: string[], suffix: string): string {
	const base = normalizeRemoteBase(remoteBase);
	return `${rels.map((rel) => `-rm ${quoteSftpArg(tmpNameFor(`${base}${rel}`, suffix))}`).join("\n")}\n`;
}

/** Downloads files; with `optional` a missing remote file is ignored. */
export function buildGetBatch(pairs: Array<{ remote: string; local: string; optional: boolean }>): string {
	return `${pairs.map((p) => `${p.optional ? "-" : ""}get ${quoteSftpArg(p.remote)} ${quoteSftpArg(p.local)}`).join("\n")}\n`;
}

export function buildSftpArgs(cfg: SftpConfig, knownHostsFile: string): string[] {
	return [
		"-b",
		"-",
		"-P",
		String(cfg.port),
		"-i",
		cfg.keyPath,
		"-o",
		"BatchMode=yes",
		"-o",
		"IdentitiesOnly=yes",
		// Only the host key the user confirmed is trusted; a different key aborts the connection.
		"-o",
		"StrictHostKeyChecking=yes",
		"-o",
		`UserKnownHostsFile=${knownHostsFile}`,
		"-o",
		"GlobalKnownHostsFile=/dev/null",
		"-o",
		"ConnectTimeout=20",
		`${cfg.user}@${cfg.host}`,
	];
}

export interface SftpResult {
	code: number | null;
	stdout: string;
	stderr: string;
}

export interface SpawnedProcess {
	stdin: { write(data: string): void; end(): void };
	stdout: { on(event: "data", cb: (d: unknown) => void): void };
	stderr: { on(event: "data", cb: (d: unknown) => void): void };
	on(event: "close", cb: (code: number | null) => void): void;
	on(event: "error", cb: (err: Error) => void): void;
	kill(): void;
}

export type SpawnFn = (command: string, args: string[]) => SpawnedProcess;

/** Runs sftp with the batch. Rejects only if the program cannot be started or times out. */
export function runSftp(
	cfg: SftpConfig,
	batch: string,
	spawn: SpawnFn,
	knownHostsFile: string,
	timeoutMs = 15 * 60 * 1000,
): Promise<SftpResult> {
	return new Promise((resolve, reject) => {
		let stdout = "";
		let stderr = "";
		let done = false;
		const child = spawn("sftp", buildSftpArgs(cfg, knownHostsFile));
		const timer = setTimeout(() => {
			if (!done) {
				done = true;
				child.kill();
				reject(new Error(`Zeitüberschreitung nach ${Math.round(timeoutMs / 60000)} Minuten`));
			}
		}, timeoutMs);
		child.stdout.on("data", (d) => (stdout += String(d)));
		child.stderr.on("data", (d) => (stderr += String(d)));
		child.on("error", (err) => {
			if (!done) {
				done = true;
				clearTimeout(timer);
				reject(new Error(`sftp konnte nicht gestartet werden: ${err.message}`));
			}
		});
		child.on("close", (code) => {
			if (!done) {
				done = true;
				clearTimeout(timer);
				resolve({ code, stdout, stderr });
			}
		});
		child.stdin.write(batch);
		child.stdin.end();
	});
}

/** Turns typical sftp error output into a hint in plain German. */
export function explainSftpFailure(result: SftpResult): string {
	const text = `${result.stderr}\n${result.stdout}`;
	if (/Permission denied \(publickey/i.test(text) || /Permission denied/i.test(text) && /publickey/i.test(text)) {
		return "Anmeldung abgelehnt: Der Schlüssel passt nicht zum Benutzer oder ist beim Server nicht hinterlegt. Ist der Schlüssel mit Passphrase geschützt, muss er im macOS-Schlüsselbund oder in ssh-agent geladen sein.";
	}
	if (/Could not resolve hostname|Name or service not known|nodename nor servname/i.test(text)) {
		return "Der Server (Host) wurde nicht gefunden. Name und Internetverbindung prüfen.";
	}
	if (/Connection timed out|Connection refused|No route to host/i.test(text)) {
		return "Keine Verbindung zum Server (Zeitüberschreitung oder abgelehnt). Host und Port prüfen.";
	}
	if (/Host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED/i.test(text)) {
		return "Der Server-Schlüssel hat sich geändert oder ist unbekannt. Aus Sicherheitsgründen wird nicht hochgeladen. Prüfe den Eintrag in ~/.ssh/known_hosts.";
	}
	if (/No such file or directory/i.test(text) && /identity|key/i.test(text)) {
		return "Die SSH-Schlüsseldatei wurde nicht gefunden. Pfad in den Einstellungen prüfen.";
	}
	if (/Permission denied|Failure/i.test(text)) {
		return "Der Server hat das Schreiben abgelehnt (keine Berechtigung oder Zielordner nicht erlaubt). Zielordner prüfen.";
	}
	return "Der Upload ist fehlgeschlagen.";
}
