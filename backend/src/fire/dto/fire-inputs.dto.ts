import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsObject,
  IsOptional,
  IsUUID,
  IsInt,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { IsMoneyAmount } from "../../common/validators/is-money-amount.validator";
import { IsCalendarDate } from "../../common/validators/is-calendar-date.validator";
import { SanitizeHtml } from "../../common/decorators/sanitize-html.decorator";
import {
  FIRE_ADJUSTMENT_KINDS,
  FireAdjustment,
  FireAdjustmentKind,
  FireAgePensionInputs,
  FireAgePensionLimits,
  FireCapitalGainsInputs,
  FireDivision293Inputs,
  FireMedicareSurchargeInputs,
  FireInputs,
  FireMinimumWithdrawal,
  FireMortgageInputs,
  FireOneOffAmount,
  FirePersonInputs,
  FireReturnMix,
  FireTaxBracket,
} from "../fire-types";

/**
 * Validation for the FIRE projection's inputs (docs/specs/fire-projection.md).
 * Every figure is bounded; rates are fractions with at most six decimals. A
 * nullable field must be sent, as null, never left out: the projection reads
 * a missing `toYear` differently from "open-ended".
 */

export const MAX_FIRE_PEOPLE = 2;
export const MAX_FIRE_ADJUSTMENTS = 100;
export const MAX_FIRE_ONE_OFFS = 20;
export const MAX_FIRE_PART_TIME_YEARS = 40;
export const MAX_FIRE_TAX_BRACKETS = 12;
export const MAX_FIRE_MINIMUM_WITHDRAWALS = 12;
export const MAX_FIRE_LINKED_ACCOUNTS = 50;
const MAX_AMOUNT = 999_999_999_999;
const MIN_YEAR = 1900;
const MAX_YEAR = 2200;

/** A fraction between `min` and `max`, at most six decimal places. */
function Rate(min: number, max: number): PropertyDecorator {
  return (target: object, key: string | symbol) => {
    IsNumber({ maxDecimalPlaces: 6 })(target, key);
    Min(min)(target, key);
    Max(max)(target, key);
  };
}

/** A money figure within the bounds, four decimal places. */
function Amount(min: number): PropertyDecorator {
  return (target: object, key: string | symbol) => {
    IsMoneyAmount(4)(target, key);
    Min(min)(target, key);
    Max(MAX_AMOUNT)(target, key);
  };
}

export class FirePersonDto implements FirePersonInputs {
  @IsString()
  @MaxLength(60)
  @SanitizeHtml()
  name: string;

  @IsCalendarDate()
  birthDate: string;

  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  @Min(40)
  @Max(80)
  preservationAgeOverride: number | null;

  @Amount(0)
  nonSuperBalance: number;

  @Amount(0)
  superBalance: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FIRE_LINKED_ACCOUNTS)
  @IsUUID("all", { each: true })
  nonSuperAccountIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FIRE_LINKED_ACCOUNTS)
  @IsUUID("all", { each: true })
  superAccountIds?: string[];

  @Amount(0)
  salary: number;

  @Amount(-MAX_AMOUNT)
  otherIncome: number;

  @Rate(0, 1)
  employerSuperRate: number;

  @Rate(0, 1)
  salarySacrificeRate: number;

  @Rate(0, 1)
  nonConcessionalRate: number;

  @IsOptional()
  @Amount(0)
  partTimeSalary?: number;
}

export class FireOneOffAmountDto implements FireOneOffAmount {
  @IsString()
  @MaxLength(100)
  @SanitizeHtml()
  label: string;

  @IsInt()
  @Min(MIN_YEAR)
  @Max(MAX_YEAR)
  year: number;

  @Amount(0)
  amount: number;
}

export class FireMortgageDto implements FireMortgageInputs {
  @Amount(0)
  balance: number;

  @Rate(0, 1)
  interestRate: number;

  @IsInt()
  @Min(0)
  @Max(50)
  yearsRemaining: number;

  @Amount(0)
  extraAnnualRepayment: number;
}

export class FireAdjustmentDto implements FireAdjustment {
  @IsString()
  @MaxLength(100)
  @SanitizeHtml()
  label: string;

  @IsIn(FIRE_ADJUSTMENT_KINDS)
  kind: FireAdjustmentKind;

  @IsInt()
  @Min(0)
  @Max(MAX_FIRE_PEOPLE - 1)
  person: number;

  @IsInt()
  @Min(MIN_YEAR)
  @Max(MAX_YEAR)
  fromYear: number;

  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  @Min(MIN_YEAR)
  @Max(MAX_YEAR)
  toYear: number | null;

  @Amount(-MAX_AMOUNT)
  amount: number;
}

export class FireTaxBracketDto implements FireTaxBracket {
  @Amount(0)
  threshold: number;

  @Rate(0, 1)
  rate: number;
}

export class FireMedicareSurchargeDto implements FireMedicareSurchargeInputs {
  @IsBoolean()
  applies: boolean;

  @IsArray()
  @ArrayMaxSize(MAX_FIRE_TAX_BRACKETS)
  @ValidateNested({ each: true })
  @Type(() => FireTaxBracketDto)
  tiers: FireTaxBracketDto[];
}

export class FireDivision293Dto implements FireDivision293Inputs {
  @Amount(0)
  threshold: number;

  @Rate(0, 1)
  rate: number;
}

export class FireReturnMixDto implements FireReturnMix {
  @Rate(0, 1)
  frankedDividends: number;

  @Rate(0, 1)
  unfrankedIncome: number;

  @Rate(0, 1)
  discountedGains: number;

  @Rate(0, 1)
  undiscountedGains: number;

  @Rate(0, 1)
  unrealisedGains: number;
}

export class FireMinimumWithdrawalDto implements FireMinimumWithdrawal {
  @IsInt()
  @Min(0)
  @Max(120)
  fromAge: number;

  @Rate(0, 1)
  rate: number;
}

export class FireCapitalGainsDto implements FireCapitalGainsInputs {
  @IsBoolean()
  indexationFrom2027: boolean;

  @Rate(0, 1)
  minimumTaxRate: number;
}

export class FireAgePensionLimitsDto implements FireAgePensionLimits {
  @Amount(0)
  maximumRate: number;

  @Amount(0)
  assetsFreeHomeowner: number;

  @Amount(0)
  assetsFreeNonHomeowner: number;

  @Amount(0)
  incomeFree: number;

  @Amount(0)
  deemingThreshold: number;
}

export class FireAgePensionDto implements FireAgePensionInputs {
  @IsBoolean()
  applies: boolean;

  @IsBoolean()
  homeowner: boolean;

  @Amount(0)
  otherAssets: number;

  @IsOptional()
  @IsUUID("all")
  homeAccountId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FIRE_LINKED_ACCOUNTS)
  @IsUUID("all", { each: true })
  exemptAccountIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FIRE_LINKED_ACCOUNTS)
  @IsUUID("all", { each: true })
  otherAssetAccountIds?: string[];

  @IsInt()
  @Min(50)
  @Max(100)
  qualifyingAge: number;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => FireAgePensionLimitsDto)
  single: FireAgePensionLimitsDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => FireAgePensionLimitsDto)
  couple: FireAgePensionLimitsDto;

  @Rate(0, 1)
  assetsTaper: number;

  @Rate(0, 1)
  incomeTaper: number;

  @Rate(0, 1)
  deemingLowerRate: number;

  @Rate(0, 1)
  deemingUpperRate: number;

  @Amount(0)
  workBonus: number;
}

export class FireInputsDto implements FireInputs {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_FIRE_PEOPLE)
  @ValidateNested({ each: true })
  @Type(() => FirePersonDto)
  people: FirePersonDto[];

  @Amount(0)
  annualExpenses: number;

  @Rate(-0.5, 1)
  inflationRate: number;

  @Rate(-0.5, 1)
  growthRateAccumulation: number;

  @Rate(-0.5, 1)
  growthRateBridge: number;

  @Rate(-0.5, 1)
  growthRateRetirement: number;

  @IsInt()
  @Min(50)
  @Max(110)
  superMustLastToAge: number;

  @ValidateIf((_o, v) => v !== null)
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => FireMortgageDto)
  mortgage: FireMortgageDto | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FIRE_LINKED_ACCOUNTS)
  @IsUUID("all", { each: true })
  homeLoanAccountIds?: string[];

  @IsArray()
  @ArrayMaxSize(MAX_FIRE_ADJUSTMENTS)
  @ValidateNested({ each: true })
  @Type(() => FireAdjustmentDto)
  adjustments: FireAdjustmentDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_FIRE_PART_TIME_YEARS)
  partTimeYears?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FIRE_ONE_OFFS)
  @ValidateNested({ each: true })
  @Type(() => FireOneOffAmountDto)
  oneOffAmounts?: FireOneOffAmountDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_FIRE_TAX_BRACKETS)
  @ValidateNested({ each: true })
  @Type(() => FireTaxBracketDto)
  taxBrackets: FireTaxBracketDto[];

  @Rate(0, 1)
  medicareLevyRate: number;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => FireMedicareSurchargeDto)
  medicareLevySurcharge?: FireMedicareSurchargeDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => FireDivision293Dto)
  division293?: FireDivision293Dto;

  @Amount(0)
  concessionalCap: number;

  @Rate(0, 1)
  contributionsTaxRate: number;

  @Rate(0, 1)
  superEarningsTaxRate: number;

  @IsOptional()
  @Rate(0, 1)
  superAccumulationTaxRate?: number;

  @IsOptional()
  @Amount(0)
  transferBalanceCap?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FIRE_MINIMUM_WITHDRAWALS)
  @ValidateNested({ each: true })
  @Type(() => FireMinimumWithdrawalDto)
  superMinimumWithdrawals?: FireMinimumWithdrawalDto[];

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => FireCapitalGainsDto)
  capitalGains?: FireCapitalGainsDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => FireAgePensionDto)
  agePension?: FireAgePensionDto;

  @Rate(0, 1)
  frankingCreditRate: number;

  @Rate(0, 1)
  withdrawalGainShare: number;

  @IsObject()
  @ValidateNested()
  @Type(() => FireReturnMixDto)
  returnMix: FireReturnMixDto;

  @Rate(0, 1)
  firstPersonInvestmentShare: number;
}
