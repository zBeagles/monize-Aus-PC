import { join } from "path";

import { installDownloadSaveDialog } from "./download-save-dialog";

describe("installDownloadSaveDialog", () => {
  it("asks where to save, starting in Documents with the file's own name", () => {
    let handler: (event: unknown, item: unknown) => void = () => undefined;
    const session = {
      on: (_name: string, fn: typeof handler) => {
        handler = fn;
      },
    };
    installDownloadSaveDialog(session as never, "/docs");
    const setSaveDialogOptions = jest.fn();
    handler(
      {},
      {
        getFilename: () => "monize-backup-2026-12-17.json.gz",
        setSaveDialogOptions,
      },
    );
    expect(setSaveDialogOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultPath: join("/docs", "monize-backup-2026-12-17.json.gz"),
      }),
    );
  });
});
