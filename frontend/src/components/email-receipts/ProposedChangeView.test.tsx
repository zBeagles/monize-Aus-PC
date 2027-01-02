import { describe, it, expect, vi } from "vitest";
import { act, render, screen, within, fireEvent, waitFor } from "@/test/render";
import { payeesApi } from "@/lib/payees";
import { ProposedChangeView } from "./ProposedChangeView";

// The payee list loads asynchronously. Keep it pending by default so no other
// test sees an update outside act(); the payee test resolves it itself.
vi.mock("@/lib/payees", () => ({
  payeesApi: { getAll: vi.fn(() => new Promise(() => undefined)) },
}));

vi.mock("@/lib/categories", () => ({
  categoriesApi: {
    getAll: vi.fn(async () => [
      {
        id: "cat-groceries",
        name: "Groceries",
        parentId: null,
        categoryType: "expense",
        isHidden: false,
      },
    ]),
  },
}));

const current = {
  id: "tx-1",
  date: "2026-09-11",
  amount: -15,
  currencyCode: "USD",
  payeeName: null,
  categoryName: null,
  description: "CARD PURCHASE",
  referenceNumber: null,
  tagNames: [] as string[],
  splits: null as
    | { categoryName: string | null; amount: number; memo: string | null }[]
    | null,
};

describe("ProposedChangeView", () => {
  it('shows the transaction now beside what approval sets, and "No change" for fields it leaves alone', () => {
    render(
      <ProposedChangeView
        current={current}
        change={{
          payeeName: "Example Shop",
          categoryName: null,
          description: "CARD PURCHASE | PayPal export: Example Shop",
          referenceNumber: "PAY1",
          splits: null,
          tagNames: [],
        }}
      />,
    );
    const table = screen.getByRole("table");
    const payee = within(table)
      .getByRole("rowheader", { name: "Payee" })
      .closest("tr")!;
    expect(within(payee).getByText("None")).toBeInTheDocument();
    expect(within(payee).getByText("Example Shop")).toBeInTheDocument();
    const category = within(table)
      .getByRole("rowheader", { name: "Category" })
      .closest("tr")!;
    expect(within(category).getByText("No change")).toBeInTheDocument();
    const tags = within(table)
      .getByRole("rowheader", { name: "Tags" })
      .closest("tr")!;
    expect(within(tags).getByText("No change")).toBeInTheDocument();
    expect(
      within(table).getByText("The proposal does not change the amount."),
    ).toBeInTheDocument();
  });

  it("lists the split lines, each with its amount, when the proposal splits the transaction", () => {
    render(
      <ProposedChangeView
        current={current}
        change={{
          payeeName: null,
          categoryName: null,
          description: null,
          referenceNumber: null,
          splits: [
            { categoryName: "Tools", amount: -9.38, memo: null },
            { categoryName: "Home", amount: -5.62, memo: null },
          ],
          tagNames: ["Gift"],
        }}
      />,
    );
    expect(screen.getByText("2 split lines")).toBeInTheDocument();
    expect(screen.getByText(/Tools/)).toBeInTheDocument();
    expect(screen.getByText(/Home/)).toBeInTheDocument();
    expect(screen.getByText("Gift")).toBeInTheDocument();
  });

  it("shows the tags the transaction has now, and what approval leaves on it together", () => {
    render(
      <ProposedChangeView
        current={{ ...current, tagNames: ["Business", "Gift"] }}
        change={{
          payeeName: null,
          categoryName: null,
          description: null,
          referenceNumber: null,
          splits: null,
          tagNames: ["Gift", "Tax"],
        }}
      />,
    );
    const table = screen.getByRole("table");
    const tags = within(table)
      .getByRole("rowheader", { name: "Tags" })
      .closest("tr")!;
    expect(within(tags).getByText("Business, Gift")).toBeInTheDocument();
    expect(within(tags).getByText("Business, Gift, Tax")).toBeInTheDocument();
  });

  it("shows the split lines the transaction has now, not None", () => {
    render(
      <ProposedChangeView
        current={{
          ...current,
          splits: [
            { categoryName: "Tools", amount: -9.38, memo: null },
            { categoryName: null, amount: -5.62, memo: null },
          ],
        }}
        change={{
          payeeName: null,
          categoryName: null,
          description: null,
          referenceNumber: null,
          splits: null,
          tagNames: [],
        }}
      />,
    );
    const table = screen.getByRole("table");
    const category = within(table)
      .getByRole("rowheader", { name: "Category" })
      .closest("tr")!;
    expect(within(category).getByText("2 split lines")).toBeInTheDocument();
    expect(within(category).queryByText("None")).not.toBeInTheDocument();
    expect(within(category).getByText(/Tools/)).toBeInTheDocument();
  });

  it("lets the person edit the tags to add, saved as a list", async () => {
    const onSave = vi.fn(async () => undefined);
    await act(async () => {
      render(
        <ProposedChangeView
          current={current}
          change={{
            payeeName: null,
            categoryName: null,
            description: null,
            referenceNumber: null,
            splits: null,
            tagNames: ["Travel"],
          }}
          onSave={onSave}
        />,
      );
    });
    const tags = screen.getByLabelText("Tags to add, separated by commas");
    expect(tags).toHaveValue("Travel");
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled();
    fireEvent.change(tags, { target: { value: "Travel, Holiday , " } });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ tagNames: ["Travel", "Holiday"] }),
      ),
    );
  });

  it("lets the person change the payee, description and Ref # in If approved, and saves what they typed", async () => {
    const onSave = vi.fn(async () => undefined);
    vi.mocked(payeesApi.getAll).mockResolvedValueOnce([
      { id: "p1", name: "Example Shop" },
      { id: "p2", name: "Another Shop" },
    ] as never);
    await act(async () => {
      render(
        <ProposedChangeView
          current={current}
          change={{
            payeeName: "Example Shop",
            categoryName: null,
            description: null,
            referenceNumber: null,
            splits: null,
            tagNames: [],
          }}
          onSave={onSave}
        />,
      );
    });
    const payee = screen.getByLabelText("Payee to set");
    expect(payee).toHaveValue("Example Shop");
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled();
    fireEvent.click(payee);
    fireEvent.click(await screen.findByText("Another Shop"));
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        categoryName: "",
        payeeName: "Another Shop",
        description: "",
        referenceNumber: "",
        tagNames: [],
      }),
    );
  });

  it("offers the existing categories in If approved and saves the one chosen", async () => {
    const onSave = vi.fn(async () => undefined);
    render(
      <ProposedChangeView
        current={current}
        change={{
          payeeName: null,
          categoryName: null,
          description: null,
          referenceNumber: null,
          splits: null,
          tagNames: [],
        }}
        onSave={onSave}
      />,
    );
    const category = await screen.findByLabelText("Category to set");
    fireEvent.focus(category);
    fireEvent.change(category, { target: { value: "Groc" } });
    const option = await screen.findByText("Groceries");
    fireEvent.click(option);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ categoryName: "Groceries" }),
      ),
    );
  });

  it("keeps a split proposal read only in the category row", () => {
    render(
      <ProposedChangeView
        current={current}
        change={{
          payeeName: null,
          categoryName: null,
          description: null,
          referenceNumber: null,
          splits: [{ categoryName: "Dining", amount: -12, memo: null }],
          tagNames: [],
        }}
        onSave={vi.fn(async () => undefined)}
      />,
    );
    expect(screen.queryByLabelText("Category to set")).toBeNull();
  });
});
