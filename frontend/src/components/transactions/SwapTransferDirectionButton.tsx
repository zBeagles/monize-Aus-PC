'use client';

import { useTranslations } from 'next-intl';
import { ArrowsRightLeftIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/Button';

interface SwapTransferDirectionButtonProps {
  onClick: () => void;
  disabled?: boolean;
}

/**
 * Reverses a transfer: the From and To accounts change places. It sits between
 * the two account pickers, stacked above and below it on a narrow screen (the
 * icon then points up and down) and side by side from `md` up.
 */
export function SwapTransferDirectionButton({ onClick, disabled }: SwapTransferDirectionButtonProps) {
  const t = useTranslations('transactions');
  const label = t('form.swapDirection');

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="justify-self-center self-start md:mt-6 px-2 py-2"
    >
      <ArrowsRightLeftIcon className="h-5 w-5 rotate-90 md:rotate-0" aria-hidden="true" />
    </Button>
  );
}
