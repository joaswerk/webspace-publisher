/**
 * Opens the system file/folder dialog (Finder on macOS) through a hidden HTML input.
 * Works on the desktop; the absolute path comes from Electron (File.path or webUtils).
 */
interface ElectronLike {
	webUtils?: { getPathForFile(file: File): string };
}

function absolutePathOf(file: File): string {
	try {
		// eslint-disable-next-line @typescript-eslint/no-require-imports -- desktop only, optional
		const electron = require("electron") as ElectronLike;
		const viaUtils = electron.webUtils?.getPathForFile(file);
		if (viaUtils) {
			return viaUtils;
		}
	} catch {
		/* fall through to File.path */
	}
	return (file as File & { path?: string }).path ?? "";
}

function openDialog(configure: (input: HTMLInputElement) => void): Promise<File[]> {
	return new Promise((resolve) => {
		const input = document.createElement("input");
		input.type = "file";
		input.style.display = "none";
		configure(input);
		input.addEventListener("change", () => {
			const files = Array.from(input.files ?? []);
			input.remove();
			resolve(files);
		});
		input.addEventListener("cancel", () => {
			input.remove();
			resolve([]);
		});
		document.body.appendChild(input);
		input.click();
	});
}

/** Lets the user pick one file. Returns its absolute path, or null if cancelled. */
export async function pickFilePath(): Promise<string | null> {
	const files = await openDialog(() => undefined);
	return files.length > 0 ? absolutePathOf(files[0]) || null : null;
}

/** Lets the user pick a folder. Returns its absolute path, or null if cancelled or empty folder. */
export async function pickFolderPath(): Promise<string | null> {
	const files = await openDialog((input) => {
		input.setAttribute("webkitdirectory", "");
	});
	if (files.length === 0) {
		return null;
	}
	const first = files[0];
	const abs = absolutePathOf(first).replace(/\\/g, "/");
	const rel = (first as File & { webkitRelativePath?: string }).webkitRelativePath ?? "";
	if (!abs || !rel) {
		return null;
	}
	// rel = "<Ordner>/sub/datei"; strip everything after the chosen folder name.
	const depthBelow = rel.split("/").length - 2;
	const parts = abs.split("/");
	return parts.slice(0, parts.length - 1 - depthBelow).join("/") || null;
}
