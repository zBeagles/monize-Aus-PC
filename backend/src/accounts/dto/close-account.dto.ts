import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsOptional, ValidateIf } from "class-validator";

export class CloseAccountDto {
  @ApiPropertyOptional({
    example: "2024-06-30",
    description:
      "Day the account was closed (YYYY-MM-DD). Defaults to today. Not after today, and not before the account's last transaction.",
  })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsDateString({ strict: true })
  closedDate?: string | null;
}
