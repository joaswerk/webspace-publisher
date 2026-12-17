import { Platform } from "obsidian";

/**
 * Node modules (fs, path) and free folders outside the vault exist only in the
 * desktop app. `isMobile` also covers Obsidian's mobile emulation on the desktop,
 * where Node modules are blocked as well.
 */
export function canUseNodeFs(): boolean {
	return Platform.isDesktopApp && !Platform.isMobile;
}
