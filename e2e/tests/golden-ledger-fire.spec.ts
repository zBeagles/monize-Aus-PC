import { test, expect } from "../fixtures";
import { readGolden } from "../helpers/golden-ledger";

// The golden ledger's FIRE couple on screen. The saved scenario is the
// hand-derived couple of slice 4b (backend/test/fixtures/golden-ledger/
// ledger-fire-couple.json), with the old rules pinned so the figures stay the
// hand-derived ones: no super earnings tax, no capital gains indexation, no
// Age Pension. The planner projects from the calendar year the server is in,
// so every year in the scenario and the answer sheet is shifted by the same
// number of years; the amounts are in today's dollars and do not move.

interface PersonInput extends Record<string, unknown> {
  birthDate: string;
}
interface AdjustmentInput extends Record<string, unknown> {
  fromYear: number;
  toYear: number | null;
}
interface CoupleLedger {
  projectionStartYear: number;
  inputs: Record<string, unknown> & {
    people: PersonInput[];
    adjustments: AdjustmentInput[];
    annualExpenses: number;
  };
}
interface YearRow {
  year: number;
  nonSuperStart: number;
  superStart: number;
  bridgeRequired: number;
  superRequired: number;
}
interface CoupleExpected {
  preservationYear: number;
  fire: { year: number; ageAlex: number; ageSam: number };
  years: YearRow[];
}

const LEDGER = readGolden<CoupleLedger>("ledger-fire-couple.json");
const EXPECTED = readGolden<CoupleExpected>("expected-fire-couple.json");

// A year of spending lower than the ledger's, worked by the same independent
// model (see DERIVATIONS.md, slice 4b, "enter a value").
const LOWER_SPENDING = 80_000;
const LOWER_SPENDING_FIRE = { year: 2034, ageAlex: 54 };

const shiftYear = (iso: string, by: number) =>
  `${Number(iso.slice(0, 4)) + by}${iso.slice(4)}`;

const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n,
  );

async function saveCouple(
  api: {
    get<T>(p: string): Promise<T>;
    post<T>(p: string, b: unknown): Promise<T>;
  },
  shift: number,
) {
  const defaults = await api.get<
    Record<string, unknown> & {
      people: Record<string, unknown>[];
      agePension: object;
    }
  >("/fire/defaults");
  const fromLedger = Object.fromEntries(
    // The ledger writes the two optional levies as a note ("off"); the planner's
    // defaults already leave them off, so only the object-valued fields go in.
    Object.entries(LEDGER.inputs).filter(
      ([k, v]) =>
        !["people", "adjustments"].includes(k) &&
        !(
          typeof v === "string" &&
          /^(medicareLevySurcharge|division293)$/.test(k)
        ),
    ),
  );
  const inputs = {
    ...defaults,
    ...fromLedger,
    // The hand-derived figures are under the old rules; pin them.
    superAccumulationTaxRate: 0,
    capitalGains: { indexationFrom2027: false, minimumTaxRate: 0.3 },
    agePension: { ...defaults.agePension, applies: false },
    people: LEDGER.inputs.people.map((p) => ({
      ...defaults.people[0],
      ...p,
      birthDate: shiftYear(p.birthDate, shift),
    })),
    adjustments: LEDGER.inputs.adjustments.map((a) => ({
      ...a,
      fromYear: a.fromYear + shift,
      toYear: a.toYear === null ? null : a.toYear + shift,
    })),
  };
  await api.post("/fire/scenarios", { name: "Golden couple", inputs });
}

test.describe("Golden ledger: FIRE couple on screen", () => {
  const shift = new Date().getFullYear() - LEDGER.projectionStartYear;

  test.beforeEach(async ({ api }) => {
    await saveCouple(api, shift);
  });

  test("the headline figures are the hand-derived ones", async ({
    authedPage: page,
  }) => {
    await page.goto("/fire");
    const fireYear = EXPECTED.fire.year + shift;
    await expect(
      page.getByText(new RegExp(`You could reach FIRE in ${fireYear}`)),
    ).toBeVisible({ timeout: 30_000 });
    const main = page.locator("main");
    await expect(main).toContainText(
      `Age ${60}, in ${EXPECTED.preservationYear + shift}`,
    );
    // The oldest person's age at FIRE is the first person's (Alex).
    await expect(
      main.getByText("Oldest person").locator("xpath=following::*[1]"),
    ).toHaveText(String(EXPECTED.fire.ageAlex));
    await expect(main).toContainText("Not paid");
  });

  test("one year of workings matches the answer sheet", async ({
    authedPage: page,
  }) => {
    await page.goto("/fire");
    await expect(
      page.getByRole("button", { name: "Show workings" }),
    ).toBeVisible({ timeout: 30_000 });
    for (const sheetYear of [EXPECTED.years[0].year, EXPECTED.fire.year]) {
      const want = EXPECTED.years.find((y) => y.year === sheetYear) as YearRow;
      if (sheetYear === EXPECTED.years[0].year) {
        await page.getByRole("button", { name: "Show workings" }).click();
      }
      const row = page
        .getByRole("table")
        .first()
        .getByRole("row")
        .filter({
          has: page.getByRole("cell", {
            name: String(sheetYear + shift),
            exact: true,
          }),
        })
        .first();
      await expect(row).toBeVisible();
      const cells = (await row.innerText()).split("\t");
      for (const figure of [
        want.nonSuperStart,
        want.superStart,
        want.bridgeRequired,
        want.superRequired,
      ]) {
        expect(cells, `${sheetYear}: ${money(figure)}`).toContain(
          money(figure),
        );
      }
    }
  });

  test("lowering the spending moves the FIRE year as the sheet says", async ({
    authedPage: page,
  }) => {
    await page.goto("/fire");
    await expect(page.getByText(/You could reach FIRE in/)).toBeVisible({
      timeout: 30_000,
    });
    const spending = page.getByLabel("Yearly spending, excluding the mortgage");
    // The field is a formatted money input: select what is there and type over it.
    await spending.click();
    await spending.press("ControlOrMeta+a");
    await spending.pressSequentially(String(LOWER_SPENDING));
    await spending.blur();
    const fireYear = LOWER_SPENDING_FIRE.year + shift;
    await expect(
      page.getByText(new RegExp(`You could reach FIRE in ${fireYear}`)),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page
        .locator("main")
        .getByText("Oldest person")
        .locator("xpath=following::*[1]"),
    ).toHaveText(String(LOWER_SPENDING_FIRE.ageAlex));
  });
});
