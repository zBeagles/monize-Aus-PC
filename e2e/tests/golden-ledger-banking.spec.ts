import { test, expect, type Page } from '../fixtures';
import { chooseIconSelectOption } from '../helpers/select';
import { loadBankingLedger, readGolden, type LoadedBanking } from '../helpers/golden-ledger';

// The golden ledger's banking slice on screen: the Accounts page and two
// reports show the figures of the hand-derived answer sheet
// (backend/test/fixtures/golden-ledger/expected.json), and entering a value in
// the transaction form moves them as the sheet says. The same sheet drives the
// backend check, so a figure is never typed twice.

interface Window {
  [category: string]: number;
}
interface Expected {
  accountBalances: Record<string, number>;
  netWorth: number;
  spendingByCategory: {
    allDates: Window;
    'FY2025-26': Window;
    'FY2026-27': Window;
  };
  incomeVsExpenses: Record<string, { income: number; expenses: number; net: number }>;
  scenarios: {
    name: string;
    expect: {
      accountBalances: Record<string, number>;
      netWorth: number;
      spendingByCategory: Record<string, Window>;
    };
  }[];
}

const expected = readGolden<Expected>('expected.json');

/** The Accounts page prints cents: $7,250.00 and -$80.00. */
const withCents = (n: number): string =>
  `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
/** The reports print whole dollars: $350 and $4,000. */
const whole = (n: number): string =>
  `${n < 0 ? '-' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
const escaped = (text: string): string => text.replace(/[$.]/g, (c) => `\\${c}`);

/** Spending by category over all time, from the sheet's windows. */
function allTimeSpending(scenario?: Expected['scenarios'][number]): Window {
  const totals: Window = { ...expected.spendingByCategory.allDates };
  const changes = scenario?.expect.spendingByCategory ?? {};
  for (const [window, values] of Object.entries(changes)) {
    for (const [category, amount] of Object.entries(values)) {
      totals[category] =
        window === 'allDates'
          ? amount
          : (totals[category] ?? 0) +
            amount -
            (expected.spendingByCategory[window as 'FY2025-26' | 'FY2026-27'][category] ?? 0);
    }
  }
  return Object.fromEntries(Object.entries(totals).filter(([, v]) => v !== 0));
}

const sum = (values: number[]): number =>
  Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;

async function expectAccountsPage(
  page: Page,
  loaded: LoadedBanking,
  balances: Record<string, number>,
  netWorth: number,
) {
  await page.goto('/accounts');
  for (const account of loaded.ledger.accounts) {
    await expect(page.getByRole('row').filter({ hasText: account.name })).toContainText(
      withCents(balances[account.key]),
    );
  }
  await expect(page.getByRole('main')).toContainText(
    new RegExp(`Net Worth\\s*${escaped(withCents(netWorth))}`),
  );
}

async function expectSpendingReport(page: Page, loaded: LoadedBanking, spending: Window) {
  await page.goto('/reports/spending-by-category');
  await page.getByRole('button', { name: 'All Time', exact: true }).click();
  const names = Object.fromEntries(loaded.ledger.categories.map((c) => [c.key, c.name]));
  await expect(page.getByRole('main')).toContainText(
    new RegExp(`Total Expenses\\s*${escaped(whole(sum(Object.values(spending))))}`),
  );
  for (const [key, amount] of Object.entries(spending)) {
    await expect(
      page.getByRole('button', { name: new RegExp(`^${names[key]}\\b`) }),
    ).toContainText(whole(amount));
  }
}

test.describe('Golden ledger: banking on screen', () => {
  test('the Accounts page shows the sheet balances and net worth', async ({
    authedPage: page,
    api,
  }) => {
    const loaded = await loadBankingLedger(api);
    await expectAccountsPage(page, loaded, expected.accountBalances, expected.netWorth);
    await page.reload();
    await expectAccountsPage(page, loaded, expected.accountBalances, expected.netWorth);
  });

  test('Spending by Category over all time shows the sheet figures, with the void row left out', async ({
    authedPage: page,
    api,
  }) => {
    const loaded = await loadBankingLedger(api);
    await expectSpendingReport(page, loaded, allTimeSpending());
  });

  test('Income vs Expenses over all time shows the sheet totals', async ({
    authedPage: page,
    api,
  }) => {
    await loadBankingLedger(api);
    const years = Object.values(expected.incomeVsExpenses);
    const income = sum(years.map((y) => y.income));
    const expenses = sum(years.map((y) => y.expenses));
    await page.goto('/reports/income-vs-expenses');
    await page.getByRole('button', { name: 'All Time', exact: true }).click();
    const main = page.getByRole('main');
    await expect(main).toContainText(new RegExp(`Total Income\\s*${escaped(whole(income))}`));
    await expect(main).toContainText(new RegExp(`Total Expenses\\s*${escaped(whole(expenses))}`));
    await expect(main).toContainText(
      new RegExp(`Total Savings\\s*${escaped(whole(sum([income, -expenses])))}`),
    );
    const rate = Math.round(((income - expenses) / income) * 1000) / 10;
    await expect(main).toContainText(`${rate}%`);
  });

  test('entering a 250.00 Groceries purchase in the form moves the figures as the sheet says', async ({
    authedPage: page,
    api,
  }) => {
    const scenario = expected.scenarios[0];
    // The entry is the one the scenario's name states.
    expect(scenario.name).toContain('250.00 Groceries purchase on Everyday dated 2026-07-10');
    const loaded = await loadBankingLedger(api);
    await api.patch('/users/preferences', { dateFormat: 'YYYY-MM-DD' });

    await page.goto('/transactions');
    await page.getByRole('button', { name: /new transaction/i }).first().click();
    const dialog = page.getByRole('dialog');
    await chooseIconSelectOption(dialog.getByLabel(/^account$/i), {
      value: loaded.accounts.everyday.id,
    });
    await dialog.locator('#input-date').fill('2026-07-10');
    const category = dialog
      .locator('label', { hasText: 'Category' })
      .locator('xpath=following::input[1]');
    await category.click();
    await category.pressSequentially('Groceries');
    // The suggestions are a portal outside the dialog.
    await page.getByText('Groceries', { exact: true }).last().click();
    await dialog.getByLabel(/amount/i).first().fill('-250');
    await dialog.getByRole('button', { name: /create transaction/i }).click();
    await expect(dialog).toBeHidden();

    const balances = { ...expected.accountBalances, ...scenario.expect.accountBalances };
    await expectAccountsPage(page, loaded, balances, scenario.expect.netWorth);
    await expectSpendingReport(page, loaded, allTimeSpending(scenario));
  });

  test('marking the 80.00 card dining row void in the form puts the card at zero', async ({
    authedPage: page,
    api,
  }) => {
    const scenario = expected.scenarios[1];
    expect(scenario.name).toContain('80.00 dining on the card');
    const loaded = await loadBankingLedger(api);

    await page.goto('/transactions');
    const dialog = page.getByRole('dialog');
    const row = page.locator('tr', { hasText: 'Dining' }).filter({ hasText: '80.00' });
    await expect(async () => {
      await row.getByRole('button', { name: 'Edit', exact: true }).click();
      await expect(dialog).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 30000 });
    await dialog.locator('#select-status').selectOption('VOID');
    await dialog.getByRole('button', { name: /update transaction/i }).click();
    await expect(dialog).toBeHidden();

    const balances = { ...expected.accountBalances, ...scenario.expect.accountBalances };
    await expectAccountsPage(page, loaded, balances, scenario.expect.netWorth);
    await expectSpendingReport(page, loaded, allTimeSpending(scenario));
  });
});
