import type { EntityManager } from "typeorm";
import { returnedRows } from "../../common/db/query-result";
import { isRecord } from "../../common/helpers/is-record";
import type {
  EmailReceiptCurrentTransaction,
  EmailReceiptProposedChange,
} from "./email-receipt.view";

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

const finite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/**
 * What an open proposal would change, read from its stored card preview (the
 * state it will persist, `UpdateTransactionPreview`) and its input (the split
 * lines and tags). Null when the request holds no update-transaction card.
 */
export function readProposedChange(
  preview: unknown,
  input: unknown,
): EmailReceiptProposedChange | null {
  if (!isRecord(preview)) return null;
  const source = isRecord(input) ? input : {};
  const splits = Array.isArray(source.splits)
    ? source.splits.flatMap((line) => {
        if (!isRecord(line)) return [];
        const amount = finite(line.amount);
        const categoryName = text(line.categoryName);
        return amount === null || categoryName === null
          ? []
          : [{ categoryName, amount, memo: text(line.memo) }];
      })
    : null;
  return {
    payeeName: text(preview.payeeName),
    categoryName: text(preview.categoryName),
    description: text(preview.description),
    referenceNumber: text(preview.referenceNumber),
    splits: splits && splits.length > 0 ? splits : null,
    tagNames: Array.isArray(source.tagNames)
      ? source.tagNames.filter(
          (name): name is string => typeof name === "string",
        )
      : [],
  };
}

/** The matched transaction as it is now, in the fields a proposal can change. */
export async function readCurrentTransaction(
  m: EntityManager,
  userId: string,
  transactionId: string,
): Promise<EmailReceiptCurrentTransaction | null> {
  const rows = returnedRows<{
    id: string;
    date: string;
    amount: string | number;
    currency_code: string;
    payee_name: string | null;
    category_name: string | null;
    description: string | null;
    reference_number: string | null;
  }>(
    await m.query(
      `SELECT t.id, TO_CHAR(t.transaction_date, 'YYYY-MM-DD') AS date,
              t.amount, t.currency_code, t.payee_name, c.name AS category_name,
              t.description, t.reference_number
         FROM transactions t
         LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
        WHERE t.id = $1 AND t.user_id = $2`,
      [transactionId, userId],
    ),
  );
  const row = rows[0];
  if (!row) return null;
  const tags = returnedRows<{ name: string }>(
    await m.query(
      `SELECT tg.name
         FROM transaction_tags tt
         JOIN tags tg ON tg.id = tt.tag_id AND tg.user_id = $2
        WHERE tt.transaction_id = $1
        ORDER BY tg.name`,
      [transactionId, userId],
    ),
  );
  const splitRows = returnedRows<{
    category_name: string | null;
    amount: string | number;
    memo: string | null;
  }>(
    await m.query(
      `SELECT c.name AS category_name, sp.amount, sp.memo
         FROM transaction_splits sp
         LEFT JOIN categories c ON c.id = sp.category_id AND c.user_id = $2
        WHERE sp.transaction_id = $1 AND sp.kind = 'category'
        ORDER BY sp.id`,
      [transactionId, userId],
    ),
  );
  return {
    id: row.id,
    date: row.date,
    amount: Number(row.amount),
    currencyCode: row.currency_code,
    payeeName: row.payee_name,
    categoryName: row.category_name,
    description: row.description,
    referenceNumber: row.reference_number,
    tagNames: tags.map((tag) => tag.name),
    splits:
      splitRows.length === 0
        ? null
        : splitRows.map((line) => ({
            categoryName: line.category_name,
            amount: Number(line.amount),
            memo: line.memo,
          })),
  };
}
