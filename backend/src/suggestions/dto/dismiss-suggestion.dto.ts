import { ApiProperty } from "@nestjs/swagger";
import { IsIn, IsString, MaxLength, MinLength } from "class-validator";
import { SUGGESTION_KINDS, SuggestionKind } from "../suggestions.types";

export class DismissSuggestionDto {
  @ApiProperty({ enum: SUGGESTION_KINDS })
  @IsIn(SUGGESTION_KINDS)
  kind: SuggestionKind;

  @ApiProperty({ description: "The key of the suggestion to dismiss" })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  key: string;
}
