import { describe, it, expect } from 'vitest';
import { render, screen } from '@/test/render';
import { AlreadyImportedNotice } from './AlreadyImportedNotice';

describe('AlreadyImportedNotice', () => {
  it('names how many transactions are left out', () => {
    render(<AlreadyImportedNotice count={3} />);
    expect(screen.getByText(/3 transactions were matched/)).toBeInTheDocument();
  });

  it('says nothing when none were matched', () => {
    const { container } = render(<AlreadyImportedNotice count={0} />);
    expect(container).toHaveTextContent('');
  });
});
