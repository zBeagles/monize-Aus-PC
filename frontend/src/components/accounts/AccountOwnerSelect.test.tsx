import { describe, it, expect } from 'vitest';
import { render, screen } from '@/test/render';
import { AccountOwnerSelect } from './AccountOwnerSelect';

describe('AccountOwnerSelect', () => {
  it('is hidden while the household has no members', () => {
    const { container } = render(<AccountOwnerSelect members={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('offers joint and each member', () => {
    render(
      <AccountOwnerSelect
        members={[
          { id: 'm-1', name: 'Alex', sortOrder: 0, accountCount: 0 },
          { id: 'm-2', name: 'Sam', sortOrder: 1, accountCount: 0 },
        ]}
        defaultValue="m-2"
      />,
    );
    const select = screen.getByLabelText('Owner') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.text)).toEqual([
      'Not assigned (treated as joint)',
      'Alex',
      'Sam',
    ]);
    expect(select.value).toBe('m-2');
  });
});
