import { describe, it, expect, vi, beforeEach } from "vitest";
import toast from "react-hot-toast";
import { render, screen, fireEvent, act } from "@/test/render";
import { ExportImportCard } from "./ExportImportCard";
import type { ExportImportResult } from "@/types/email-receipts";

const api = vi.hoisted(() => ({ importExport: vi.fn() }));
vi.mock("@/lib/email-receipts-api", () => ({
  emailReceiptsApi: { mailbox: { importExport: api.importExport } },
}));
vi.mock("@/lib/logger", () => ({
  createLogger: () => ({
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  }),
}));

function result(over: Partial<ExportImportResult> = {}): ExportImportResult {
  return {
    source: "paypal",
    receipts: 7,
    stored: 6,
    duplicates: 1,
    held: 0,
    ignoredRows: 9,
    unreadableRows: 0,
    error: null,
    processed: 6,
    busy: false,
    ...over,
  };
}

const csv = (name = "activity.csv") =>
  new File(["Date,Time"], name, { type: "text/csv" });

function pick(file: File) {
  const input = screen.getByLabelText("PayPal export (.csv)", {
    exact: false,
  }) as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
}

describe("ExportImportCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps the import button disabled until a file is chosen", () => {
    render(<ExportImportCard />);
    expect(
      screen.getByRole("button", { name: "Import PayPal export" }),
    ).toBeDisabled();
    expect(screen.getByText("No file chosen")).toBeInTheDocument();
  });

  it("uploads the chosen file as a PayPal export and reports what was stored", async () => {
    api.importExport.mockResolvedValue(result({ held: 1 }));
    render(<ExportImportCard />);
    const file = csv();
    pick(file);
    expect(screen.getByText("activity.csv")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Import PayPal export" }),
      );
    });
    expect(api.importExport).toHaveBeenCalledWith("paypal", file);
    expect(
      screen.getByText("Read 7 purchases: 6 stored, 1 already imported."),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 purchase is listed only/)).toBeInTheDocument();
    expect(screen.getByText(/Processed 6 purchases/)).toBeInTheDocument();
    expect(screen.getByText("No file chosen")).toBeInTheDocument();
  });

  it("sends an Amazon export once Amazon is chosen", async () => {
    api.importExport.mockResolvedValue(
      result({ source: "amazon", unreadableRows: 2, busy: true }),
    );
    render(<ExportImportCard />);
    fireEvent.click(screen.getByRole("button", { name: "Amazon" }));
    expect(screen.getByRole("button", { name: "Amazon" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const file = csv("orders.csv");
    fireEvent.change(
      screen.getByLabelText("Amazon export (.csv)", { exact: false }),
      { target: { files: [file] } },
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Import Amazon export" }),
      );
    });
    expect(api.importExport).toHaveBeenCalledWith("amazon", file);
    expect(screen.getByText(/2 rows could not be read/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "The purchases are stored. Monize matches them at the next import or mailbox read.",
      ),
    ).toBeInTheDocument();
  });

  it("says a file is not the export chosen, and keeps the file", async () => {
    api.importExport.mockResolvedValue(
      result({ error: "not_recognised", receipts: 0, stored: 0 }),
    );
    render(<ExportImportCard />);
    pick(csv());
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Import PayPal export" }),
      );
    });
    expect(screen.getByText(/This file is not a PayPal export/)).toBeInTheDocument();
    expect(screen.getByText("activity.csv")).toBeInTheDocument();
  });

  it("shows a failed request as an error, never as an empty result", async () => {
    api.importExport.mockRejectedValue(new Error("boom"));
    render(<ExportImportCard />);
    pick(csv());
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Import PayPal export" }),
      );
    });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalled();
    expect(screen.queryByText(/Read \d+ purchases/)).not.toBeInTheDocument();
  });
});
