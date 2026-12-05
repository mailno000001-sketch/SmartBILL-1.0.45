import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LockScreen from '@/components/smartbill/applock/LockScreen';
import { useAppLockStore } from '@/components/smartbill/useAppLockStore';
import {
  type AppLockConfig,
  APP_LOCK_STORAGE_KEY,
  LOCK_MIN_ITERATIONS,
  hashLockPassword,
  hashSecurityAnswer,
  writeLockConfig,
} from '@/services/appLock';

const PASSWORD = 'passw0rd';
const SALT = '0011223344556677';

async function makeConfig(overrides: Partial<AppLockConfig> = {}): Promise<AppLockConfig> {
  const { hash, salt } = await hashLockPassword(PASSWORD, SALT, LOCK_MIN_ITERATIONS);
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

function seedStore(config: AppLockConfig) {
  writeLockConfig(config);
  useAppLockStore.setState({ status: 'locked', config, lockoutRemainingMs: 0, verifying: false });
}

async function seedWithRecovery(): Promise<AppLockConfig> {
  const q1 = await hashSecurityAnswer('St. Xavier', 'salt-q1');
  const q2 = await hashSecurityAnswer('Honda Activa', 'salt-q2');
  const config = await makeConfig({
    recovery: {
      contact: { type: 'email', value: 'owner@example.com' },
      questions: [
        { id: 'q_first_school', question: 'What was the name of your first school?', answerHash: q1.answerHash, answerSalt: q1.answerSalt },
        { id: 'q_first_vehicle', question: 'What was the make of your first vehicle?', answerHash: q2.answerHash, answerSalt: q2.answerSalt },
      ],
    },
  });
  seedStore(config);
  return config;
}

beforeEach(() => {
  localStorage.removeItem(APP_LOCK_STORAGE_KEY);
});

describe('LockScreen — render', () => {
  it('shows the lock card with a password field and Unlock button', async () => {
    seedStore(await makeConfig());
    render(<LockScreen />);
    expect(screen.getByRole('heading', { name: /SmartBILL is locked/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    const unlock = screen.getByRole('button', { name: /Unlock/i });
    expect(unlock).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'anypass123' } });
    expect(unlock).toBeEnabled();
  });

  it('lists a data-stays-local hint (no recovery configured → no forgot link)', async () => {
    seedStore(await makeConfig());
    render(<LockScreen />);
    expect(screen.getByText(/Your data stays on this device/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Forgot password\?/i })).not.toBeInTheDocument();
  });
});

describe('LockScreen — unlock attempts', () => {
  it('rejects a wrong password with an inline error (no unlock)', async () => {
    seedStore(await makeConfig());
    render(<LockScreen />);
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrongpass1' } });
    fireEvent.click(screen.getByRole('button', { name: /Unlock/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Incorrect password/i));
    expect(useAppLockStore.getState().status).toBe('locked');
  });

  it('unlocks the store with the correct password', async () => {
    seedStore(await makeConfig());
    render(<LockScreen />);
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole('button', { name: /Unlock/i }));
    await waitFor(() => expect(useAppLockStore.getState().status).toBe('unlocked'));
  });

  it('escalates to a lockout after 5 consecutive wrong passwords', async () => {
    seedStore(await makeConfig());
    render(<LockScreen />);
    for (let i = 0; i < 5; i++) {
      fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'badpass123' } });
      fireEvent.click(screen.getByRole('button', { name: /^Unlock$/i }));
      await waitFor(() => expect(useAppLockStore.getState().config!.failedAttempts).toBe(i + 1));
    }
    expect(useAppLockStore.getState().config!.lockoutUntil).not.toBeNull();
    await waitFor(() =>
      expect(screen.getByText(/Too many failed attempts/i)).toBeInTheDocument(),
    );
    const result = await useAppLockStore.getState().attemptUnlock(PASSWORD);
    expect(result.ok).toBe(false);
    expect(result.lockoutSec ?? 0).toBeGreaterThan(0);
  });
});

describe('LockScreen — forgot password', () => {
  it('shows the masked contact + Send code step when recovery is configured', async () => {
    await seedWithRecovery();
    render(<LockScreen />);
    const forgot = screen.getByRole('button', { name: /Forgot password\?/i });
    expect(forgot).toBeInTheDocument();
    expect(screen.getByText(/o••••r@example\.com/i)).toBeInTheDocument();
    fireEvent.click(forgot);
    expect(screen.getByText(/Step 1 of 4/i)).toBeInTheDocument();
    expect(screen.getByText(/one-time code will be sent/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send code/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });
});

describe('LockScreen — integrityBlocked (fail-closed boot gate, v1.0.42 item 1.4)', () => {
  it('renders the blocking restore message with NO password form', () => {
    useAppLockStore.setState({ status: 'disabled', config: null, integrityBlocked: true });
    render(<LockScreen integrityBlocked />);
    expect(screen.getByRole('alertdialog', { name: /encrypted data without lock settings/i })).toBeInTheDocument();
    expect(screen.getByText(/Your data is encrypted, but the lock settings on this device are missing or damaged\./i)).toBeInTheDocument();
    expect(screen.getByText(/Restore from a backup, or restore the lock settings\./i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^password$/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^unlock$/i })).not.toBeInTheDocument();
  });

  it('reassures that writes are blocked (data preserved on disk)', () => {
    useAppLockStore.setState({ status: 'disabled', config: null, integrityBlocked: true });
    render(<LockScreen integrityBlocked />);
    expect(screen.getByText(/writes to your encrypted data are blocked/i)).toBeInTheDocument();
  });
});
