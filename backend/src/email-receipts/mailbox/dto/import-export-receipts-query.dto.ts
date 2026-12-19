import { ApiProperty } from "@nestjs/swagger";
import { IsIn } from "class-validator";
import {
  EXPORT_RECEIPT_SOURCES,
  type ExportReceiptSource,
} from "../../parsing/receipt-parser.types";

/**
 * Query of `POST /email-receipts/mailbox/import-export`: which export the
 * uploaded file is. A query value is a string; anything but the listed
 * sources, a repeated key included, is refused.
 */
export class ImportExportReceiptsQueryDto {
  @ApiProperty({ enum: EXPORT_RECEIPT_SOURCES })
  @IsIn(EXPORT_RECEIPT_SOURCES)
  source: ExportReceiptSource;
}
