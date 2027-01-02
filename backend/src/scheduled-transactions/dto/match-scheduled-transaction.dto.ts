import { ApiProperty } from "@nestjs/swagger";
import { ArrayMaxSize, IsArray, IsUUID } from "class-validator";
import { IsCalendarDate } from "../../common/validators/is-calendar-date.validator";

/** `POST /scheduled-transactions/match/:transactionId`: what the person saw. */
export class MatchScheduledTransactionDto {
  @ApiProperty({ description: "The bill or deposit being matched" })
  @IsUUID()
  scheduledTransactionId: string;

  @ApiProperty({ description: "The occurrence's own slot, YYYY-MM-DD" })
  @IsCalendarDate()
  originalDate: string;
}

/** `POST /scheduled-transactions/match-suggestions`: the rows on screen. */
export class MatchSuggestionsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID(undefined, { each: true })
  transactionIds: string[];
}
