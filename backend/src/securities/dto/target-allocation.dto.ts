import { ApiProperty } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { SanitizeHtml } from "../../common/decorators/sanitize-html.decorator";

export class AllocationTargetDto {
  @ApiProperty({ description: 'Asset-class key, "other" or a custom name' })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @SanitizeHtml()
  assetClass: string;

  @ApiProperty({ description: "Share of the portfolio, 0 to 100" })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  targetPercent: number;
}

export class SetTargetAllocationDto {
  @ApiProperty({
    type: [AllocationTargetDto],
    description: "The whole mix, adding to 100; empty clears it",
  })
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => AllocationTargetDto)
  targets: AllocationTargetDto[];
}

export class SetBalanceMixDto {
  @ApiProperty({
    type: [AllocationTargetDto],
    description:
      "What the balance is invested in, at most 100 in total; empty means cash",
  })
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => AllocationTargetDto)
  slices: AllocationTargetDto[];
}
