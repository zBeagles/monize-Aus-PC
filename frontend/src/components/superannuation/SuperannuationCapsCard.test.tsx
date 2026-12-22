import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@/test/render';
import type { SuperCapUsage, SuperPersonYear, SuperannuationSummary } from '@/types/superannuation';
import { SuperannuationCapsCard } from './SuperannuationCapsCard';

const usage = (cap: number, total: number | null, knownSubtotal = total ?? 0): SuperCapUsage => ({
  cap,
  total,
  knownSubtotal,
  remaining: total === null ? null : cap - total,
  excludedAccountIds: total === null ? ['acc-nz'] : [],
});

const person = (overrides: Partial<SuperPersonYear> = {}): SuperPersonYear => ({
  householdMemberId: null,
  name: null,
  fundIds: [],
  concessional: usage(32500, 24000),
  nonConcessional: usage(130000, 0),
  ...overrides,
});

const summary = (people: SuperPersonYear[] = [person()]): SuperannuationSummary => ({
  financialYear: 2027,
  startDate: '2026-07-01',
  endDate: '2027-06-30',
  currencyCode: 'AUD',
  unconfiguredRoles: [],
  funds: [],
  groups: [],
  people,
});

describe('SuperannuationCapsCard', () => {
  it('shows each cap with the room left, with no person heading for a household with no owners', () => {
    render(<SuperannuationCapsCard summary={summary()} />);
    expect(screen.getByText('Concessional contributions')).toBeInTheDocument();
    expect(screen.getByText(/8,500\.00 left under the cap/)).toBeInTheDocument();
    expect(screen.getByText(/130,000\.00 left under the cap/)).toBeInTheDocument();
    expect(screen.queryByText('Not assigned')).not.toBeInTheDocument();
  });

  it('says how far over a cap the year is', () => {
    render(<SuperannuationCapsCard summary={summary([person({ concessional: usage(32500, 33000) })])} />);
    expect(screen.getByText(/500\.00 over the cap/)).toBeInTheDocument();
  });

  it('withholds a total a foreign fund holds part of, and shows the part counted', () => {
    render(<SuperannuationCapsCard summary={summary([person({ concessional: usage(32500, null, 10000) })])} />);
    expect(screen.getByText(/10,000\.00 counted so far/)).toBeInTheDocument();
    expect(screen.queryByText(/left under the cap/)).toHaveTextContent('130,000.00');
  });

  it("shows each person's caps separately, and the unassigned funds with what to do", () => {
    render(
      <SuperannuationCapsCard
        summary={summary([
          person({ householdMemberId: 'm-sam', name: 'Sam', concessional: usage(32500, 18000) }),
          person({ householdMemberId: 'm-alex', name: 'Alex', concessional: usage(32500, 34000) }),
          person({ concessional: usage(32500, 3000) }),
        ])}
      />,
    );
    const sam = screen.getByRole('region', { name: 'Sam' });
    expect(within(sam).getByText(/14,500\.00 left under the cap/)).toBeInTheDocument();
    const alex = screen.getByRole('region', { name: 'Alex' });
    expect(within(alex).getByText(/1,500\.00 over the cap/)).toBeInTheDocument();
    const loose = screen.getByRole('region', { name: 'Not assigned' });
    expect(within(loose).getByText(/not counted towards anyone's caps/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Alex: Concessional contributions' })).toBeInTheDocument();
  });
});
