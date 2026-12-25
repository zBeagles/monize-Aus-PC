import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { apiFor, scrollUnderHeader, waitForReady } from "../readme/session";
import { cardOf, docShot, openDocsSession } from "./capture";

// website/docs/fire-planner.md, with one made-up scenario.

test.describe.configure({ timeout: 360_000 });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  context = await openDocsSession(browser);
  page = await context.newPage();
  await page.goto("/dashboard");
  const api = apiFor(page);
  const scenarios = await api.get<unknown[]>("/fire/scenarios");
  if (scenarios.length === 0) {
    const defaults = await api.get<{ people: Record<string, unknown>[] }>(
      "/fire/defaults",
    );
    await api.post("/fire/scenarios", {
      name: "Stop at 55",
      inputs: {
        ...defaults,
        annualExpenses: 62000,
        people: [
          {
            ...defaults.people[0],
            name: "Alex",
            birthDate: "1984-05-14",
            salary: 125000,
            nonSuperBalance: 260000,
            superBalance: 210000,
            salarySacrificeRate: 0.05,
          },
        ],
      },
    });
  }
});

test.afterAll(async () => {
  await context.close();
});

async function open() {
  await page.goto("/fire");
  await expect(
    page.getByRole("heading", { name: "Projected balances" }),
  ).toBeVisible({ timeout: 60_000 });
  await waitForReady(page);
}

const card = (name: string | RegExp) =>
  cardOf(page.getByRole("heading", { name }));

test("fire-planner-page", async () => {
  await open();
  await docShot(page, "fire-planner-page");
});

test("fire-planner-projection", async () => {
  await open();
  const chart = card("Projected balances");
  await scrollUnderHeader(page, chart);
  await docShot(page, "fire-planner-projection", chart);
});

test("fire-planner-assumptions", async () => {
  await open();
  const people = card("People");
  await people.scrollIntoViewIfNeeded();
  await docShot(page, "fire-planner-assumptions", people);
});

test("fire-planner-analysis", async () => {
  await open();
  await page.getByRole("tab", { name: "Advanced analysis" }).click();
  await page.getByRole("button", { name: "Run analysis" }).click();
  const stress = card(/^What would it take to stop in/);
  await expect(stress).toBeVisible({ timeout: 60_000 });
  await waitForReady(page);
  await scrollUnderHeader(page, stress);
  await docShot(page, "fire-planner-analysis", stress);
});
