import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import SecurityTab from '@/components/smartbill/panels/settings/SecurityTab';
import { useAppLockStore } from '@/components/smartbill/useAppLockStore';
import {
  type AppLockConfig,
  APP_LOCK_STORAGE_KEY,
  LOCK_MIN_ITERATIONS,
  hashLockPassword,
  hashSecurityAnswer,
  readLockConfig,
  writeLockConfig,
} from '@/services/appLock';

const PASSWORD = 'passw0rd';

async function makeConfig(overrides: Partial<AppLockConfig> = {}): Promise<AppLockConfig> {
  const { hash, salt } = await hashLockPassword(PASSWORD, '0011223344556677', LOCK_MIN_ITERATIONS);
  return {
    version: 1,
    enabled: true,
    passwordHash: hash,
    passwordSalt: salt,
    iterations: LOCK_MIN_ITERATIONS,
    autoLockMinutes: 0,
    failedAttempts: 0,
    lockoutUntil: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

async function seedEnabled(withRecovery = false): Promise<AppLockConfig> {
  let config = await makeConfig();
  if (withRecovery) {
    const q1 = await hashSecurityAnswer('St. Xavier', 'salt-q1');
    const q2 = await hashSecurityAnswer('Honda Activa', 'salt-q2');
    config = {
      ...config,
      recovery: {
        contact: { type: 'email', value: 'owner@example.com' },
        questions: [
          { id: 'q_first_school', question: 'What was the name of your first school?', answerHash: q1.answerHash, answerSalt: q1.answerSalt },
          { id: 'q_first_vehicle', question: 'What was the make of your first vehicle?', answerHash: q2.answerHash, answerSalt: q2.answerSalt },
        ],
      },
    };
  }
  writeLockConfig(config);
  useAppLockStore.setState({ status: 'unlocked', config, lockoutRemainingMs: 0, verifying: false });
  return config;
}

function makeProps() {
  return {
    showToast: vi.fn(),
    confirmAction: vi.fn(),
    logAction: vi.fn(),
  };
}

beforeEach(() => {
  localStorage.removeItem(APP_LOCK_STORAGE_KEY);
  useAppLockStore.setState({ status: 'disabled', config: null, lockoutRemainingMs: 0, verifying: false });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, deliveryMode: 'simulated' }) }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('SecurityTab — lock disabled', () => {
  it('renders the App Lock card with an Off badge and the enable button', () => {
    render(<SecurityTab {...makeProps()} />);
    expect(screen.getByRole('heading', { name: /^App Lock/ })).toBeInTheDocument();
    expect(screen.getByText('Off')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enable App Lock/i })).toBeInTheDocument();
  });

  it('says the recovery card needs the lock enabled', () => {
    render(<SecurityTab {...makeProps()} />);
    expect(screen.getByText(/Enable App Lock first/i)).toBeInTheDocument();
  });
});

describe('SecurityTab — enable flow', () => {
  it('opens the wizard and enables the lock without recovery', async () => {
    const props = makeProps();
    render(<SecurityTab {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Enable App Lock/i }));
    expect(await screen.findByLabelText('App password')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('App password'), { target: { value: 'passw0rd' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different1' } });
    fireEvent.click(screen.getByRole('button', { name: /Enable lock/i }));
    expect(await screen.findByText(/The passwords do not match/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'passw0rd' } });
    fireEvent.click(screen.getByRole('button', { name: /Enable lock/i }));

    await waitFor(() => expect(useAppLockStore.getState().status).toBe('unlocked'));
    expect(useAppLockStore.getState().config?.enabled).toBe(true);
    expect(JSON.stringify(readLockConfig())).not.toContain('passw0rd');
    await expect(useAppLockStore.getState().config).toBeTruthy();
    expect(props.logAction).toHaveBeenCalledWith('CREATE', 'AppLock', 'app-lock', 'App Lock', 'enabled without recovery');
    await waitFor(() => expect(props.showToast).toHaveBeenCalledWith(expect.stringMatching(/App Lock enabled/i), 'success'));
    expect(screen.queryByLabelText('App password')).not.toBeInTheDocument();
  });

  it('enables the lock WITH recovery (contact + 2 questions hashed)', async () => {
    render(<SecurityTab {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Enable App Lock/i }));
    fireEvent.change(await screen.findByLabelText('App password'), { target: { value: 'passw0rd' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'passw0rd' } });
    fireEvent.change(screen.getByLabelText('Recovery email address'), { target: { value: 'owner@example.com' } });
    fireEvent.change(screen.getByLabelText('Answer to the first security question'), { target: { value: 'St. Xavier' } });
    fireEvent.change(screen.getByLabelText('Answer to the second security question'), { target: { value: 'Honda Activa' } });
    fireEvent.click(screen.getByRole('button', { name: /Enable lock/i }));

    await waitFor(() => expect(useAppLockStore.getState().config?.recovery).toBeTruthy());
    const recovery = useAppLockStore.getState().config!.recovery!;
    expect(recovery.contact).toEqual({ type: 'email', value: 'owner@example.com' });
    expect(recovery.questions).toHaveLength(2);
    expect(JSON.stringify(recovery)).not.toContain('St. Xavier');
    expect(JSON.stringify(recovery)).not.toContain('Honda Activa');
  });
});

describe('SecurityTab — lock enabled', () => {
  it('shows the controls + recovery card with the warning when recovery is missing', async () => {
    await seedEnabled(false);
    render(<SecurityTab {...makeProps()} />);
    expect(screen.getByText('Enabled')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lock now/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Change password/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Disable$/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Auto-lock when idle:')).toBeInTheDocument();
    expect(screen.getByText('Not set up')).toBeInTheDocument();
    expect(screen.getByText(/No recovery configured/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Set up recovery/i })).toBeInTheDocument();
  });

  it('lock now flips the store to locked', async () => {
    await seedEnabled(false);
    render(<SecurityTab {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Lock now/i }));
    expect(useAppLockStore.getState().status).toBe('locked');
  });

  it('updates the auto-lock idle preference via the select', async () => {
    await seedEnabled(false);
    const props = makeProps();
    render(<SecurityTab {...props} />);
    fireEvent.click(screen.getByLabelText('Auto-lock when idle:'));
    const option = await screen.findByRole('option', { name: /After 15 minutes/i });
    fireEvent.click(option);
    await waitFor(() => expect(useAppLockStore.getState().config?.autoLockMinutes).toBe(15));
    expect(readLockConfig()?.autoLockMinutes).toBe(15);
    expect(props.logAction).toHaveBeenCalledWith('UPDATE', 'AppLock', 'app-lock', 'App Lock', 'auto-lock After 15 minutes');
  });

  it('shows the masked contact + question count + delivery mode when recovery is set', async () => {
    await seedEnabled(true);
    render(<SecurityTab {...makeProps()} />);
    expect(screen.getByText('Configured')).toBeInTheDocument();
    expect(screen.getByText('o••••r@example.com')).toBeInTheDocument();
    expect(screen.getByText('2 configured')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Demo delivery (no provider configured)')).toBeInTheDocument());
  });

  it('disables the lock after re-entering the current password', async () => {
    await seedEnabled(false);
    const props = makeProps();
    render(<SecurityTab {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /^Disable$/i }));
    fireEvent.change(await screen.findByLabelText('Current password'), { target: { value: 'wrongpass1' } });
    fireEvent.click(screen.getByRole('button', { name: /Disable lock/i }));
    expect(await screen.findByText(/Incorrect password/i)).toBeInTheDocument();
    expect(useAppLockStore.getState().status).not.toBe('disabled');

    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole('button', { name: /Disable lock/i }));
    await waitFor(() => expect(useAppLockStore.getState().status).toBe('disabled'));
    expect(readLockConfig()).toBeNull();
    expect(props.logAction).toHaveBeenCalledWith('DELETE', 'AppLock', 'app-lock', 'App Lock', 'disabled');
  });

  it('changes the password (old stops verifying, new works)', async () => {
    await seedEnabled(false);
    const props = makeProps();
    render(<SecurityTab {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Change password/i }));
    fireEvent.change(await screen.findByLabelText('Current password'), { target: { value: PASSWORD } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'newpass99' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'newpass99' } });
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^Change password$/ }));
    await waitFor(() => expect(props.showToast).toHaveBeenCalledWith('App password changed.', 'success'));
    const { verifyLockPassword } = await import('@/services/appLock');
    const config = readLockConfig()!;
    await expect(verifyLockPassword(config, 'passw0rd')).resolves.toBe(false);
    await expect(verifyLockPassword(config, 'newpass99')).resolves.toBe(true);
  });

  it('updates recovery settings from the recovery modal (password-gated)', async () => {
    await seedEnabled(false);
    const props = makeProps();
    render(<SecurityTab {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Set up recovery/i }));
    fireEvent.change(await screen.findByLabelText('Current app password'), { target: { value: PASSWORD } });
    fireEvent.change(screen.getByLabelText('Recovery email address'), { target: { value: 'owner@example.com' } });
    fireEvent.change(screen.getByLabelText('Answer to the first security question'), { target: { value: 'Jaipur' } });
    fireEvent.change(screen.getByLabelText('Answer to the second security question'), { target: { value: 'Blue Book' } });
    fireEvent.click(screen.getByRole('button', { name: /Save recovery settings/i }));
    await waitFor(() =>
      expect(useAppLockStore.getState().config?.recovery?.contact.value).toBe('owner@example.com'),
    );
    const recovery = useAppLockStore.getState().config!.recovery!;
    expect(recovery.questions).toHaveLength(2);
    expect(JSON.stringify(recovery)).not.toContain('Jaipur');
    expect(props.logAction).toHaveBeenCalledWith('UPDATE', 'AppLock', 'app-lock', 'App Lock', 'recovery settings updated');
  });
});
