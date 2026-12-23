import { describe, it, expect } from 'vitest';
import { render, screen } from '@/test/render';
import type { SuperFundGroup, SuperFundYear } from '@/types/superannuation';
import { SuperannuationBalancesTable } from './SuperannuationBalancesTable';

const fund = (overrides: Partial<SuperFundYear>): SuperFundYear =>
  ({ fundId: 'a', accountName: 'Balanced', currencyCode: 'AUD', balances: null, ...overrides }) as SuperFundYear;

const group = (overrides: Partial<SuperFundGroup> = {}): SuperFundGroup => ({
  key: 'name::uni',
  name: 'UniSuper',
  householdMemberId: null,
  fundIds: ['a', 'b'],
  currencyCode: 'AUD',
  opening: null,
  earnings: null,
  closing: null,
  ...overrides,
});

describe('SuperannuationBalancesTable', () => {
  it('shows each investment under its fund, by balance or units', () => {
    render(
      <SuperannuationBalancesTable
        funds={[
          fund({
            balances: {
              opening: 100000,
              earnings: 8500,
              closing: 118500,
              lastStatementDate: '2027-06-30',
              returnPercent: 8.1,
            },
          }),
          fund({ fundId: 'b', accountName: 'Shares', trackingMethod: 'units' }),
        ]}
        groups={[group()]}
      />,
    );
    expect(screen.getByText('UniSuper')).toBeInTheDocument();
    expect(screen.getByText(/^\D*8,500\.00$/)).toBeInTheDocument();
    expect(screen.getByText(/8\.10\s?%/)).toBeInTheDocument();
    expect(screen.getByText(/Tracked by units/)).toBeInTheDocument();
  });

  it('says when there is no statement, and names the owner', () => {
    render(
      <SuperannuationBalancesTable
        funds={[
          fund({
            balances: { opening: 1, earnings: null, closing: 1, lastStatementDate: null, returnPercent: null },
          }),
        ]}
        groups={[group({ fundIds: ['a'], householdMemberId: 'm' })]}
        ownerNames={new Map([['m', 'Alex']])}
      />,
    );
    expect(screen.getByText('No earnings recorded this year')).toBeInTheDocument();
    expect(screen.getByText('Owner: Alex')).toBeInTheDocument();
  });

  it('shows a unit investment value, and why one is missing or approximate', () => {
    render(
      <SuperannuationBalancesTable
        funds={[
          fund({
            trackingMethod: 'units',
            balances: {
              opening: null,
              earnings: null,
              closing: 250,
              lastStatementDate: null,
              returnPercent: null,
              valuation: { missingPrice: true, missingRatePairs: ['USD->AUD'], approximate: true },
            },
          }),
        ]}
        groups={[group({ fundIds: ['a'], closing: 250 })]}
      />,
    );
    expect(screen.getAllByText(/^\D*250\.00$/)).toHaveLength(2);
    expect(screen.getByText(/a holding has no price/)).toBeInTheDocument();
    expect(screen.getByText(/no exchange rate for USD->AUD/)).toBeInTheDocument();
    expect(screen.getByText(/different day/)).toBeInTheDocument();
  });
});
