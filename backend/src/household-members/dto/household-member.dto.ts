import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  MaxLength,
} from "class-validator";
import { SanitizeHtml } from "../../common/decorators/sanitize-html.decorator";

/** The longest name stored (`household_members.name VARCHAR(80)`). */
export const HOUSEHOLD_MEMBER_NAME_MAX = 80;

/** The largest display position accepted; far above any household's size. */
export const HOUSEHOLD_MEMBER_SORT_MAX = 1000;

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

/** `POST /household-members`. */
export class CreateHouseholdMemberDto {
  @ApiProperty({ description: "The person's name, as the pages show it" })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(HOUSEHOLD_MEMBER_NAME_MAX)
  @SanitizeHtml()
  name: string;

  @ApiPropertyOptional({
    description: "Display position; after the existing members when omitted",
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(HOUSEHOLD_MEMBER_SORT_MAX)
  sortOrder?: number;
}

/** `PATCH /household-members/:id`: rename or reorder. */
export class UpdateHouseholdMemberDto {
  @ApiPropertyOptional({ description: "The person's name" })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(HOUSEHOLD_MEMBER_NAME_MAX)
  @SanitizeHtml()
  name?: string;

  @ApiPropertyOptional({ description: "Display position" })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(HOUSEHOLD_MEMBER_SORT_MAX)
  sortOrder?: number;
}
