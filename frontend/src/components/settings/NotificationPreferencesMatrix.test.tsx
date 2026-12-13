import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/test/render';
import { NotificationPreferencesMatrix } from './NotificationPreferencesMatrix';

const list = vi.fn();
const update = vi.fn();
const windowsChannel = vi.fn();
vi.mock('@/lib/notification-preferences', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notification-preferences')>()),
  notificationPreferencesApi: {
    list: (...a: unknown[]) => list(...a),
    update: (...a: unknown[]) => update(...a),
    windowsChannel: (...a: unknown[]) => windowsChannel(...a),
  },
}));

describe('NotificationPreferencesMatrix', () => {
  const allChannels = { email: true, emailNotification: true, desktop: true };
  const windowsOnly = { email: false, emailNotification: false, desktop: true };

  beforeEach(() => {
    windowsChannel.mockReset().mockResolvedValue({ enabled: true });
    list.mockReset().mockResolvedValue([
      { category: 'PAYMENTS', email: true, emailNotification: false, desktop: true, throttleMinutes: 0, supportedChannels: allChannels },
      { category: 'BUDGETS', email: false, emailNotification: true, desktop: true, throttleMinutes: 15, supportedChannels: allChannels },
      { category: 'SYSTEM', email: false, emailNotification: false, desktop: true, throttleMinutes: 0, supportedChannels: windowsOnly },
    ]);
    update
      .mockReset()
      .mockResolvedValue({ category: 'PAYMENTS', email: false, emailNotification: false, throttleMinutes: 0 });
  });
  afterEach(() => {
    cleanup();
    delete window.__MONIZE_SHELL__;
    delete window.__MONIZE_SHELL_NOTIFICATIONS__;
  });

  async function renderMatrix(emailAvailable = true) {
    await act(async () => {
      render(<NotificationPreferencesMatrix emailAvailable={emailAvailable} />);
    });
    await act(async () => {}); // drain the mount fetch
  }

  function inDesktopApp() {
    window.__MONIZE_SHELL__ = { kind: 'electron', version: '1.0.0' };
    window.__MONIZE_SHELL_NOTIFICATIONS__ = { publish: vi.fn() };
  }

  it('renders every category with its supported channel switches and a cooldown select', async () => {
    await renderMatrix();
    expect(screen.getByText('Bills and scheduled')).toBeInTheDocument();
    expect(screen.getByText('Budgets')).toBeInTheDocument();
    expect(screen.getByText('System alerts')).toBeInTheDocument();
    // In-app is not a column: the bell shows everything and there is nothing to
    // choose.
    expect(screen.queryByText('In-app')).toBeNull();
    expect(screen.queryByText('Always shown in the bell')).toBeNull();
    // There is no browser push or UnifiedPush column.
    expect(screen.queryByText('Push')).toBeNull();
    expect(screen.queryByText('UnifiedPush')).toBeNull();
    // report + alert + Windows for the two full rows (6), Windows for SYSTEM
    // (1) = 7.
    expect(screen.getAllByRole('switch')).toHaveLength(7);
    // One cooldown select per row.
    expect(screen.getAllByRole('combobox')).toHaveLength(3);
  });

  it('renders SYSTEM as Windows-only, marking the two email cells not applicable', async () => {
    inDesktopApp();
    await renderMatrix();
    // Two email columns x SYSTEM row = two "not applicable" cells; the full rows
    // expose every channel, so no other cell is marked.
    expect(
      screen.getAllByText('Not applicable for this notification type'),
    ).toHaveLength(2);
    const switches = screen.getAllByRole('switch');
    expect(switches).toHaveLength(7);
    expect(switches[6]).not.toBeDisabled(); // SYSTEM Windows
    await act(async () => fireEvent.click(switches[6]));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('SYSTEM', { desktop: false }),
    );
  });

  it('renders the bank sync rows with no report email and the defaults the server sends', async () => {
    // What needs the user's action defaults to immediate email; what only
    // reports stays in the bell (docs/specs/bank-sync-notifications.md section
    // 2). The server resolves the defaults, so the grid just shows them.
    const bankSyncChannels = {
      email: false,
      emailNotification: true,
      desktop: true,
    };
    list.mockResolvedValue([
      { category: 'BANK_SYNC', email: true, emailNotification: true, throttleMinutes: 0, supportedChannels: bankSyncChannels },
      { category: 'BANK_SYNC_ACTIVITY', email: true, emailNotification: false, throttleMinutes: 0, supportedChannels: bankSyncChannels },
    ]);
    await renderMatrix();

    expect(screen.getByText('Bank connections')).toBeInTheDocument();
    expect(screen.getByText('Bank sync results')).toBeInTheDocument();
    // The report-email cell of each row is not a control.
    expect(
      screen.getAllByText('Not applicable for this notification type'),
    ).toHaveLength(2);
    // Immediate email and Windows for each row; a row without the Windows
    // field (an older backend) reads as on.
    const switches = screen.getAllByRole('switch');
    expect(switches).toHaveLength(4);
    expect(switches.map((control) => control.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
      'false',
      'true',
    ]);
    await act(async () => fireEvent.click(switches[0]));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('BANK_SYNC', { emailNotification: false }),
    );
  });

  it('renders the BONDS and AI_REVIEW rows with every channel', async () => {
    list.mockResolvedValue([
      { category: 'BONDS', email: true, emailNotification: true, throttleMinutes: 0, supportedChannels: allChannels },
      { category: 'AI_REVIEW', email: true, emailNotification: true, throttleMinutes: 0, supportedChannels: allChannels },
    ]);
    await renderMatrix();
    expect(screen.getByText('Bonds')).toBeInTheDocument();
    expect(screen.getByText('AI review proposals')).toBeInTheDocument();
    expect(screen.getAllByRole('switch')).toHaveLength(6);
    expect(screen.queryByText('Not applicable for this notification type')).toBeNull();
    await act(async () => fireEvent.click(screen.getAllByRole('switch')[1]));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('BONDS', { emailNotification: false }),
    );
  });

  describe('the Windows column', () => {
    beforeEach(() => {
      list.mockResolvedValue([
        { category: 'PAYMENTS', email: true, emailNotification: false, desktop: true, throttleMinutes: 0, supportedChannels: allChannels },
        { category: 'BUDGETS', email: true, emailNotification: false, desktop: false, throttleMinutes: 0, supportedChannels: allChannels },
      ]);
    });

    it('turns one category off and on inside the desktop app', async () => {
      inDesktopApp();
      await renderMatrix();

      const bills = screen.getByRole('switch', {
        name: 'Windows notifications for Bills and scheduled',
      });
      const budgets = screen.getByRole('switch', {
        name: 'Windows notifications for Budgets',
      });
      expect(bills).toHaveAttribute('aria-checked', 'true');
      expect(budgets).toHaveAttribute('aria-checked', 'false');
      expect(bills).not.toBeDisabled();

      await act(async () => fireEvent.click(bills));
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith('PAYMENTS', { desktop: false }),
      );
      await act(async () => fireEvent.click(budgets));
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith('BUDGETS', { desktop: true }),
      );
      expect(
        screen.queryByText('Windows notifications appear only in the Monize desktop app.'),
      ).not.toBeInTheDocument();
    });

    it('is not a live control outside the desktop app, and says why', async () => {
      await renderMatrix();
      expect(
        screen.getByRole('switch', { name: 'Windows notifications for Bills and scheduled' }),
      ).toBeDisabled();
      expect(
        screen.getByText('Windows notifications appear only in the Monize desktop app.'),
      ).toBeInTheDocument();
    });

    it('is not a live control while an administrator has it off, and says so', async () => {
      inDesktopApp();
      windowsChannel.mockResolvedValue({ enabled: false });
      await renderMatrix();
      expect(
        screen.getByRole('switch', { name: 'Windows notifications for Bills and scheduled' }),
      ).toBeDisabled();
      expect(
        screen.getByText(
          'An administrator has turned off Windows notifications, so this column cannot deliver.',
        ),
      ).toBeInTheDocument();
    });

    it('stays a live control when the instance switch cannot be read', async () => {
      inDesktopApp();
      windowsChannel.mockRejectedValue(new Error('502'));
      await renderMatrix();
      expect(
        screen.getByRole('switch', { name: 'Windows notifications for Bills and scheduled' }),
      ).not.toBeDisabled();
    });

    it('reads a row from an older backend, without the field, as on', async () => {
      inDesktopApp();
      list.mockResolvedValue([
        { category: 'PAYMENTS', email: true, emailNotification: false, throttleMinutes: 0, supportedChannels: allChannels },
      ]);
      await renderMatrix();
      expect(
        screen.getByRole('switch', { name: 'Windows notifications for Bills and scheduled' }),
      ).toHaveAttribute('aria-checked', 'true');
    });
  });

  // The column explanation lives on the column itself: a tooltip beside the
  // heading from `md` up, the same sentence once as a footnote below it (where
  // the grid has no column headings to hang a tooltip on).
  it('explains the cooldown on the column itself', async () => {
    await renderMatrix();
    const cooldown =
      'Skip an alert email when one from the same group was sent within this window.';
    // The heading's tooltip carries it as its accessible name...
    expect(screen.getByRole('button', { name: cooldown })).toBeInTheDocument();
    // ...and it appears exactly once as rendered text: the footnote a phone
    // gets instead, ONCE, not once per row.
    expect(screen.getAllByText(cooldown)).toHaveLength(1);
  });

  // The regression: the cooldown `<select>` sizes itself to its WIDEST OPTION
  // and its automatic minimum size is that width, so as a flex item it took
  // what it wanted and every bit of shrinking fell on the label beside it --
  // which, being `min-w-0`, collapsed and let "Cooldown" run underneath the
  // control. Capped and shrinkable, the two share the row.
  it('caps the cooldown control on a narrow window so its label keeps its space', async () => {
    await renderMatrix();
    for (const select of screen.getAllByRole('combobox')) {
      expect(select.className).toMatch(/\bmax-w-\[[\d.]+rem\]/);
      expect(select.className).toMatch(/\bmin-w-0\b/);
      // ...and neither applies from `md` up, where the column header carries
      // the label and the cell is its own grid track.
      expect(select.className).toMatch(/\bmd:max-w-none\b/);
    }
  });

  it('gates the email columns on email availability', async () => {
    await renderMatrix(false);
    // With email unavailable the report and alert switches are disabled.
    const switches = screen.getAllByRole('switch');
    expect(switches[0]).toBeDisabled(); // PAYMENTS report
    expect(switches[1]).toBeDisabled(); // PAYMENTS alert
    expect(
      screen.getByText('Turn on email notifications above to send these by email.'),
    ).toBeInTheDocument();
  });

  it('persists each channel toggle for its category', async () => {
    await renderMatrix();
    const switches = screen.getAllByRole('switch');
    await act(async () => fireEvent.click(switches[0])); // PAYMENTS report on -> off
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('PAYMENTS', { email: false }),
    );
    await act(async () => fireEvent.click(switches[1])); // PAYMENTS alert off -> on
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('PAYMENTS', { emailNotification: true }),
    );
  });

  it('enables the cooldown only where the alert email is on, and saves the window', async () => {
    await renderMatrix();
    const selects = screen.getAllByRole('combobox');
    // PAYMENTS has no alert email on -> cooldown disabled.
    expect(selects[0]).toBeDisabled();
    // BUDGETS has alert email on -> cooldown editable.
    expect(selects[1]).not.toBeDisabled();
    await act(async () =>
      fireEvent.change(selects[1], { target: { value: '60' } }),
    );
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('BUDGETS', { throttleMinutes: 60 }),
    );
  });

  it('reverts the toggle when the save fails', async () => {
    update.mockRejectedValue(new Error('boom'));
    await renderMatrix();
    const paymentsReport = screen.getAllByRole('switch')[0];
    expect(paymentsReport.getAttribute('aria-checked')).toBe('true');
    await act(async () => fireEvent.click(paymentsReport));
    await act(async () => {}); // drain the rejection handler
    await waitFor(() =>
      expect(paymentsReport.getAttribute('aria-checked')).toBe('true'),
    );
  });
});
