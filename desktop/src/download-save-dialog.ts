import { join } from "path";

import type { DownloadItem, Session } from "electron";

import { TEXT } from "./shell/strings";

/**
 * Every download the page starts (the backup export, report exports) asks the
 * user where to save it. `setSaveDialogOptions` makes Electron show its native
 * save dialog, opened in Documents with the server's file name; leaving it
 * unset lets a download land in a fixed folder without asking.
 */
export function installDownloadSaveDialog(
  session: Pick<Session, "on">,
  documentsDir: string,
): void {
  session.on(
    "will-download",
    (
      _event,
      item: Pick<DownloadItem, "getFilename" | "setSaveDialogOptions">,
    ) => {
      item.setSaveDialogOptions({
        title: TEXT.downloadSaveTitle,
        defaultPath: join(documentsDir, item.getFilename()),
      });
    },
  );
}
