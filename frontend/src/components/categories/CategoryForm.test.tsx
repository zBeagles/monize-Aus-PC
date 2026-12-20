import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@/test/render';
import { CategoryForm } from './CategoryForm';

// jsdom does not implement scrollIntoView, which the Combobox calls when its
// dropdown opens with a selected or highlighted option.
Element.prototype.scrollIntoView = vi.fn();

vi.mock('@hookform/resolvers/zod', () => ({
  // Pass values through so a submit test can read what the form sends.
  zodResolver: () => async (values: any) => ({ values, errors: {} }),
}));

const mockMembers = vi.fn(() => [] as { id: string; name: string; sortOrder: number; accountCount: number }[]);
vi.mock('@/hooks/useHouseholdMembers', () => ({
  useHouseholdMembers: () => ({
    members: mockMembers(),
    loaded: true,
    isLoading: false,
    error: null,
    reload: vi.fn(),
  }),
}));

describe('CategoryForm Tax Summary person', () => {
  const members = [
    { id: 'm-alex', name: 'Alex', sortOrder: 0, accountCount: 0 },
    { id: 'm-sam', name: 'Sam', sortOrder: 1, accountCount: 0 },
  ];
  const categories = [
    { id: 'c2', name: 'Salary', parentId: null, categoryType: 'income' as const, householdMemberId: 'm-sam' },
    { id: 'c3', name: 'Gifts', parentId: null, categoryType: 'income' as const, taxExcluded: true },
  ] as any[];

  it('hides the field while the household has no people', () => {
    mockMembers.mockReturnValue([]);
    render(<CategoryForm categories={categories} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByLabelText('Person')).not.toBeInTheDocument();
  });

  it('offers the people and sends the one picked', async () => {
    mockMembers.mockReturnValue(members);
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <CategoryForm
        category={{ id: 'c9', name: 'Wages', parentId: null, categoryType: 'income' } as any}
        categories={categories}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );
    const select = screen.getByLabelText('Person');
    expect(screen.getByRole('option', { name: 'Not assigned' })).toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'm-alex' } });
    fireEvent.click(screen.getByRole('button', { name: /update/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ householdMemberId: 'm-alex' });
  });

  it("names the person a subcategory takes from its parent", () => {
    mockMembers.mockReturnValue(members);
    render(
      <CategoryForm
        category={{ id: 'c9', name: 'Bonus', parentId: 'c2', categoryType: 'income' } as any}
        categories={categories}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText('Takes on parent setting: Sam, from Salary.')).toBeInTheDocument();
  });

  it('hides the field on a tax excluded category', () => {
    mockMembers.mockReturnValue(members);
    render(
      <CategoryForm
        category={{ id: 'c9', name: 'Birthday', parentId: 'c3', categoryType: 'income' } as any}
        categories={categories}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText('Person')).not.toBeInTheDocument();
  });
});

describe('CategoryForm', () => {
  const categories = [
    { id: 'c1', name: 'Food', parentId: null, categoryType: 'expense' as const },
    { id: 'c2', name: 'Salary', parentId: null, categoryType: 'income' as const },
  ] as any[];

  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const onCancel = vi.fn();

  it('renders create form with all fields', () => {
    render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
    expect(screen.getByText('Category Name')).toBeInTheDocument();
    expect(screen.getByText('Parent Category')).toBeInTheDocument();
    expect(screen.getByText('Type')).toBeInTheDocument();
    expect(screen.getByText('Create Category')).toBeInTheDocument();
  });

  it('renders update form when editing a category', () => {
    const category = { id: 'c1', name: 'Food', parentId: null, categoryType: 'expense' as const, description: 'Meals', icon: '', color: '' } as any;
    render(<CategoryForm category={category} categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
    expect(screen.getByText('Update Category')).toBeInTheDocument();
  });

  it('calls onCancel when cancel is clicked', () => {
    render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalled();
  });

  it('renders colour swatches with palette options', () => {
    render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
    expect(screen.getByText('Colour')).toBeInTheDocument();
    expect(screen.getByTitle('Red')).toBeInTheDocument();
    expect(screen.getByTitle('Blue')).toBeInTheDocument();
    expect(screen.getByTitle('Green')).toBeInTheDocument();
    expect(screen.getByTitle('No colour')).toBeInTheDocument();
  });

  it('shows "No colour" title when no parent is selected', () => {
    render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
    expect(screen.getByTitle('No colour')).toBeInTheDocument();
  });

  it('shows "Inherit from parent" title when parent is selected', async () => {
    const categoriesWithColor = [
      { id: 'c1', name: 'Food', parentId: null, categoryType: 'expense' as const, effectiveColor: '#ef4444', color: '#ef4444' },
      { id: 'c2', name: 'Salary', parentId: null, categoryType: 'income' as const, effectiveColor: null, color: null },
    ] as any[];

    render(<CategoryForm categories={categoriesWithColor} onSubmit={onSubmit} onCancel={onCancel} />);

    // Select a parent category through the searchable combobox.
    const parentInput = screen.getByPlaceholderText('No parent (top-level)');
    await act(async () => { fireEvent.focus(parentInput); });
    await act(async () => { fireEvent.click(screen.getByText('Food')); });

    expect(screen.getByTitle('Inherit from parent')).toBeInTheDocument();
  });

  it('shows inheritance message when parent has colour and child has none', async () => {
    const categoriesWithColor = [
      { id: 'c1', name: 'Food', parentId: null, categoryType: 'expense' as const, effectiveColor: '#ef4444', color: '#ef4444' },
    ] as any[];

    render(<CategoryForm categories={categoriesWithColor} onSubmit={onSubmit} onCancel={onCancel} />);

    const parentInput = screen.getByPlaceholderText('No parent (top-level)');
    await act(async () => { fireEvent.focus(parentInput); });
    await act(async () => { fireEvent.click(screen.getByText('Food')); });

    expect(screen.getByText('Colour inherited from parent (Food)')).toBeInTheDocument();
  });

  it('renders the parent category as a searchable combobox, not a select', () => {
    render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
    // The parent field is a text input using the "no parent" copy as its
    // placeholder, the same searchable Combobox the Payee form uses.
    const parentInput = screen.getByPlaceholderText('No parent (top-level)');
    expect(parentInput).toBeInTheDocument();
    expect(parentInput.tagName).toBe('INPUT');
  });

  it('filters parent options as the user types', async () => {
    const cats = [
      { id: 'c1', name: 'Food', parentId: null, categoryType: 'expense' as const },
      { id: 'c2', name: 'Salary', parentId: null, categoryType: 'income' as const },
      { id: 'c3', name: 'Shopping', parentId: null, categoryType: 'expense' as const },
    ] as any[];
    render(<CategoryForm categories={cats} onSubmit={onSubmit} onCancel={onCancel} />);

    const parentInput = screen.getByPlaceholderText('No parent (top-level)');
    await act(async () => { fireEvent.focus(parentInput); });
    // Clear the just-opened guard so typed input is treated as a filter.
    await new Promise((r) => setTimeout(r, 150));
    await act(async () => { fireEvent.change(parentInput, { target: { value: 'Sal' } }); });

    await waitFor(() => {
      expect(screen.getByText('Salary')).toBeInTheDocument();
      expect(screen.queryByText('Food')).not.toBeInTheDocument();
      expect(screen.queryByText('Shopping')).not.toBeInTheDocument();
    });
  });

  it('excludes the edited category and its descendants from the parent options', async () => {
    const cats = [
      { id: 'c1', name: 'Food', parentId: null, categoryType: 'expense' as const },
      { id: 'c2', name: 'Groceries', parentId: 'c1', categoryType: 'expense' as const },
      { id: 'c3', name: 'Salary', parentId: null, categoryType: 'income' as const },
    ] as any[];
    // Editing "Food": neither it nor its child "Groceries" may be offered as a
    // parent (that would create a cycle), but an unrelated category still is.
    render(<CategoryForm category={cats[0]} categories={cats} onSubmit={onSubmit} onCancel={onCancel} />);

    const parentInput = screen.getByPlaceholderText('No parent (top-level)');
    await act(async () => { fireEvent.focus(parentInput); });

    expect(screen.getByText('Salary')).toBeInTheDocument();
    expect(screen.queryByText('Food')).not.toBeInTheDocument();
    expect(screen.queryByText('Food: Groceries')).not.toBeInTheDocument();
  });

  it('selects colour when swatch is clicked', () => {
    render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);

    const redSwatch = screen.getByTitle('Red');
    fireEvent.click(redSwatch);

    // The red swatch should now have the selected ring style
    expect(redSwatch.className).toContain('ring-2');
  });

  it('offers the icon through the picker, never a free-text field', () => {
    render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
    expect(screen.getByRole('button', { name: 'Icon' })).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('textbox', { name: /icon/i })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('e.g., shopping-cart')).not.toBeInTheDocument();
  });

  it('renders a mobile colour dropdown with all palette options', () => {
    render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
    // The mobile select should contain colour options
    const selects = screen.getAllByRole('combobox');
    const colourSelect = selects.find(s => {
      const options = s.querySelectorAll('option');
      return Array.from(options).some(o => o.textContent === 'Red');
    });
    expect(colourSelect).toBeTruthy();

    // Verify all palette colours are present as options
    const options = colourSelect!.querySelectorAll('option');
    const optionLabels = Array.from(options).map(o => o.textContent);
    expect(optionLabels).toContain('No colour');
    expect(optionLabels).toContain('Red');
    expect(optionLabels).toContain('Blue');
    expect(optionLabels).toContain('Green');
  });

  it('selects colour via mobile dropdown', () => {
    render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
    const selects = screen.getAllByRole('combobox');
    const colourSelect = selects.find(s => {
      const options = s.querySelectorAll('option');
      return Array.from(options).some(o => o.textContent === 'Red');
    });
    expect(colourSelect).toBeTruthy();

    fireEvent.change(colourSelect!, { target: { value: '#ef4444' } });

    // The desktop red swatch should now show as selected
    const redSwatch = screen.getByTitle('Red');
    expect(redSwatch.className).toContain('ring-2');
  });
});

describe('CategoryForm icon field', () => {
  const categories = [
    { id: 'c1', name: 'Food', parentId: null, categoryType: 'expense' as const },
  ] as any[];
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const onCancel = vi.fn();

  it('renders the icon picker', () => {
    render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
    expect(screen.getByText('Icon')).toBeInTheDocument();
  });

  it('writes a picked icon into the form state', async () => {
    const { container } = render(
      <CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />,
    );
    const trigger = screen.getByText('Icon').parentElement!.querySelector('button')!;
    await act(async () => { fireEvent.click(trigger); });
    await act(async () => { fireEvent.click(screen.getByTitle('shopping cart')); });
    const hidden = container.querySelector('input[name="icon"]') as HTMLInputElement;
    expect(hidden.value).toBe('shopping-cart');
  });

  it('clears the icon back to none', async () => {
    const category = {
      id: 'c1', name: 'Food', parentId: null, categoryType: 'expense' as const,
      description: '', color: '', icon: 'shopping-cart',
    } as any;
    const { container } = render(
      <CategoryForm category={category} categories={categories} onSubmit={onSubmit} onCancel={onCancel} />,
    );
    const trigger = screen.getByText('Icon').parentElement!.querySelector('button')!;
    await act(async () => { fireEvent.click(trigger); });
    await act(async () => { fireEvent.click(screen.getByText('No icon')); });
    const hidden = container.querySelector('input[name="icon"]') as HTMLInputElement;
    expect(hidden.value).toBe('');
  });
});

describe('CategoryForm automatic sign', () => {
  const parent = {
    id: 'p1', name: 'Food', parentId: null, categoryType: 'expense' as const,
    autoSign: false, effectiveAutoSign: false,
  };
  const other = {
    id: 'p2', name: 'Travel', parentId: null, categoryType: 'expense' as const,
    autoSign: null, effectiveAutoSign: true,
  };
  const categories = [parent, other] as any[];
  const onCancel = vi.fn();

  const autoSignSelect = () =>
    screen.getByLabelText('Automatic sign') as HTMLSelectElement;
  const optionLabels = () =>
    Array.from(autoSignSelect().options).map((o) => o.textContent);

  const subcategory = (autoSign: boolean | null, parentId = 'p1') => ({
    id: 'child', name: 'Groceries', parentId, categoryType: 'expense' as const,
    description: '', color: '', icon: '',
    autoSign, effectiveAutoSign: autoSign ?? false,
  }) as any;

  async function pickParent(name: string) {
    const parentInput = screen.getByPlaceholderText('No parent (top-level)');
    await act(async () => { fireEvent.focus(parentInput); });
    await act(async () => { fireEvent.click(screen.getByText(name)); });
  }

  it('offers only Enabled and Disabled for a root category, defaulting to Enabled', () => {
    render(<CategoryForm categories={categories} onSubmit={vi.fn()} onCancel={onCancel} />);
    expect(optionLabels()).toEqual(['Enabled', 'Disabled']);
    expect(autoSignSelect().value).toBe('true');
    expect(screen.queryByText(/Inherited from parent/)).not.toBeInTheDocument();
  });

  it('shows Inherit and the inherited state for a subcategory with no own setting', () => {
    render(
      <CategoryForm category={subcategory(null)} categories={categories} onSubmit={vi.fn()} onCancel={onCancel} />,
    );
    expect(optionLabels()).toEqual(['Inherit from parent', 'Enabled', 'Disabled']);
    expect(autoSignSelect().value).toBe('');
    expect(
      screen.getByText('Inherited from parent (Food): currently Disabled'),
    ).toBeInTheDocument();
  });

  it('shows an explicit Disabled without the inherited hint', () => {
    render(
      <CategoryForm category={subcategory(false, 'p2')} categories={categories} onSubmit={vi.fn()} onCancel={onCancel} />,
    );
    expect(autoSignSelect().value).toBe('false');
    expect(screen.queryByText(/Inherited from parent \(/)).not.toBeInTheDocument();
  });

  it('does not copy the parent setting when the parent changes', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <CategoryForm category={subcategory(null, 'p2')} categories={categories} onSubmit={onSubmit} onCancel={onCancel} />,
    );
    await pickParent('Food');
    // Food is explicitly off; the child still inherits rather than copying it.
    expect(autoSignSelect().value).toBe('');
    expect(
      screen.getByText('Inherited from parent (Food): currently Disabled'),
    ).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByText('Update Category')); });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ parentId: 'p1', autoSign: null });
  });

  it('keeps an explicit Enabled when moved under a parent that is off', async () => {
    render(
      <CategoryForm category={subcategory(true, 'p2')} categories={categories} onSubmit={vi.fn()} onCancel={onCancel} />,
    );
    await pickParent('Food');
    expect(autoSignSelect().value).toBe('true');
  });

  it.each([
    ['false', false],
    ['true', true],
    ['', null],
  ] as const)('submits autoSign for option "%s" as %s', async (option, expected) => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <CategoryForm category={subcategory(true)} categories={categories} onSubmit={onSubmit} onCancel={onCancel} />,
    );
    await act(async () => {
      fireEvent.change(autoSignSelect(), { target: { value: option } });
    });
    await act(async () => { fireEvent.click(screen.getByText('Update Category')); });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].autoSign).toBe(expected);
  });

  describe('the category type', () => {
    const typeSelect = () => screen.getByLabelText('Type') as HTMLSelectElement;

    it('offers Income, Expense and Transfer', () => {
      render(<CategoryForm categories={categories} onSubmit={vi.fn()} onCancel={onCancel} />);
      expect(Array.from(typeSelect().options).map((o) => o.value)).toEqual(['expense', 'income', 'transfer']);
    });

    it('submits the chosen type', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(<CategoryForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} />);
      await act(async () => {
        fireEvent.change(typeSelect(), { target: { value: 'transfer' } });
      });
      await act(async () => { fireEvent.click(screen.getByText('Create Category')); });
      expect(onSubmit.mock.calls[0][0].type).toBe('transfer');
    });

    it('opens a Transfer category as one, and locks a child to its parent', () => {
      const transferParent = { id: 't1', name: 'Transfers', parentId: null, categoryType: 'transfer' };
      const child = { id: 't2', name: 'Brokerage', parentId: 't1', categoryType: 'transfer' } as any;
      render(
        <CategoryForm category={child} categories={[...categories, transferParent] as any[]} onSubmit={vi.fn()} onCancel={onCancel} />,
      );
      expect(typeSelect().value).toBe('transfer');
      expect(typeSelect()).toBeDisabled();
    });
  });
});

describe('CategoryForm tax deductible', () => {
  const parent = {
    id: 'p1', name: 'Work expenses', parentId: null, categoryType: 'expense' as const,
    autoSign: null, effectiveAutoSign: true, taxDeductible: true,
  };
  const categories = [parent] as any[];

  const child = (taxDeductible: boolean | undefined) => ({
    id: 'child', name: 'Tools', parentId: 'p1', categoryType: 'expense' as const,
    description: '', color: '', icon: '',
    autoSign: null, effectiveAutoSign: true, taxDeductible,
  }) as any;

  const toggle = () => screen.getByRole('switch', { name: 'Tax deductible' });

  it('starts off for a new category and submits the user\'s choice', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CategoryForm categories={[]} onSubmit={onSubmit} onCancel={vi.fn()} />);
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'Donations' } });
    });
    await act(async () => { fireEvent.click(toggle()); });
    await act(async () => { fireEvent.click(screen.getByText('Create Category')); });
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ name: 'Donations', taxDeductible: true });
  });

  it('loads a category whose cached copy predates the field as off', () => {
    render(<CategoryForm category={child(undefined)} categories={[{ ...parent, taxDeductible: false }] as any[]} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
  });

  it('says a subcategory counts because its parent is flagged', () => {
    render(<CategoryForm category={child(false)} categories={categories} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText('Takes on parent setting: it is tax deductible because Work expenses is.')).toBeInTheDocument();
    expect(toggle()).toBeDisabled();
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
  });

  it('is not offered on an income category', () => {
    const income = { ...child(false), parentId: null, categoryType: 'income' as const };
    render(<CategoryForm category={income} categories={[]} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByRole('switch', { name: 'Tax deductible' })).not.toBeInTheDocument();
  });
});

describe('CategoryForm tax excluded', () => {
  const parent = {
    id: 'p1', name: 'Gifts', parentId: null, categoryType: 'income' as const,
    autoSign: null, effectiveAutoSign: true, taxExcluded: true,
  };
  const categories = [parent] as any[];

  const category = (categoryType: 'income' | 'expense' | 'transfer', taxExcluded: boolean | undefined, parentId: string | null = null) => ({
    id: 'c1', name: 'Birthday', parentId, categoryType,
    description: '', color: '', icon: '',
    autoSign: null, effectiveAutoSign: true, taxExcluded,
  }) as any;

  const toggle = () => screen.getByRole('switch', { name: 'Tax excluded' });

  it('is offered on an income category and submits the user\'s choice', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CategoryForm category={category('income', false)} categories={[]} onSubmit={onSubmit} onCancel={vi.fn()} />);
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    await act(async () => { fireEvent.click(toggle()); });
    await act(async () => { fireEvent.click(screen.getByText('Update Category')); });
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ taxExcluded: true });
  });

  it('is offered on an expense category beside Tax deductible', () => {
    render(<CategoryForm category={category('expense', true)} categories={[]} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Tax deductible' })).toBeInTheDocument();
  });

  it('is not offered on a transfer category', () => {
    render(<CategoryForm category={category('transfer', false)} categories={[]} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByRole('switch', { name: 'Tax excluded' })).not.toBeInTheDocument();
  });

  it('loads a category whose cached copy predates the field as off', () => {
    render(<CategoryForm category={category('income', undefined)} categories={[]} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
  });

  it('says a subcategory is left out because its parent is excluded', () => {
    render(<CategoryForm category={category('income', false, 'p1')} categories={categories} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText('Takes on parent setting: it is tax excluded because Gifts is.')).toBeInTheDocument();
  });
  it('greys the switch out and shows it on when the parent is excluded, whatever the child itself holds', () => {
    render(<CategoryForm category={category('income', false, 'p1')} categories={categories} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(toggle()).toBeDisabled();
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
  });

  it('leaves the switch on its own value and usable when no parent is excluded', () => {
    const free = [{ ...parent, taxExcluded: false }] as any[];
    render(<CategoryForm category={category('income', false, 'p1')} categories={free} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(toggle()).not.toBeDisabled();
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText(/Takes on parent setting/)).not.toBeInTheDocument();
  });

  it('follows a grandparent and names the category the setting comes from', () => {
    const tree = [
      parent,
      { id: 'mid', name: 'Presents', parentId: 'p1', categoryType: 'income', autoSign: null, effectiveAutoSign: true, taxExcluded: false },
    ] as any[];
    render(<CategoryForm category={category('income', false, 'mid')} categories={tree} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(toggle()).toBeDisabled();
    expect(screen.getByText('Takes on parent setting: it is tax excluded because Gifts is.')).toBeInTheDocument();
  });

  it('keeps the child\'s own stored value when it is saved under an excluded parent', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CategoryForm category={category('income', false, 'p1')} categories={categories} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await act(async () => { fireEvent.click(toggle()); });
    await act(async () => { fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'Birthday 2' } }); });
    await act(async () => { fireEvent.click(screen.getByText('Update Category')); });
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ taxExcluded: false });
  });
});
