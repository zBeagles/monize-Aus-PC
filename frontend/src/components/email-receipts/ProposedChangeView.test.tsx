import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@/test/render';
import { ProposedChangeView } from './ProposedChangeView';

const current = {
  id: 'tx-1',
  date: '2026-09-11',
  amount: -15,
  currencyCode: 'USD',
  payeeName: null,
  categoryName: null,
  description: 'CARD PURCHASE',
  referenceNumber: null,
};

describe('ProposedChangeView', () => {
  it('shows the transaction now beside what approval sets, and "No change" for fields it leaves alone', () => {
    render(
      <ProposedChangeView
        current={current}
        change={{
          payeeName: 'Example Shop',
          categoryName: null,
          description: 'CARD PURCHASE | PayPal export: Example Shop',
          referenceNumber: 'PAY1',
          splits: null,
          tagNames: [],
        }}
      />,
    );
    const table = screen.getByRole('table');
    const payee = within(table).getByRole('rowheader', { name: 'Payee' }).closest('tr')!;
    expect(within(payee).getByText('None')).toBeInTheDocument();
    expect(within(payee).getByText('Example Shop')).toBeInTheDocument();
    const category = within(table).getByRole('rowheader', { name: 'Category' }).closest('tr')!;
    expect(within(category).getByText('No change')).toBeInTheDocument();
    const tags = within(table).getByRole('rowheader', { name: 'Tags' }).closest('tr')!;
    expect(within(tags).getByText('No change')).toBeInTheDocument();
    expect(within(table).getByText('The proposal does not change the amount.')).toBeInTheDocument();
  });

  it('lists the split lines, each with its amount, when the proposal splits the transaction', () => {
    render(
      <ProposedChangeView
        current={current}
        change={{
          payeeName: null,
          categoryName: null,
          description: null,
          referenceNumber: null,
          splits: [
            { categoryName: 'Tools', amount: -9.38, memo: null },
            { categoryName: 'Home', amount: -5.62, memo: null },
          ],
          tagNames: ['Gift'],
        }}
      />,
    );
    expect(screen.getByText('2 split lines')).toBeInTheDocument();
    expect(screen.getByText(/Tools/)).toBeInTheDocument();
    expect(screen.getByText(/Home/)).toBeInTheDocument();
    expect(screen.getByText('Gift')).toBeInTheDocument();
  });
});
