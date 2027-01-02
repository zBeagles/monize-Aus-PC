import { describe, it, expect } from 'vitest';
import {
  previewAmount,
  duplicateChoiceOf,
  duplicateOptions,
  pruneDuplicateChoices,
  withDuplicateChoice,
  type DuplicateChoices,
} from './import-duplicates';

describe('duplicateOptions', () => {
  it('offers the allowed actions and the extras in one stable order', () => {
    expect(duplicateOptions(['import', 'merge', 'keep', 'replace'], ['except'])).toEqual([
      'keep',
      'merge',
      'replace',
      'import',
      'except',
    ]);
    expect(duplicateOptions(['keep', 'import'])).toEqual(['keep', 'import']);
  });
});

describe('duplicateChoiceOf', () => {
  const choices: DuplicateChoices = new Map([['a', 'merge']]);

  it('answers the decision, else the default', () => {
    expect(duplicateChoiceOf(choices, 'a', 'keep')).toBe('merge');
    expect(duplicateChoiceOf(choices, 'b', 'keep')).toBe('keep');
  });

  it('falls back when the row no longer offers the decision', () => {
    expect(duplicateChoiceOf(choices, 'a', 'keep', ['keep', 'import'])).toBe('keep');
  });
});

describe('withDuplicateChoice and pruneDuplicateChoices', () => {
  it('records a decision without changing the old map, and forgets keys no longer offered', () => {
    const before: DuplicateChoices = new Map();
    const after = withDuplicateChoice(before, 'a', 'keep');
    expect(before.size).toBe(0);
    expect(after.get('a')).toBe('keep');
    expect(pruneDuplicateChoices(withDuplicateChoice(after, 'b', 'merge'), ['b'])).toEqual(
      new Map([['b', 'merge']]),
    );
  });
});

describe('previewAmount', () => {
  it('reads a decimal string, and null for none or unreadable', () => {
    expect(previewAmount('-42.50')).toBe(-42.5);
    expect(previewAmount('')).toBeNull();
    expect(previewAmount('abc')).toBeNull();
    expect(previewAmount(null)).toBeNull();
  });
});
