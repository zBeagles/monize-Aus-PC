# Microsoft Money regression files

Each `*.expected.json` here names a `.mny` file and the figures Microsoft Money
itself shows for it. `mny-regression.spec.ts` parses each file the way the
import does and fails when a figure differs, so a change that breaks how a
Money file is read shows up as a named account or security with the wrong
number.

To check every regression file:

```bash
cd backend && npm run test:unit -- mny-regression
```

## Adding a case

1. Put the `.mny` file in this directory. It must hold no real personal
   financial data: the repository is public.
2. Write `<name>.expected.json` beside it:

| Field | Required | What it holds |
|---|---|---|
| `description` | yes | What the file covers |
| `file` | yes | The `.mny` file, relative to this directory |
| `password` | no | The file's password, if it has one |
| `asOf` | no | `YYYY-MM-DD`; rows dated later are not counted. Set it past the file's last row to count every row, as Money's account list does |
| `userDefaultCurrency` | yes | The reporting currency the import runs with (`AUD` for an Australian file) |
| `baseCurrency` | no | The currency Money's file says is its base |
| `balances` | no | Account name to the balance on Money's account list |
| `holdings` | no | Security symbol to the shares held, summed across accounts |
| `transactionCount` | no | Exactly how many rows import |
| `minVoidRows` | no | At least this many rows import as void |
| `forbiddenWarnings` | no | Warning codes that must not appear, such as `holdingsMismatch` |

Read every expected figure off Money itself (the account list, the portfolio
view), never off Monize: the point is to compare the two.

## The Australian regression file to build

`sample-money99.expected.json` covers a US file. An Australian file built in
Money Plus Sunset, saved as `au-regression.mny` with
`au-regression.expected.json`, should hold, all in AUD unless stated:

- **Banking**: an everyday account with salary deposits, bills and a split
  transaction across three categories; a savings account; a credit card with
  purchases and a payment from the everyday account (a transfer).
- **Statuses**: at least one reconciled, one cleared, one unreconciled and one
  voided transaction.
- **A home loan** with a few repayments split between principal and interest,
  and an offset-style savings account.
- **Investments**: a brokerage account with ASX shares bought, a partial sale,
  a franked dividend, a reinvested dividend and a share split, so the holding
  check exercises each action.
- **Superannuation**: a super fund account with employer contributions,
  salary sacrifice and a fee.
- **Foreign currency**: one USD account with an exchange rate set in Money and
  a transfer from AUD.
- **Scheduled bills**: two or three recurring bills.
- **Dates**: transactions on both sides of 30 June, so financial-year reports
  can be checked against Money's own reports for the same period.

Record each account's balance from Money's account list and each holding's
share count from the portfolio view in the expected JSON, add
`"forbiddenWarnings": ["holdingsMismatch"]`, and commit both files.
