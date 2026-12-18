/** Normalizes a remote path to "/a/b/" (absolute, single slashes, trailing slash). */
export function normalizeRemoteDir(path: string): string {
	return `/${path.trim().split("/").filter(Boolean).join("/")}/`.replace(/^\/\/$/, "/");
}

/** Problem description if the path is unusable as a remote directory, else null. */
export function remoteDirProblem(path: string): string | null {
	const p = path.trim();
	if (!p.startsWith("/")) {
		return "Der Pfad auf dem Server muss mit / beginnen";
	}
	if (p.split("/").includes("..")) {
		return 'Der Pfad auf dem Server darf kein ".." enthalten';
	}
	for (let i = 0; i < p.length; i++) {
		if (p.charCodeAt(i) < 32) {
			return "Der Pfad auf dem Server enthält Steuerzeichen";
		}
	}
	if (normalizeRemoteDir(p) === "/") {
		return "Der Pfad auf dem Server darf nicht das Hauptverzeichnis sein";
	}
	return null;
}

/** The allowed root that contains `target` (or equals it), or null. Roots are compared as whole path segments. */
export function containingRoot(target: string, roots: string[]): string | null {
	const t = normalizeRemoteDir(target);
	let best: string | null = null;
	for (const r of roots) {
		if (remoteDirProblem(r) !== null) {
			continue;
		}
		const root = normalizeRemoteDir(r);
		if (t.startsWith(root) && (best === null || root.length > best.length)) {
			best = root;
		}
	}
	return best;
}

export const MARKER_NAME = ".allinkl-publisher";
export const REMOTE_MANIFEST_NAME = ".publish-manifest.json";
