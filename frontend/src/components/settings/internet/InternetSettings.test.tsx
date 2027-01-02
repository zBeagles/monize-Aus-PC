import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/render';
import { InternetSettings } from './InternetSettings';
import { userSettingsApi } from '@/lib/user-settings';
import { emailReceiptsApi } from '@/lib/email-receipts-api';
import { usePreferencesStore } from '@/store/preferencesStore';
import type { UserPreferences } from '@/types/auth';

vi.mock('@/lib/user-settings', () => ({ userSettingsApi: { updatePreferences: vi.fn() } }));
vi.mock('@/lib/email-receipts-api', () => ({
  emailReceiptsApi: { mailbox: { get: vi.fn(), updateSettings: vi.fn() } },
}));
const availability = { resolved: true, failed: false, available: true };
vi.mock('@/hooks/useContactLookupAvailable', () => ({
  useContactLookupAvailable: () => availability,
}));

const prefs = (over: Partial<UserPreferences>) =>
  ({
    internetAccessEnabled: false,
    allowExternalLookups: true,
    payeeContactLookupEnabled: true,
    ...over,
  }) as UserPreferences;

const MAILBOX = 'Read the receipt mailbox automatically';

function renderWith(preferences: UserPreferences) {
  usePreferencesStore.setState({ preferences });
  const onUpdated = vi.fn();
  const view = render(
    <InternetSettings preferences={preferences} onPreferencesUpdated={onUpdated} />,
  );
  return { ...view, onUpdated };
}

describe('InternetSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(availability, { resolved: true, failed: false, available: true });
    vi.mocked(emailReceiptsApi.mailbox.get).mockResolvedValue({ id: 'm1', enabled: true } as never);
  });

  it('holds every internet toggle, all off and locked while the master is off', async () => {
    renderWith(prefs({}));
    await screen.findByRole('switch', { name: MAILBOX });

    const [master, ...features] = screen.getAllByRole('switch');
    expect(master).toBeEnabled();
    expect(features).toHaveLength(3);
    for (const toggle of features) {
      expect(toggle).toHaveAttribute('aria-checked', 'false');
      expect(toggle).toBeDisabled();
    }
  });

  it('reads the mailbox switch again after the master changes', async () => {
    const updated = prefs({ internetAccessEnabled: true, allowExternalLookups: false });
    vi.mocked(userSettingsApi.updatePreferences).mockResolvedValue(updated);
    const { onUpdated } = renderWith(prefs({}));
    await screen.findByRole('switch', { name: MAILBOX });

    fireEvent.click(screen.getByRole('switch', { name: 'Allow internet access' }));

    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated));
    await waitFor(() => expect(emailReceiptsApi.mailbox.get).toHaveBeenCalledTimes(2));
  });

  it('switches mailbox reading while the master is on', async () => {
    vi.mocked(emailReceiptsApi.mailbox.updateSettings).mockResolvedValue({ id: 'm1', enabled: false } as never);
    renderWith(prefs({ internetAccessEnabled: true }));

    fireEvent.click(await screen.findByRole('switch', { name: MAILBOX }));

    await waitFor(() =>
      expect(emailReceiptsApi.mailbox.updateSettings).toHaveBeenCalledWith({ enabled: false }),
    );
  });

  it('says that the mailbox switch controls only the automatic reading', async () => {
    renderWith(prefs({ internetAccessEnabled: true }));
    await screen.findByRole('switch', { name: MAILBOX });

    const help = screen.getByRole('button', { name: /^Controls only the automatic reading/ });
    expect(help).toHaveAccessibleName(/reads the mailbox every 15 minutes/);
    expect(help).toHaveAccessibleName(/Poll now reads it whether this is on or off/);
  });

  it('does not ask for a lookup source when the status read failed', async () => {
    Object.assign(availability, { failed: true, available: false });
    renderWith(prefs({ internetAccessEnabled: true }));

    expect(screen.getByRole('switch', { name: 'Enable automatic payee contact lookup' })).toBeEnabled();
    expect(screen.queryByText(/Switch on a source/)).not.toBeInTheDocument();
    await screen.findByRole('switch', { name: MAILBOX });
  });
});
