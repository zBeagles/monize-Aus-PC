import { promises as fs } from "fs";
import * as defaultPathApi from "path";
import type { PathApi } from "../backup-paths";

/**
 * Where the folder picker can go beyond one directory tree: the list of Windows
 * drives, and the way up to it.
 */

/** The `current` value that stands for the list of drives. */
export const DRIVE_LIST = "";

/** A disconnected network drive can hang a `stat`; it is left out instead. */
const DRIVE_PROBE_TIMEOUT_MS = 3000;

const DRIVE_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

async function isReachable(
  root: string,
  stat: (path: string) => Promise<unknown>,
): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), DRIVE_PROBE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      stat(root).then(
        () => true,
        () => false,
      ),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The drive roots (`C:\\`, a mapped `Z:\\`) that answer right now. */
export async function listWindowsDrives(
  stat: (path: string) => Promise<unknown> = fs.stat,
): Promise<string[]> {
  const roots = DRIVE_LETTERS.map((letter) => `${letter}:\\`);
  const reachable = await Promise.all(
    roots.map((root) => isReachable(root, stat)),
  );
  return roots.filter((_, index) => reachable[index]);
}

/**
 * The folder above `current`: the drive list above a drive or share root when
 * there is one, `null` when there is nowhere to go.
 */
export function parentFolder(
  current: string,
  hasDriveList: boolean,
  pathApi: PathApi = defaultPathApi,
): string | null {
  if (current === pathApi.parse(current).root) {
    return hasDriveList ? DRIVE_LIST : null;
  }
  return pathApi.dirname(current);
}
