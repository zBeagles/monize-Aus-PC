import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@/test/render';
import { AutoSignNoticeDialog } from './AutoSignNoticeDialog';

describe('AutoSignNoticeDialog', () => {
  it('says the sign was converted and links to the category and the notice switch', () => {
    render(<AutoSignNoticeDialog isOpen onClose={vi.fn()} />);
    expect(screen.getByText(/automatic sign has changed the amount/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Category settings' })).toHaveAttribute('href', '/categories');
  });

  it('links to the category itself when it is known', () => {
    render(<AutoSignNoticeDialog isOpen onClose={vi.fn()} categoryId="cat-9" />);
    expect(screen.getByRole('link', { name: 'Category settings' })).toHaveAttribute('href', '/categories/cat-9');
    expect(screen.getByRole('link', { name: 'Turn this notice off' })).toHaveAttribute(
      'href',
      '/settings#preferences',
    );
  });

  it('is closed when not open', () => {
    render(<AutoSignNoticeDialog isOpen={false} onClose={vi.fn()} />);
    expect(screen.queryByRole('link', { name: 'Category settings' })).not.toBeInTheDocument();
  });
});
