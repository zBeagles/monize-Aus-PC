import { win32, posix } from "path";
import { listWindowsDrives, parentFolder } from "./browse-locations";

describe("listWindowsDrives", () => {
  it("lists only the drives that answer", async () => {
    const stat = async (path: string) => {
      if (path !== "C:\\" && path !== "Z:\\") throw new Error("ENOENT");
    };

    expect(await listWindowsDrives(stat)).toEqual(["C:\\", "Z:\\"]);
  });

  it("leaves out a drive that hangs", async () => {
    jest.useFakeTimers();
    try {
      const listing = listWindowsDrives((path) =>
        path === "C:\\" ? Promise.resolve() : new Promise(() => undefined),
      );
      await jest.advanceTimersByTimeAsync(3000);

      expect(await listing).toEqual(["C:\\"]);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("parentFolder", () => {
  it("goes from a drive or share root to the drive list", () => {
    expect(parentFolder("C:\\", true, win32)).toBe("");
    expect(parentFolder("\\\\nas\\share\\", true, win32)).toBe("");
  });

  it("goes up one folder elsewhere", () => {
    expect(parentFolder("D:\\backups", true, win32)).toBe("D:\\");
    expect(parentFolder("/data/backups", false, posix)).toBe("/data");
  });

  it("stops at the root when there is no drive list", () => {
    expect(parentFolder("/", false, posix)).toBeNull();
  });
});
