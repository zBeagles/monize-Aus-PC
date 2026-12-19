import { gainLossColor } from '@/lib/format';
import { transferArrow } from '@/lib/transfer-label';

interface TransferArrowLabelProps {
  accountName: string;
  amount: number | string;
}

/**
 * A transfer's counterpart name followed by its direction arrow, coloured as
 * the amount column is: green for money arriving, red for money leaving. The
 * arrow is scaled up so its glyph is as tall as the surrounding text.
 */
export function TransferArrowLabel({ accountName, amount }: TransferArrowLabelProps) {
  return (
    <>
      {accountName}{' '}
      <span className={`${gainLossColor(Number(amount))} text-[1.4em] leading-none align-middle`}>{transferArrow(amount)}</span>
    </>
  );
}
