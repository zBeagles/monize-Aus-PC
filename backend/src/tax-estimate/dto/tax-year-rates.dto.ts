import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNumber,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { IsMoneyAmount } from "../../common/validators/is-money-amount.validator";

export const MAX_TAX_BRACKETS = 12;

export class TaxBracketDto {
  @IsMoneyAmount()
  @Min(0)
  @Max(999_999_999)
  threshold: number;

  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(1)
  rate: number;
}

/** The owner's brackets and levy rate for one financial year. */
export class TaxYearRatesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_TAX_BRACKETS)
  @ValidateNested({ each: true })
  @Type(() => TaxBracketDto)
  brackets: TaxBracketDto[];

  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(1)
  medicareLevyRate: number;

  /** The single low-income threshold: no levy at or under it. */
  @IsMoneyAmount()
  @Min(0)
  @Max(999_999_999)
  medicareLowerThreshold: number;
}
