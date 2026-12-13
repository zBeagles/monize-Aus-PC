import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@/test/render';
import AdminNotificationsPage from './page';

vi.mock('next/image', () => ({
  default: ({ priority, fill, ...props }: any) => <img alt="" {...props} />,
}));

vi.mock('@/lib/logger', () => ({
  createLogger: () => ({
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockRouterPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockRouterPush,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => '/admin/notifications',
  useSearchParams: () => new URLSearchParams(),
}));

let currentRole = 'admin';
vi.mock('@/store/authStore', () => ({
  useAuthStore: Object.assign(
    (selector?: any) => {
      const state = {
        user: { id: 'admin-id', email: 'a@example.com', role: currentRole },
        isAuthenticated: true,
        isLoading: false,
        _hasHydrated: true,
        logout: vi.fn(),
      };
      return selector ? selector(state) : state;
    },
    {
      getState: vi.fn(() => ({
        user: { id: 'admin-id', email: 'a@example.com', role: currentRole },
        isAuthenticated: true,
        isLoading: false,
        _hasHydrated: true,
      })),
    },
  ),
}));

vi.mock('@/store/preferencesStore', () => ({
  usePreferencesStore: (selector?: any) => {
    const state = {
      preferences: { theme: 'system' },
      isLoaded: true,
      _hasHydrated: true,
    };
    return selector ? selector(state) : state;
  },
}));

vi.mock('@/lib/auth', () => ({
  authApi: {
    getAuthMethods: vi.fn().mockResolvedValue({
      local: true,
      oidc: false,
      registration: true,
      smtp: false,
      force2fa: false,
      demo: false,
    }),
  },
}));

vi.mock('@/lib/errors', () => ({
  getErrorMessage: (_error: any, fallback: string) => fallback,
}));

const mockGetWindowsChannel = vi.fn();
const mockSetWindowsEnabled = vi.fn();
vi.mock('@/lib/admin-notifications', () => ({
  adminNotificationsApi: {
    getWindowsChannel: (...args: any[]) => mockGetWindowsChannel(...args),
    setWindowsEnabled: (...args: any[]) => mockSetWindowsEnabled(...args),
  },
}));

const mockGetSmtpStatus = vi.fn();
vi.mock('@/lib/user-settings', () => ({
  userSettingsApi: {
    getSmtpStatus: (...args: any[]) => mockGetSmtpStatus(...args),
  },
}));

describe('AdminNotificationsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentRole = 'admin';
    mockGetSmtpStatus.mockResolvedValue({ configured: true });
    mockGetWindowsChannel.mockResolvedValue({ enabled: true });
  });

  it('lists every channel this deployment can offer, and no browser push', async () => {
    render(<AdminNotificationsPage />);

    expect(await screen.findByText('In-app notifications')).toBeInTheDocument();
    expect(screen.getByText('Email')).toBeInTheDocument();
    expect(screen.queryByText('Browser push')).not.toBeInTheDocument();
    expect(screen.getByText('Windows notifications')).toBeInTheDocument();
  });

  describe('the Windows notifications channel', () => {
    it('turns Windows notifications off for the instance, and back on', async () => {
      mockSetWindowsEnabled.mockResolvedValueOnce({ enabled: false });
      render(<AdminNotificationsPage />);

      const toggle = await screen.findByRole('switch', {
        name: 'Enable Windows notifications for this instance',
      });
      expect(toggle).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(toggle);
      await waitFor(() => expect(mockSetWindowsEnabled).toHaveBeenCalledWith(false));
      await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));

      mockSetWindowsEnabled.mockResolvedValueOnce({ enabled: true });
      fireEvent.click(toggle);
      await waitFor(() => expect(mockSetWindowsEnabled).toHaveBeenLastCalledWith(true));
      await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    });

    it('does not draw a switch it could not read as off', async () => {
      mockGetWindowsChannel.mockRejectedValue(new Error('down'));
      render(<AdminNotificationsPage />);

      expect(
        await screen.findByText('Monize could not read the Windows notifications setting.'),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('switch', {
          name: 'Enable Windows notifications for this instance',
        }),
      ).not.toBeInTheDocument();
    });
  });

  describe('the email channel state', () => {
    /**
     * Three states, and the pill used to draw two. `null` is "the status could
     * not be read", and rendering it as "Unavailable" contradicted the note
     * printed right beside it -- so the page asserted SMTP was not configured
     * while also saying it did not know.
     */
    it.each([
      [{ configured: true }, 'On'],
      [{ configured: false }, 'Unavailable'],
    ])('reads %o as %s', async (status, label) => {
      mockGetSmtpStatus.mockResolvedValue(status);

      render(<AdminNotificationsPage />);

      await waitFor(() => expect(screen.getByText('Email')).toBeInTheDocument());
      await waitFor(() =>
        expect(screen.getAllByText(label).length).toBeGreaterThan(0),
      );
      expect(screen.queryByText('Unknown')).not.toBeInTheDocument();
    });

    it('says it does not know when the status cannot be read', async () => {
      mockGetSmtpStatus.mockRejectedValue(new Error('down'));

      render(<AdminNotificationsPage />);

      await waitFor(() => expect(screen.getByText('Unknown')).toBeInTheDocument());
      // And not the verdict it does not have: "Unavailable" belongs to a read
      // that came back saying SMTP is not configured.
      expect(
        screen.queryByText('Email is not configured on this deployment.'),
      ).not.toBeInTheDocument();
    });
  });

  it('reports an unavailable mail-server status separately from SMTP being off', async () => {
    mockGetSmtpStatus.mockRejectedValue(new Error('boom'));

    render(<AdminNotificationsPage />);

    expect(
      await screen.findByText(/could not read the mail server status/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/No mail server is configured/i),
    ).not.toBeInTheDocument();
  });

  // The page configures the instance. Devices, test sends and preferences are
  // each account's own, and an administrator has no route to another person's.
  it('sends nothing and lists nobody: it points at each account instead', async () => {
    render(<AdminNotificationsPage />);

    await screen.findByText('In-app notifications');
    expect(
      screen.queryByRole('button', { name: /send test/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/belong to each account/i)).toBeInTheDocument();
  });

  it('sends a non-admin away instead of rendering', async () => {
    currentRole = 'user';

    render(<AdminNotificationsPage />);

    await waitFor(() =>
      expect(mockRouterPush).toHaveBeenCalledWith('/dashboard'),
    );
    expect(mockGetWindowsChannel).not.toHaveBeenCalled();
  });
});
