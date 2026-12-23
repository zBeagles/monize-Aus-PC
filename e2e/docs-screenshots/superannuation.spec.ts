import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { apiFor, waitForReady } from "../readme/session";
import { cardOf, docShot, openDocsSession } from "./capture";

// website/docs/superannuation.md. The demo data has no super fund, so this
// marks its retirement account as one and records a year of contributions.

test.describe.configure({ timeout: 360_000 });

let context: BrowserContext;
let page: Page;

interface Named {
  id: string;
  name: string;
}

const FUND = "Super - Retirement - Cash";
const KINDS = [
  ["employerCategoryId", "Super: Employer SG"],
  ["salarySacrificeCategoryId", "Super: Salary Sacrifice"],
  ["personalConcessionalCategoryId", "Super: Personal Deductible"],
  ["nonConcessionalCategoryId", "Super: Non-Concessional"],
  ["feesCategoryId", "Super: Fees"],
  ["insuranceCategoryId", "Super: Insurance"],
  ["taxCategoryId", "Super: Tax"],
] as const;
const ENTRIES: Array<[string, string, number]> = [
  ["07-15", "Super: Employer SG", 2850],
  ["10-15", "Super: Employer SG", 2850],
  ["08-31", "Super: Salary Sacrifice", 1500],
  ["11-30", "Super: Salary Sacrifice", 1500],
  ["09-10", "Super: Personal Deductible", 1200],
  ["09-20", "Super: Non-Concessional", 5000],
  ["09-30", "Super: Fees", -92.5],
  ["09-30", "Super: Insurance", -148],
  ["10-31", "Super: Tax", -427.5],
];

test.beforeAll(async ({ browser }) => {
  context = await openDocsSession(browser);
  page = await context.newPage();
  await page.goto("/dashboard");
  const api = apiFor(page);
  const accounts = await api.get<Named[]>("/accounts");
  const fund = accounts.find((a) => a.name === FUND);
  if (!fund) throw new Error(`No account named ${FUND}: run australianise.mjs.`);
  let categories = await api.get<Named[]>("/categories");
  if (!categories.some((c) => c.name === KINDS[0][1])) {
    const settings: Record<string, string | number> = {
      concessionalCap: 32500,
      nonConcessionalCap: 130000,
      currencyCode: "AUD",
    };
    for (const [field, name] of KINDS) {
      await api.post("/categories", { name });
    }
    categories = await api.get<Named[]>("/categories");
    const id = (name: string) => categories.find((c) => c.name === name)!.id;
    for (const [field, name] of KINDS) settings[field] = id(name);
    await api.put("/superannuation/settings", settings);
    await api.put(`/superannuation/funds/${fund.id}`, {
      preservationDate: "2042-05-14",
      fundName: "Retirement fund",
      trackingMethod: "units",
    });
    const year = new Date().getUTCMonth() >= 6 ? 0 : -1;
    for (const [day, name, amount] of ENTRIES) {
      await api.post("/transactions", {
        accountId: fund.id,
        transactionDate: `${new Date().getUTCFullYear() + year}-${day}`,
        amount,
        currencyCode: "AUD",
        categoryId: id(name),
      });
    }
  }
});

test.afterAll(async () => {
  await context.close();
});

async function open() {
  await page.goto("/superannuation");
  await expect(
    page.getByRole("heading", { name: "Caps and categories" }),
  ).toBeVisible({ timeout: 60_000 });
  await waitForReady(page);
}

test("superannuation-page", async () => {
  await open();
  await docShot(page, "superannuation-page");
});

test("superannuation-funds", async () => {
  await open();
  const card = cardOf(page.getByRole("heading", { name: "Super funds" }));
  await card.scrollIntoViewIfNeeded();
  await docShot(page, "superannuation-funds", card);
});

test("superannuation-caps", async () => {
  await open();
  const card = cardOf(
    page.getByRole("heading", { name: "Caps and categories" }),
  );
  await card.scrollIntoViewIfNeeded();
  await docShot(page, "superannuation-caps", card);
});
