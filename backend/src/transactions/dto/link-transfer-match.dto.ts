import { ApiProperty } from "@nestjs/swagger";
import { IsUUID } from "class-validator";

/** `POST /transactions/transfer-matches/link`: the pair the user confirmed. */
export class LinkTransferMatchDto {
  @ApiProperty({ description: "The outgoing (negative) transaction" })
  @IsUUID()
  fromTransactionId: string;

  @ApiProperty({ description: "The incoming (positive) transaction" })
  @IsUUID()
  toTransactionId: string;
}
