import { IsIn, IsInt, Max, Min, ValidateIf } from "class-validator";
import { IsMoneyAmount } from "../../common/validators/is-money-amount.validator";
import { CGT_SALE_METHODS, type CgtSaleMethod } from "../cgt-parcels";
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

export class SetSaleMethodDto {
  @IsIn(CGT_SALE_METHODS)
  method: CgtSaleMethod;
}
