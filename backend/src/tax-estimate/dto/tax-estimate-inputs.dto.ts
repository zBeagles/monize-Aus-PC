import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsUUID,
  Max,
  Min,
  ValidateIf,
} from "class-validator";
import { IsMoneyAmount } from "../../common/validators/is-money-amount.validator";
import { TaxEstimateInputs } from "../tax-estimate.types";

export const MAX_WITHHELD_CATEGORIES = 50;
const MAX_AMOUNT = 999_999_999;

/** A non-negative amount of dollars. */
function Amount(): PropertyDecorator {
  return (target: object, key: string | symbol) => {
    IsMoneyAmount()(target, key);
    Min(0)(target, key);
    Max(MAX_AMOUNT)(target, key);
  };
}

/** The same, or `null` (never left out). */
function NullableAmount(): PropertyDecorator {
  return (target: object, key: string | symbol) => {
    ValidateIf((_, value) => value !== null)(target, key as string);
    Amount()(target, key);
  };
}

export class TaxEstimateInputsDto implements TaxEstimateInputs {
  @IsArray()
  @ArrayMaxSize(MAX_WITHHELD_CATEGORIES)
  @IsUUID("all", { each: true })
  withheldCategoryIds: string[];

  @Amount() extraTaxWithheld: number;
  @Amount() paygInstalments: number;
  @Amount() extraIncome: number;
  @Amount() netCapitalGain: number;
  @Amount() extraDeductions: number;
  @Amount() reportableSuper: number;
  @Amount() reportableFringeBenefits: number;
  @Amount() netInvestmentLoss: number;

  @IsBoolean() privateHospitalCover: boolean;
  @IsBoolean() hasSpouse: boolean;
  @Amount() spouseIncome: number;

  @IsInt()
  @Min(0)
  @Max(20)
  dependentChildren: number;

  @IsBoolean() studyLoan: boolean;
  @NullableAmount() studyLoanBalance: number | null;
  @IsBoolean() earnsWages: boolean;
  @NullableAmount() workRelatedDeductions: number | null;
  @NullableAmount() concessionalContributions: number | null;
  @IsBoolean() projectToFullYear: boolean;
}
