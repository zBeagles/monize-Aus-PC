import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@/test/render';
import { ImportSourceScreen } from './ImportSourceScreen';

let param: string | null = null;
let actingAsUserId: string | null = null;
vi.mock('next/navigation', () => ({
  useSearchParams: () => ({ get: () => param }),
}));
vi.mock('@/store/authStore', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector({ actingAsUserId }),
}));
vi.mock('@/components/email-receipts/ExportImportCard', () => ({
  ExportImportCard: () => <div>receipts card</div>,
}));

const onFileSelect = vi.fn();
const renderScreen = () =>
  render(
    <ImportSourceScreen isLoading={false} onFileSelect={onFileSelect}>
      <div>bank upload</div>
    </ImportSourceScreen>,
  );

describe('ImportSourceScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    param = null;
    actingAsUserId = null;
  });

  it('starts on the bank file upload and switches to PayPal or Amazon', () => {
    renderScreen();
    expect(screen.getByText('bank upload')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'PayPal or Amazon' }));
    expect(screen.getByText('receipts card')).toBeInTheDocument();
    expect(screen.queryByText('bank upload')).not.toBeInTheDocument();
  });

  it('opens the screen the link names', () => {
    param = 'amazon';
    renderScreen();
    expect(screen.getByText('receipts card')).toBeInTheDocument();
  });

  it('hands a Frollo file to the wizard', () => {
    param = 'frollo';
    renderScreen();
    const file = new File(['a'], 'frollo.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByLabelText('Frollo export (.csv)'), { target: { files: [file] } });
    expect(onFileSelect).toHaveBeenCalled();
  });

  it('does not offer PayPal or Amazon to a delegate', () => {
    actingAsUserId = 'owner-1';
    param = 'paypal';
    renderScreen();
    expect(screen.queryByRole('button', { name: 'PayPal or Amazon' })).not.toBeInTheDocument();
    expect(screen.getByText('bank upload')).toBeInTheDocument();
  });
});
