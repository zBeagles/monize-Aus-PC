import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  NotEquals,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { IsCalendarDate } from "../../common/validators/is-calendar-date.validator";
import { IsCurrencyCode } from "../../common/validators/is-currency-code.validator";
import { IsMoneyAmount } from "../../common/validators/is-money-amount.validator";
import { FIAT_MONEY_DECIMALS } from "../../common/round.util";
import { SanitizeHtml } from "../../common/decorators/sanitize-html.decorator";
import { SUPER_ROLES } from "../superannuation-summary";
import {
  CARRY_INPUT_KINDS,
  CarryInputKind,
} from "../super-carry-forward.service";
import {
  SUPER_TRACKING_METHODS,
  SuperTrackingMethod,
} from "../entities/superannuation-fund.entity";

/** What the fund form offers: each settings role, earnings, and the rest. */
export const SUPER_TRANSACTION_TYPES = [
  ...SUPER_ROLES,
  "earnings",
  "other",
] as const;
export type SuperTransactionType = (typeof SUPER_TRANSACTION_TYPES)[number];

/** An empty box sent as `""` means "none", as `null` does. */
const emptyAsNull = ({ value }: { value: unknown }) =>
  value === "" ? null : value;

/** The largest statement balance accepted. */
export const SUPER_BALANCE_MAX = 1_000_000_000_000;

/** The largest cap stored; far above any cap the law has set. */
export const SUPER_CAP_MAX = 100_000_000;

/**
 * `PUT /superannuation/settings` (docs/specs/superannuation.md section 3).
 * Every field is required: the request is the whole settings row. A role
 * category is `null` when the owner counts nothing for it.
 */
export class UpdateSuperannuationSettingsDto {
  @ApiProperty({ description: "Yearly concessional contributions cap" })
  @IsMoneyAmount(FIAT_MONEY_DECIMALS)
  @Min(0)
  @Max(SUPER_CAP_MAX)
  concessionalCap: number;

  @ApiProperty({ description: "Yearly non-concessional contributions cap" })
  @IsMoneyAmount(FIAT_MONEY_DECIMALS)
  @Min(0)
  @Max(SUPER_CAP_MAX)
  nonConcessionalCap: number;

  @ApiProperty({ description: "The currency the caps are in" })
  @IsCurrencyCode()
  currencyCode: string;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyAsNull)
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsUUID()
  employerCategoryId: string | null = null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyAsNull)
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsUUID()
  salarySacrificeCategoryId: string | null = null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyAsNull)
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsUUID()
  personalConcessionalCategoryId: string | null = null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyAsNull)
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsUUID()
  nonConcessionalCategoryId: string | null = null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyAsNull)
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsUUID()
  feesCategoryId: string | null = null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyAsNull)
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsUUID()
  insuranceCategoryId: string | null = null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyAsNull)
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsUUID()
  taxCategoryId: string | null = null;
}

/** `PUT /superannuation/funds/:accountId`: mark an account as a super fund. */
export class UpsertSuperannuationFundDto {
  @ApiPropertyOptional({
    nullable: true,
    description: "When the member meets a condition of release (YYYY-MM-DD)",
  })
  @Transform(emptyAsNull)
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsCalendarDate()
  preservationDate: string | null = null;

  @ApiPropertyOptional({
    nullable: true,
    description: "The fund this investment belongs to; omit to keep",
  })
  @Transform(({ value }) =>
    typeof value === "string" ? value.trim() || null : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @SanitizeHtml()
  fundName?: string | null;

  @ApiPropertyOptional({
    enum: SUPER_TRACKING_METHODS,
    description: "Units or a stated balance; omit to keep",
  })
  @IsOptional()
  @IsIn(SUPER_TRACKING_METHODS)
  trackingMethod?: SuperTrackingMethod;
}

/** `POST /superannuation/funds/:accountId/balance` (superannuation.md 5c). */
export class RecordSuperBalanceDto {
  @ApiProperty({ description: "Statement date (YYYY-MM-DD)" })
  @IsCalendarDate()
  date: string;

  @ApiProperty({ description: "The balance the fund states on that date" })
  @IsMoneyAmount(FIAT_MONEY_DECIMALS)
  @Min(0)
  @Max(SUPER_BALANCE_MAX)
  balance: number;
}

/** `POST|PUT /superannuation/funds/:accountId/transactions` (5g). */
export class SaveSuperTransactionDto {
  @ApiProperty({ enum: SUPER_TRANSACTION_TYPES })
  @IsIn(SUPER_TRANSACTION_TYPES)
  type: SuperTransactionType;

  @ApiProperty({ description: "Transaction date (YYYY-MM-DD)" })
  @IsCalendarDate()
  date: string;

  @ApiProperty({
    description:
      "The amount as the fund lists it, without a sign: a deduction is stored as money out. A negative amount reverses the kind (a refund, or a loss for earnings)",
  })
  @IsMoneyAmount(FIAT_MONEY_DECIMALS)
  @NotEquals(0)
  @Min(-SUPER_BALANCE_MAX)
  @Max(SUPER_BALANCE_MAX)
  amount: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @SanitizeHtml()
  description?: string | null;

  @ApiPropertyOptional({
    enum: ["in", "out"],
    description: "Which way the money went; required for `other`, else ignored",
  })
  @ValidateIf((o: SaveSuperTransactionDto) => o.type === "other")
  @IsIn(["in", "out"])
  direction?: "in" | "out";

  @ApiPropertyOptional({
    nullable: true,
    description: "The category of an `other` row; ignored for the rest",
  })
  @Transform(emptyAsNull)
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description:
      "The investment option an `earnings` row belongs to; required when the fund has options",
  })
  @Transform(emptyAsNull)
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsUUID()
  optionId?: string | null;
}

/** `PUT /superannuation/carry-forward`. */
export class SetSuperCarryForwardDto {
  @ApiProperty({
    enum: CARRY_INPUT_KINDS,
    description:
      "`balance` is the total super balance on the 30 June before the year; `contributions` is that year's concessional contributions as ATO online shows them",
  })
  @IsIn([...CARRY_INPUT_KINDS])
  kind: CarryInputKind;

  @ApiProperty()
  @IsInt()
  @Min(2019)
  @Max(2200)
  financialYear: number;

  @ApiProperty({ nullable: true, description: "Null clears the figure" })
  @ValidateIf((_o, v) => v !== null)
  @IsMoneyAmount()
  @Min(0)
  @Max(SUPER_BALANCE_MAX)
  amount: number | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsUUID()
  householdMemberId?: string | null;
}

/** `GET /superannuation/summary`. */
export class SuperannuationSummaryQueryDto {
  @ApiPropertyOptional({
    description:
      "The calendar year the superannuation year ends in (2027 is 1 July 2026 to 30 June 2027); the current one when omitted",
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2200)
  financialYear?: number;
}

/** `POST /superannuation/funds/:accountId/options` (super-fund-options.md). */
export class AddSuperOptionDto {
  @ApiProperty({ description: "A Super Fund security" })
  @IsUUID()
  securityId: string;
}

export class SuperOptionShareDto {
  @ApiProperty()
  @IsUUID()
  optionId: string;

  @ApiProperty({ description: "Percent of new money, up to two decimals" })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100)
  percent: number;
}

/** `PUT /superannuation/funds/:accountId/splits`. */
export class SetSuperSplitDto {
  @ApiProperty({ description: "Date it applies from (YYYY-MM-DD)" })
  @IsCalendarDate()
  effectiveDate: string;

  @ApiProperty({ type: [SuperOptionShareDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SuperOptionShareDto)
  shares: SuperOptionShareDto[];
}

/** `POST /superannuation/funds/:accountId/switches`. */
export class CreateSuperSwitchDto {
  @ApiProperty({ description: "Switch date (YYYY-MM-DD)" })
  @IsCalendarDate()
  date: string;

  @ApiProperty()
  @IsUUID()
  fromOptionId: string;

  @ApiProperty()
  @IsUUID()
  toOptionId: string;

  @ApiProperty()
  @IsMoneyAmount(FIAT_MONEY_DECIMALS)
  @Min(0.01)
  @Max(SUPER_BALANCE_MAX)
  amount: number;
}
