import { IsArray, ArrayMaxSize, IsUUID } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class DeleteUnusedPayeesDto {
  @ApiProperty({ description: "IDs of payees to delete", type: [String] })
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID("4", { each: true })
  payeeIds: string[];
}
