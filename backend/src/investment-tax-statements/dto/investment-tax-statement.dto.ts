import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from "class-validator";
import { IsMoneyAmount } from "../../common/validators/is-money-amount.validator";

/** The largest figure accepted; far above any one holding's year. */
export const STATEMENT_AMOUNT_MAX = 1_000_000_000_000;

/**
 * The figures of a statement (docs/specs/investment-tax-statements.md section
 * 2), in the account's currency, never negative. An omitted figure is zero on
 * a create and left as it is on an update.
 */
export class InvestmentTaxStatementAmountsDto {
  @ApiPropertyOptional({
    description:
      "A company's dividend statement (item 11) rather than a trust's (item 13). Omitted on a create: true for a stock",
  })
  @IsOptional()
  @IsBoolean()
  companyDividend?: boolean;

  @ApiPropertyOptional({
    description:
      "13U Share of net income from trusts, less capital gains, foreign income and franked distributions",
    default: 0,
  })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  nonPrimaryProductionIncome?: number;

  @ApiPropertyOptional({ description: "13C Franked distributions", default: 0 })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  frankedDistributions?: number;

  @ApiPropertyOptional({
    description: "13Q Share of franking credits",
    default: 0,
  })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  frankingCredits?: number;

  @ApiPropertyOptional({
    description: "13R Share of credit for TFN amounts withheld",
    default: 0,
  })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  tfnAmountsWithheld?: number;

  @ApiPropertyOptional({ description: "18A Net capital gain", default: 0 })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  netCapitalGain?: number;

  @ApiPropertyOptional({
    description: "18H Total current year capital gains",
    default: 0,
  })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  totalCapitalGains?: number;

  @ApiPropertyOptional({
    description: "20E Assessable foreign source income",
    default: 0,
  })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  assessableForeignIncome?: number;

  @ApiPropertyOptional({
    description: "20M Other net foreign source income",
    default: 0,
  })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  otherNetForeignIncome?: number;

  @ApiPropertyOptional({
    description: "20O Foreign income tax offset",
    default: 0,
  })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  foreignIncomeTaxOffset?: number;

  @ApiPropertyOptional({
    description: "AMIT cost base net amount, shortfall (increase)",
    default: 0,
  })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  amitCostBaseIncrease?: number;

  @ApiPropertyOptional({
    description: "AMIT cost base net amount, excess (decrease)",
    default: 0,
  })
  @IsOptional()
  @IsMoneyAmount(4)
  @Min(0)
  @Max(STATEMENT_AMOUNT_MAX)
  amitCostBaseDecrease?: number;
}

/** `POST /investment-tax-statements`. */
export class CreateInvestmentTaxStatementDto extends InvestmentTaxStatementAmountsDto {
  @ApiProperty({
    description:
      "The investment account (HIN) that holds the security: the brokerage half of a pair",
  })
  @IsUUID()
  accountId: string;

  @ApiProperty({ description: "The security the statement is for" })
  @IsUUID()
  securityId: string;

  @ApiProperty({
    description: "The financial year, named by the calendar year it ends in",
    example: 2026,
  })
  @IsInt()
  @Min(1900)
  @Max(9999)
  financialYear: number;
}

/** `PATCH /investment-tax-statements/:id`: the figures only. */
export class UpdateInvestmentTaxStatementDto extends InvestmentTaxStatementAmountsDto {}
