import { ApiProperty } from "@nestjs/swagger";
import { UncategorizedTransactionsQueryDto } from "./uncategorized-transactions-query.dto";

/** The same date window and row limit as the uncategorized list. */
export class UnbalancedSplitsQueryDto extends UncategorizedTransactionsQueryDto {}

export class UnbalancedSplitItem {
  @ApiProperty()
  id: string;

  @ApiProperty()
  transactionDate: string;

  @ApiProperty({ description: "The transaction's own amount" })
  amount: number;

  @ApiProperty({ description: "What its split lines add up to" })
  splitTotal: number;

  @ApiProperty({
    description:
      "amount less splitTotal: the part of the transaction no line accounts for",
  })
  difference: number;

  @ApiProperty({ description: "The account's currency, for all three amounts" })
  currencyCode: string;

  @ApiProperty({ nullable: true, type: String })
  payeeName: string | null;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty()
  accountId: string;

  @ApiProperty({ nullable: true, type: String })
  accountName: string | null;
}

export class UnbalancedSplitsResponse {
  @ApiProperty({ type: [UnbalancedSplitItem] })
  transactions: UnbalancedSplitItem[];

  @ApiProperty({
    description: "How many there are, including any beyond the row limit",
  })
  totalCount: number;
}
