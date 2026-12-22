import { Type } from "class-transformer";
import {
  IsDefined,
  IsInt,
  IsNumber,
  IsObject,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { FireAnalysisOptions } from "../fire-types";
import { FireInputsDto } from "./fire-inputs.dto";

/** A what-if analysis: the assumptions, the year work stops, the test's settings. */
export class FireAnalysisDto implements FireAnalysisOptions {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => FireInputsDto)
  inputs: FireInputsDto;

  /** null: the scenario's own FIRE year. */
  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  @Min(1900)
  @Max(2200)
  retireYear: number | null;

  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(0.95)
  crashFall: number;

  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(1)
  shareOfShares: number;

  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(0.6)
  volatility: number;
}
