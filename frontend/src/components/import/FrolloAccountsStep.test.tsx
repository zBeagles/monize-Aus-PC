import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@/test/render';
import { FrolloAccountsStep } from './FrolloAccountsStep';
import type { Account } from '@/types/account';

const account = (id: string, name: string) =>
  ({ id, name, currencyCode: 'AUD', accountType: 'CHEQUING', accountSubType: null }) as unknown as Account;

const frollo = { key: '["Bank","x1","Everyday","AUD"]', name: 'Everyday', number: 'x1', provider: 'Bank', currency: 'AUD', rows: ['r'] };

function setup(saved: Record<string, string>) {
  const onContinue = vi.fn();
  render(
    <FrolloAccountsStep
      frolloAccounts={[frollo]}
      accounts={[account('a1', 'Everyday'), account('a2', 'Joint')]}
      saved={saved}
      matchIds
      onMatchIdsChange={vi.fn()}
      isLoading={false}
      onBack={vi.fn()}
      onContinue={onContinue}
    />,
  );
  return onContinue;
}

const proceed = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
const select = () => screen.getByLabelText('Account to import Everyday into');

describe('FrolloAccountsStep', () => {
  it('uses the saved account ahead of a name match', () => {
    const onContinue = setup({ [frollo.key]: 'a2' });
    proceed();
    expect(onContinue).toHaveBeenCalledWith({ [frollo.key]: 'a2' });
  });

  it('matches by name when the saved account is gone', () => {
    const onContinue = setup({ [frollo.key]: 'deleted' });
    proceed();
    expect(onContinue).toHaveBeenCalledWith({ [frollo.key]: 'a1' });
  });

  it('does not remember an unmatched account as skipped', () => {
    const onContinue = vi.fn();
    render(
      <FrolloAccountsStep
        frolloAccounts={[frollo, { ...frollo, key: 'other', name: 'Card' }]}
        accounts={[account('a1', 'Everyday')]}
        saved={{}}
        matchIds
      onMatchIdsChange={vi.fn()}
      isLoading={false}
        onBack={vi.fn()}
        onContinue={onContinue}
      />,
    );
    proceed();
    expect(onContinue).toHaveBeenCalledWith({ [frollo.key]: 'a1' });
  });

  it('keeps a saved skip, and lets it be changed', () => {
    const onContinue = setup({ [frollo.key]: '' });
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    fireEvent.change(select(), { target: { value: 'a2' } });
    proceed();
    expect(onContinue).toHaveBeenCalledWith({ [frollo.key]: 'a2' });
  });
});
