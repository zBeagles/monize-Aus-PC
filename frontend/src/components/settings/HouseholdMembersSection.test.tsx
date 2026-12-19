import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/render';
import type { HouseholdMember } from '@/types/household-member';
import { HouseholdMembersSection } from './HouseholdMembersSection';

const getAll = vi.fn();
const create = vi.fn();
const update = vi.fn();
const remove = vi.fn();
vi.mock('@/lib/household-members', () => ({
  householdMembersApi: {
    getAll: (...args: unknown[]) => getAll(...args),
    create: (...args: unknown[]) => create(...args),
    update: (...args: unknown[]) => update(...args),
    remove: (...args: unknown[]) => remove(...args),
  },
}));

const member = (overrides: Partial<HouseholdMember>): HouseholdMember => ({
  id: 'm-1',
  name: 'Alex',
  sortOrder: 0,
  accountCount: 0,
  ...overrides,
});

describe('HouseholdMembersSection', () => {
  beforeEach(() => {
    getAll.mockReset().mockResolvedValue([]);
    create.mockReset().mockResolvedValue(member({}));
    update.mockReset().mockResolvedValue(member({}));
    remove.mockReset().mockResolvedValue(undefined);
  });

  it('says everything is combined while no one is added, and adds a person', async () => {
    render(<HouseholdMembersSection />);
    expect(await screen.findByText(/one combined household/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Sam  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add person' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ name: 'Sam' }));
    await waitFor(() => expect(getAll).toHaveBeenCalledTimes(2));
  });

  it('moves a person down by renumbering both positions', async () => {
    getAll.mockResolvedValue([member({}), member({ id: 'm-2', name: 'Sam', sortOrder: 1 })]);
    render(<HouseholdMembersSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Move Alex down' }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(update).toHaveBeenCalledWith('m-2', { sortOrder: 0 });
    expect(update).toHaveBeenCalledWith('m-1', { sortOrder: 1 });
    expect(screen.getByRole('button', { name: 'Move Alex up' })).toBeDisabled();
  });

  it('renames a person and confirms before removing one', async () => {
    getAll.mockResolvedValue([member({ accountCount: 2 })]);
    render(<HouseholdMembersSection />);
    const input = await screen.findByLabelText('Name of Alex');
    fireEvent.change(input, { target: { value: 'Alexis' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('m-1', { name: 'Alexis' }));

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText(/Their 2 accounts become joint/)).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Remove' });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(remove).toHaveBeenCalledWith('m-1'));
  });
});
