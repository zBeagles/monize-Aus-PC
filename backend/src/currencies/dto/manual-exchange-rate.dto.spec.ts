import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ManualExchangeRateDto } from "./manual-exchange-rate.dto";

const build = (payload: unknown) =>
  plainToInstance(ManualExchangeRateDto, payload);

describe("ManualExchangeRateDto", () => {
  it("accepts two codes and a positive rate, uppercasing the codes", async () => {
    const dto = build({ fromCode: "usd", toCode: "aud", rate: 1.52 });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.fromCode).toBe("USD");
    expect(dto.toCode).toBe("AUD");
  });

  it.each([0, -1.5, Number.NaN, 2_000_000_000])(
    "rejects a rate of %p",
    async (rate) => {
      const errors = await validate(
        build({ fromCode: "USD", toCode: "AUD", rate }),
      );
      expect(errors.map((e) => e.property)).toEqual(["rate"]);
    },
  );

  it("rejects a rate sent as text", async () => {
    const errors = await validate(
      build({ fromCode: "USD", toCode: "AUD", rate: "1.5" }),
    );
    expect(errors.map((e) => e.property)).toEqual(["rate"]);
  });

  it("rejects a code that is not three letters", async () => {
    const errors = await validate(
      build({ fromCode: "US1", toCode: "AUD", rate: 1.5 }),
    );
    expect(errors.map((e) => e.property)).toEqual(["fromCode"]);
  });

  it("accepts a past rate date", async () => {
    const dto = build({
      fromCode: "USD",
      toCode: "AUD",
      rate: 1.5,
      rateDate: "2019-03-15",
    });
    expect(await validate(dto)).toHaveLength(0);
  });

  it.each(["2019-02-30", "15/03/2019", "2019-03-15T00:00:00Z", ""])(
    "rejects a rate date of %p",
    async (rateDate) => {
      const errors = await validate(
        build({ fromCode: "USD", toCode: "AUD", rate: 1.5, rateDate }),
      );
      expect(errors.map((e) => e.property)).toEqual(["rateDate"]);
    },
  );
});
