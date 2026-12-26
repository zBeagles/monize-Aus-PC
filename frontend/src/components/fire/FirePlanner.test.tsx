import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@/test/render";
import { FirePlanner } from "./FirePlanner";
import { fireInputsFixture, fireProjectionFixture } from "./fire-fixtures";

vi.mock("@/components/layout/PageLayout", () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/hooks/useFinancialToday", () => ({
  useFinancialToday: () => "2026-12-07",
}));

const getDefaults = vi.fn();
const listScenarios = vi.fn();
const project = vi.fn();
const recordProgress = vi.fn();
const createScenario = vi.fn();
const updateScenario = vi.fn();
const deleteScenario = vi.fn();
vi.mock("@/lib/fire", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/fire")>()),
  fireApi: {
    getDefaults: (...a: unknown[]) => getDefaults(...a),
    listScenarios: (...a: unknown[]) => listScenarios(...a),
    project: (...a: unknown[]) => project(...a),
    recordProgress: (...a: unknown[]) => recordProgress(...a),
    createScenario: (...a: unknown[]) => createScenario(...a),
    updateScenario: (...a: unknown[]) => updateScenario(...a),
    deleteScenario: (...a: unknown[]) => deleteScenario(...a),
  },
}));

const getAllAccounts = vi.fn();
vi.mock("@/lib/accounts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/accounts")>()),
  accountsApi: { getAll: (...a: unknown[]) => getAllAccounts(...a) },
}));

const listFunds = vi.fn();
vi.mock("@/lib/superannuation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/superannuation")>()),
  superannuationApi: { listFunds: (...a: unknown[]) => listFunds(...a) },
}));

describe("FirePlanner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getDefaults.mockResolvedValue(fireInputsFixture());
    listScenarios.mockResolvedValue([]);
    project.mockResolvedValue(fireProjectionFixture());
    getAllAccounts.mockResolvedValue([]);
    listFunds.mockResolvedValue([]);
    recordProgress.mockResolvedValue({ scenarios: [], notRecorded: [] });
  });

  it("projects the defaults and shows the FIRE year", async () => {
    await act(async () => {
      render(<FirePlanner />);
    });
    expect(
      await screen.findByText(
        "You could reach FIRE in 2035, 9 years from now",
        {},
        { timeout: 2000 },
      ),
    ).toBeInTheDocument();
    expect(project).toHaveBeenCalledWith(fireInputsFixture());
    expect(screen.getByText("Age 60, in 2045")).toBeInTheDocument();
    expect(screen.getByText("Lasts to 2085")).toBeInTheDocument();
    expect(screen.getByText("Projected balances")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show workings" }));
    expect(screen.getByText("Bridging to super")).toBeInTheDocument();
  });

  it("keeps the assumptions when moving to the analysis and back", async () => {
    await act(async () => {
      render(<FirePlanner />);
    });
    fireEvent.click(await screen.findByRole("tab", { name: "Advanced analysis" }));
    expect(screen.getByText("Life stages")).toBeInTheDocument();
    expect(screen.queryByText("Changes over time")).toBeNull();
    fireEvent.change(screen.getByLabelText("Years of part-time work"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Planner" }));
    expect(screen.getByText("Changes over time")).toBeInTheDocument();
    await waitFor(
      () =>
        expect(project).toHaveBeenLastCalledWith(
          expect.objectContaining({ partTimeYears: 4 }),
        ),
      { timeout: 2000 },
    );
  });

  it("asks for the projection again on Refresh and says when it last arrived", async () => {
    await act(async () => {
      render(<FirePlanner />);
    });
    await waitFor(() => expect(project).toHaveBeenCalledTimes(1), {
      timeout: 2000,
    });
    await waitFor(
      () => expect(screen.getByText(/^Last refreshed /)).toBeInTheDocument(),
      { timeout: 2000 },
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    });
    await waitFor(() => expect(project).toHaveBeenCalledTimes(2), {
      timeout: 2000,
    });
    await waitFor(
      () => expect(screen.getByText(/^Last refreshed /)).toBeInTheDocument(),
      { timeout: 2000 },
    );
  });

  it("says when FIRE is never reached instead of showing a year", async () => {
    project.mockResolvedValue(
      fireProjectionFixture({
        fireYear: null,
        yearsToFire: null,
        ageAtFire: null,
        additionalSuperHelps: null,
      }),
    );
    await act(async () => {
      render(<FirePlanner />);
    });
    expect(
      await screen.findByText(
        "FIRE is not reached by 2085 with these assumptions",
        {},
        { timeout: 2000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Not reached").length).toBeGreaterThan(0);
  });

  it("does not project while the return mix falls short of 100%", async () => {
    await act(async () => {
      render(<FirePlanner />);
    });
    await waitFor(() => expect(project).toHaveBeenCalledTimes(1), {
      timeout: 2000,
    });
    const unrealised = screen.getByLabelText("Unrealised growth");
    await act(async () => {
      fireEvent.change(unrealised, { target: { value: "60" } });
      fireEvent.blur(unrealised);
    });
    expect(
      await screen.findByText(/must add up to 100% before a projection/),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("The parts add up to");
  });

  it("saves a new scenario under the name given", async () => {
    createScenario.mockImplementation(
      async (name: string, inputs: unknown) => ({
        id: "s-1",
        name,
        inputs,
        createdAt: "",
        updatedAt: "",
      }),
    );
    await act(async () => {
      render(<FirePlanner />);
    });
    await screen.findByLabelText("Scenario name");
    fireEvent.change(screen.getByLabelText("Scenario name"), {
      target: { value: "Lean FIRE" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(createScenario).toHaveBeenCalledWith(
      "Lean FIRE",
      fireInputsFixture(),
    );
    expect(
      await screen.findByRole("option", { name: "Lean FIRE" }),
    ).toBeInTheDocument();
  });

  it("opens on the saved scenario and can delete it", async () => {
    const saved = { ...fireInputsFixture(), annualExpenses: 90000 };
    listScenarios.mockResolvedValue([
      {
        id: "s-9",
        name: "Fat FIRE",
        inputs: saved,
        createdAt: "",
        updatedAt: "",
      },
    ]);
    deleteScenario.mockResolvedValue(undefined);
    await act(async () => {
      render(<FirePlanner />);
    });
    await waitFor(() => expect(project).toHaveBeenCalledWith(saved), {
      timeout: 2000,
    });
    expect(screen.getByLabelText("Scenario name")).toHaveValue("Fat FIRE");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await act(async () => {
      fireEvent.click(
        screen.getAllByRole("button", { name: "Delete" }).at(-1)!,
      );
    });
    expect(deleteScenario).toHaveBeenCalledWith("s-9");
    await waitFor(() =>
      expect(screen.getByLabelText("Scenario name")).toHaveValue(""),
    );
  });

  it("reopens on the scenario saved last, not the first by name", async () => {
    const older = { ...fireInputsFixture(), annualExpenses: 50000 };
    const newer = { ...fireInputsFixture(), annualExpenses: 77000 };
    listScenarios.mockResolvedValue([
      {
        id: "s-a",
        name: "Aardvark",
        inputs: older,
        createdAt: "",
        updatedAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "s-z",
        name: "Zebra",
        inputs: newer,
        createdAt: "",
        updatedAt: "2026-12-09T00:00:00Z",
      },
    ]);
    await act(async () => {
      render(<FirePlanner />);
    });
    await waitFor(() => expect(project).toHaveBeenCalledWith(newer), {
      timeout: 2000,
    });
    expect(screen.getByLabelText("Scenario name")).toHaveValue("Zebra");
  });

  it("shows what the picked accounts are worth beside the amounts typed", async () => {
    const saved = {
      ...fireInputsFixture(),
      people: [
        { ...fireInputsFixture().people[0], nonSuperAccountIds: ["acc-1"] },
      ],
    };
    listScenarios.mockResolvedValue([
      { id: "s-1", name: "Mine", inputs: saved, createdAt: "", updatedAt: "" },
    ]);
    getAllAccounts.mockResolvedValue([
      {
        id: "acc-1",
        name: "Share account",
        accountType: "INVESTMENT",
        isClosed: false,
      },
      {
        id: "acc-2",
        name: "Visa",
        accountType: "CREDIT_CARD",
        isClosed: false,
      },
    ]);
    project.mockResolvedValue({
      ...fireProjectionFixture(),
      linkedBalances: [{ nonSuper: 64000, super: 0 }],
    });
    await act(async () => {
      render(<FirePlanner />);
    });
    expect(
      await screen.findByText(
        /Worth .*64,000.* now in Monize/,
        {},
        { timeout: 2000 },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Other investments not in Monize"),
    ).toBeInTheDocument();
  });

  it("lists the accounts a saved scenario picked, ticked, so they can be taken off", async () => {
    const saved = {
      ...fireInputsFixture(),
      people: [
        { ...fireInputsFixture().people[0], nonSuperAccountIds: ["acc-1"] },
      ],
    };
    listScenarios.mockResolvedValue([
      { id: "s-1", name: "Mine", inputs: saved, createdAt: "", updatedAt: "" },
    ]);
    getAllAccounts.mockResolvedValue([
      {
        id: "acc-1",
        name: "Share account",
        accountType: "INVESTMENT",
        isClosed: false,
      },
      { id: "acc-3", name: "Savings", accountType: "SAVINGS", isClosed: false },
    ]);
    await act(async () => {
      render(<FirePlanner />);
    });
    const trigger = await screen.findByRole(
      "button",
      { name: /Share account/ },
      { timeout: 2000 },
    );
    fireEvent.click(trigger);
    const picked = await screen.findByRole("checkbox", {
      name: "Share account",
    });
    expect(picked).toBeChecked();
    fireEvent.click(picked);
    expect(await screen.findAllByText("None picked")).toHaveLength(2);
  });

  it("keeps an account picked in two boxes ticked in both, so it can be taken off either", async () => {
    const saved = {
      ...fireInputsFixture(),
      people: [
        {
          ...fireInputsFixture().people[0],
          nonSuperAccountIds: ["acc-1"],
          superAccountIds: ["acc-1"],
        },
      ],
    };
    listScenarios.mockResolvedValue([
      { id: "s-1", name: "Mine", inputs: saved, createdAt: "", updatedAt: "" },
    ]);
    getAllAccounts.mockResolvedValue([
      {
        id: "acc-1",
        name: "Share account",
        accountType: "INVESTMENT",
        isClosed: false,
      },
    ]);
    await act(async () => {
      render(<FirePlanner />);
    });
    const triggers = await screen.findAllByRole(
      "button",
      { name: /Share account/ },
      { timeout: 2000 },
    );
    expect(triggers).toHaveLength(2);
    fireEvent.click(triggers[1]);
    expect(
      await screen.findByRole("checkbox", { name: "Share account" }),
    ).toBeChecked();
  });

  it("lists a picked account Monize no longer has, ticked, so it can be taken off", async () => {
    const saved = {
      ...fireInputsFixture(),
      people: [
        { ...fireInputsFixture().people[0], nonSuperAccountIds: ["gone-1"] },
      ],
    };
    listScenarios.mockResolvedValue([
      { id: "s-1", name: "Mine", inputs: saved, createdAt: "", updatedAt: "" },
    ]);
    getAllAccounts.mockResolvedValue([
      {
        id: "acc-1",
        name: "Share account",
        accountType: "INVESTMENT",
        isClosed: false,
      },
    ]);
    await act(async () => {
      render(<FirePlanner />);
    });
    fireEvent.click(
      await screen.findByRole(
        "button",
        { name: /An account no longer in Monize/ },
        { timeout: 2000 },
      ),
    );
    const gone = await screen.findByRole("checkbox", {
      name: "An account no longer in Monize",
    });
    expect(gone).toBeChecked();
    fireEvent.click(gone);
    expect(await screen.findAllByText("None picked")).toHaveLength(2);
  });

  it("shows the server's reason when it refuses an account it cannot value", async () => {
    const { AxiosError } = await import("axios");
    const refusal = new AxiosError("Bad Request", "400", undefined, undefined, {
      status: 400,
      data: {
        message: "US shares is in USD and there is no exchange rate to AUD.",
      },
    } as never);
    project.mockRejectedValue(refusal);
    await act(async () => {
      render(<FirePlanner />);
    });
    expect(
      await screen.findByText(
        "US shares is in USD and there is no exchange rate to AUD.",
        {},
        { timeout: 2000 },
      ),
    ).toBeInTheDocument();
  });

  it("says so when the planner cannot load", async () => {
    getDefaults.mockRejectedValue(new Error("offline"));
    await act(async () => {
      render(<FirePlanner />);
    });
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
  });

  it("imports a scenario file as a new unsaved scenario and exports the current one", async () => {
    const imported = { ...fireInputsFixture(), annualExpenses: 77000 };
    const file = new File(
      [
        JSON.stringify({
          format: "monize-fire-scenario",
          version: 1,
          name: "From file",
          inputs: imported,
        }),
      ],
      "s.json",
      { type: "application/json" },
    );
    // jsdom's File has no text() in some versions.
    if (!file.text)
      Object.defineProperty(file, "text", {
        value: async () => await new Response(file).text(),
      });
    await act(async () => {
      render(<FirePlanner />);
    });
    await screen.findByText(
      "You could reach FIRE in 2035, 9 years from now",
      {},
      { timeout: 2000 },
    );
    fireEvent.change(screen.getByTestId("fire-import-file"), {
      target: { files: [file] },
    });
    await waitFor(() => expect(project).toHaveBeenCalledWith(imported), {
      timeout: 2000,
    });
    expect(screen.getByLabelText("Scenario name")).toHaveValue("From file");
    expect(
      screen.getByRole("button", { name: "Export to file" }),
    ).toBeInTheDocument();
  });
});
