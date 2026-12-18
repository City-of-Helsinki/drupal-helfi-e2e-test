import os from 'node:os';
import path from 'node:path';

/**
 * Gets the filesystem path for storing Playwright's authentication state.
 *
 * This function determines the appropriate directory for storing the browser's
 * storage state (cookies, local storage) between test runs.
 * It checks for custom directories in the following order of priority:
 * 1. STORAGE_STATE_DIR - Custom directory from environment variables
 * 2. XDG_RUNTIME_DIR - XDG Base Directory specification
 * 3. TMPDIR - System temporary directory
 * 4. Fallback to OS-specific temporary directory
 *
 * @param site - Optional site name for a site specific file
 *   (storageState-<site>.json), used by the per-site consent setup projects.
 * @returns {string} Absolute path to the storage state file
 *
 * @example
 *   Basic usage: const statePath = getStorageStatePath();
 *   Typical output: '/tmp/storageState.json' or similar
 */
export const getStorageStatePath = (site?: string): string => {
  const dir = process.env.STORAGE_STATE_DIR || process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || os.tmpdir();
  return path.resolve(dir, site ? `storageState-${site}.json` : 'storageState.json');
};
