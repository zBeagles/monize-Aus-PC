import { gainLossColor } from '@/lib/format';
import { transferArrow } from '@/lib/transfer-label';

interface TransferArrowLabelProps {
  accountName: string;
  amount: number | string;
}

/**
 * A transfer's counterpart name followed by its direction arrow, coloured as
 * the amount column is: green for money arriving, red for money leaving.
 */
export function TransferArrowLabel({ accountName, amount }: TransferArrowLabelProps) {
  return (
    <>
      {accountName}{' '}
      <span className={gainLossColor(Number(amount))}>{transferArrow(amount)}</span>
    </>
  );
}
