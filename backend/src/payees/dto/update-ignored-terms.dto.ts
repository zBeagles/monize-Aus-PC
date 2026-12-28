import { ApiProperty } from "@nestjs/swagger";
import { ArrayMaxSize, IsArray, IsString, MaxLength } from "class-validator";
import { SanitizeHtml } from "../../common/decorators/sanitize-html.decorator";
import {
  IGNORED_TERM_MAX_LENGTH,
  IGNORED_TERMS_MAX_COUNT,
} from "../payee-ignored-terms.util";

export class UpdateIgnoredTermsDto {
  @ApiProperty({
    example: ["EFTPOS", "VISA PURCHASE"],
    description:
      "Words or phrases removed from imported payee text; the list replaces the stored one",
  })
  @IsArray()
  @ArrayMaxSize(IGNORED_TERMS_MAX_COUNT)
  @IsString({ each: true })
  @MaxLength(IGNORED_TERM_MAX_LENGTH, { each: true })
  @SanitizeHtml()
  terms: string[];
}
