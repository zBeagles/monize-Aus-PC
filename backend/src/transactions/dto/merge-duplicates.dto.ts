import { ApiProperty } from "@nestjs/swagger";
import { ArrayMaxSize, ArrayNotEmpty, IsUUID } from "class-validator";

/** `POST /transactions/:id/merge-duplicates`: the ticked lines. */
export class MergeDuplicatesDto {
  @ApiProperty({ type: [String] })
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @IsUUID(undefined, { each: true })
  duplicateIds: string[];
}
