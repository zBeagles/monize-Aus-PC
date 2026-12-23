import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { FireInputsDto } from "./fire-inputs.dto";
import { defaultFireInputs } from "../fire-defaults";

async function errorsFor(value: unknown): Promise<string[]> {
  const dto = plainToInstance(FireInputsDto, value);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const flat: string[] = [];
  const walk = (list: typeof errors, prefix: string) => {
    for (const e of list) {
      const path = prefix ? `${prefix}.${e.property}` : e.property;
      if (e.constraints) flat.push(path);
      if (e.children?.length) walk(e.children, path);
    }
  };
  walk(errors, "");
  return flat;
}

describe("FireInputsDto", () => {
  it("accepts the defaults", async () => {
    await expect(errorsFor(defaultFireInputs())).resolves.toEqual([]);
  });

  it("accepts life stages and bounds them", async () => {
    const base = defaultFireInputs();
    const given = (years: number, amount: number) => ({
      ...base,
      people: [{ ...base.people[0], partTimeSalary: 30000 }],
      partTimeYears: years,
      oneOffAmounts: [{ label: "Inheritance", year: 2040, amount }],
    });
    await expect(errorsFor(given(3, 200000))).resolves.toEqual([]);
    await expect(errorsFor(given(41, -1))).resolves.toEqual([
      "partTimeYears",
      "oneOffAmounts.0.amount",
    ]);
  });

  it("takes the Age Pension's accounts as ids only", async () => {
    const base = defaultFireInputs();
    const id = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
    const given = (value: string | null) => ({
      ...base,
      agePension: {
        ...base.agePension,
        homeAccountId: value,
        exemptAccountIds: [id],
        otherAssetAccountIds: [value ?? id],
      },
    });
    await expect(errorsFor(given(null))).resolves.toEqual([]);
    await expect(errorsFor(given("house"))).resolves.toEqual([
      "agePension.homeAccountId",
      "agePension.otherAssetAccountIds",
    ]);
  });

  it("takes a safe withdrawal rate from 1% to 10%, or none", async () => {
    const given = (safeWithdrawalRate?: number) =>
      errorsFor({ ...defaultFireInputs(), safeWithdrawalRate });
    for (const rate of [undefined, 0.01, 0.035, 0.1]) {
      await expect(given(rate)).resolves.toEqual([]);
    }
    for (const rate of [0, 0.0099, 0.1001]) {
      await expect(given(rate)).resolves.toEqual(["safeWithdrawalRate"]);
    }
  });

  it("bounds the minimum withdrawals and lets an older scenario omit them", async () => {
    const base = defaultFireInputs();
    const given = (fromAge: number, rate: number) => ({
      ...base,
      superMinimumWithdrawals: [{ fromAge, rate }],
    });
    await expect(errorsFor(given(65, 0.05))).resolves.toEqual([]);
    await expect(errorsFor(given(65.5, 1.1))).resolves.toEqual([
      "superMinimumWithdrawals.0.fromAge",
      "superMinimumWithdrawals.0.rate",
    ]);
    const { superMinimumWithdrawals: _left, ...older } = base;
    await expect(errorsFor(older)).resolves.toEqual([]);
  });

  it("accepts a mortgage and an open-ended adjustment", async () => {
    const value = {
      ...defaultFireInputs(),
      mortgage: {
        balance: 300000,
        interestRate: 0.06,
        yearsRemaining: 25,
        extraAnnualRepayment: 0,
      },
      adjustments: [
        {
          label: "Pension",
          kind: "OTHER_INCOME",
          person: 0,
          fromYear: 2040,
          toYear: null,
          amount: 20000,
        },
      ],
    };
    await expect(errorsFor(value)).resolves.toEqual([]);
  });

  it("refuses a left-out nullable field, an unknown kind and out-of-range figures", async () => {
    const base = defaultFireInputs();
    const value = {
      ...base,
      inflationRate: 2,
      people: [
        { ...base.people[0], birthDate: "1985-13-01", employerSuperRate: -0.1 },
      ],
      adjustments: [
        { label: "x", kind: "BONUS", person: 0, fromYear: 2030, amount: 1 },
      ],
    } as Record<string, unknown>;
    delete value.mortgage;
    const errors = await errorsFor(value);
    expect(errors).toEqual(
      expect.arrayContaining([
        "inflationRate",
        "mortgage",
        "people.0.birthDate",
        "people.0.employerSuperRate",
        "adjustments.0.kind",
        "adjustments.0.toYear",
      ]),
    );
  });

  it("refuses more than two people and an unknown field", async () => {
    const base = defaultFireInputs();
    const errors = await errorsFor({
      ...base,
      people: [base.people[0], base.people[0], base.people[0]],
      extra: true,
    });
    expect(errors).toEqual(expect.arrayContaining(["people", "extra"]));
  });
});
