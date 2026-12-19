import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Length,
  Matches,
  Max,
} from "class-validator";

const upper = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.toUpperCase() : value;

/**
 * A rate the person types in for a pair no stored observation answers, such
 * as when internet access is off. Stored for `rateDate` (today when absent,
 * never a future date), and only when the table holds nothing for the pair on
 * that date (INV-FX-004).
 */
export class ManualExchangeRateDto {
  @ApiProperty({ example: "USD", description: "Currency converted from" })
  @Transform(upper)
  @IsString()
  @Length(3, 3, { message: "Currency code must be exactly 3 characters" })
  @Matches(/^[A-Z]{3}$/, {
    message: "Currency code must be exactly 3 letters (e.g., USD, AUD)",
  })
  fromCode: string;

  @ApiProperty({ example: "AUD", description: "Currency converted to" })
  @Transform(upper)
  @IsString()
  @Length(3, 3, { message: "Currency code must be exactly 3 characters" })
  @Matches(/^[A-Z]{3}$/, {
    message: "Currency code must be exactly 3 letters (e.g., USD, AUD)",
  })
  toCode: string;

  @ApiProperty({
    example: 1.52,
    description: "How many of toCode one fromCode buys",
  })
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 10 })
  @IsPositive()
  @Max(1_000_000_000)
  rate: number;

  @ApiProperty({
    example: "2024-03-15",
    required: false,
    description: "Day the rate applies to (YYYY-MM-DD); today when absent",
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "Rate date must be YYYY-MM-DD",
  })
  rateDate?: string;
}
