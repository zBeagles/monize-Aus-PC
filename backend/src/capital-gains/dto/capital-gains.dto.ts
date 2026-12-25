import {
  IsIn,
  IsInt,
  IsNumber,
  Matches,
  Max,
  Min,
  ValidateIf,
} from "class-validator";
import { IsMoneyAmount } from "../../common/validators/is-money-amount.validator";
import { CGT_SALE_METHODS, type CgtSaleMethod } from "../cgt-parcels";
import { CPI_QUARTER_PATTERN } from "../cgt-indexation";
import { FIRST_CGT_YEAR, LAST_CGT_YEAR } from "../cgt-year";

export class SetOpeningLossDto {
  @IsInt()
  @Min(FIRST_CGT_YEAR)
  @Max(LAST_CGT_YEAR)
  financialYear: number;

  /** Null clears it, and the losses are worked out from the ledger again. */
  @ValidateIf((_, value) => value !== null)
  @IsMoneyAmount(2)
  @Min(0)
  @Max(999_999_999)
  amount: number | null;
}

export class SetCpiDto {
  /** A calendar quarter, `YYYY-Qn`. */
  @Matches(CPI_QUARTER_PATTERN)
  quarter: string;

  /** The ABS All Groups CPI index number; null clears it. */
  @ValidateIf((_, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(100_000)
  value: number | null;
}

export class SetSaleMethodDto {
  @IsIn(CGT_SALE_METHODS)
  method: CgtSaleMethod;
}
