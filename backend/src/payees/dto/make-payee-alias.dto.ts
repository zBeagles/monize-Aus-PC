import { ApiProperty } from "@nestjs/swagger";
import { IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import { SanitizeHtml } from "../../common/decorators/sanitize-html.decorator";

export class MakePayeeAliasDto {
  @ApiProperty({ description: "The payee name to turn into an alias" })
  @IsString()
  @MaxLength(255)
  @SanitizeHtml()
  alias: string;

  @ApiProperty({ required: false, description: "Existing payee to alias to" })
  @IsOptional()
  @IsUUID()
  targetPayeeId?: string;

  @ApiProperty({
    required: false,
    description: "Name of the payee to alias to, created if nobody has it",
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @SanitizeHtml()
  newPayeeName?: string;
}
