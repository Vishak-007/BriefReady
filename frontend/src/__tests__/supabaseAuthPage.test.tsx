// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';

const mockSignInWithEmail = vi.fn();
const mockSignUpWithEmail = vi.fn();
const mockResetPasswordForEmail = vi.fn();

vi.mock('../services/supabase', () => ({
  isSupabaseConfigured: true,
  signInWithEmail: (...args: unknown[]) => mockSignInWithEmail(...args),
  signUpWithEmail: (...args: unknown[]) => mockSignUpWithEmail(...args),
  resetPasswordForEmail: (...args: unknown[]) => mockResetPasswordForEmail(...args),
}));

import { SupabaseAuthPage } from '../components/SupabaseAuthPage';

describe('SupabaseAuthPage (Login, Sign Up, Password Reset)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('validates email and password before calling Supabase signInWithEmail', async () => {
    const onAuthenticated = vi.fn();
    render(<SupabaseAuthPage onAuthenticated={onAuthenticated} />);

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('Please enter a valid email address.');
    expect(mockSignInWithEmail).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'alex@studio.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('Please enter your password.');
    expect(mockSignInWithEmail).not.toHaveBeenCalled();
  });

  it('signs in with valid credentials and invokes onAuthenticated', async () => {
    const fakeUser = { id: 'u1', email: 'alex@studio.com' } as User;
    mockSignInWithEmail.mockResolvedValueOnce(fakeUser);
    const onAuthenticated = vi.fn();

    render(<SupabaseAuthPage onAuthenticated={onAuthenticated} />);

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'alex@studio.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'secret123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(mockSignInWithEmail).toHaveBeenCalledWith('alex@studio.com', 'secret123');
      expect(onAuthenticated).toHaveBeenCalledWith(fakeUser, 'signin');
    });
  });

  it('displays Supabase auth error when signInWithEmail fails', async () => {
    mockSignInWithEmail.mockRejectedValueOnce(new Error('Invalid login credentials'));
    render(<SupabaseAuthPage onAuthenticated={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'alex@studio.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'wrongpass' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect((await screen.findByRole('alert')).textContent).toContain('Invalid login credentials');
  });

  it('validates signup fields and handles both instant signup and email confirmation', async () => {
    const fakeUser = { id: 'u2', email: 'new@studio.com' } as User;
    mockSignUpWithEmail
      .mockResolvedValueOnce({ user: fakeUser, needsEmailConfirmation: true })
      .mockResolvedValueOnce({ user: fakeUser, needsEmailConfirmation: false });

    const onAuthenticated = vi.fn();
    render(<SupabaseAuthPage onAuthenticated={onAuthenticated} />);

    fireEvent.click(screen.getByRole('tab', { name: /create account/i }));
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('Please enter your full name.');

    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Shyam' } });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'new@studio.com' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('Password must be at least 6 characters.');

    // Case 1: needs email confirmation
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect((await screen.findByRole('status')).textContent).toContain('Check new@studio.com for a confirmation link');
    expect(onAuthenticated).not.toHaveBeenCalled();

    // Case 2: instant login when autoconfirm is enabled
    fireEvent.click(screen.getByRole('tab', { name: /create account/i }));
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Shyam' } });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'new@studio.com' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(onAuthenticated).toHaveBeenCalledWith(fakeUser, 'signup');
    });
  });

  it('toggles password visibility and triggers forgot password email', async () => {
    mockResetPasswordForEmail.mockResolvedValueOnce(undefined);
    render(<SupabaseAuthPage onAuthenticated={vi.fn()} />);

    const passwordInput = screen.getByLabelText(/^password$/i) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: /show password/i }));
    expect(passwordInput.type).toBe('text');

    fireEvent.click(screen.getByRole('button', { name: /hide password/i }));
    expect(passwordInput.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: /forgot password\?/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('Enter a valid email address first');

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'alex@studio.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /forgot password\?/i }));

    await waitFor(() => {
      expect(mockResetPasswordForEmail).toHaveBeenCalledWith('alex@studio.com');
    });
    expect((await screen.findByRole('status')).textContent).toContain('Password reset link sent to alex@studio.com');
  });

  it('triggers onQuickLogin without requiring credentials when Quick Login is clicked', () => {
    const onQuickLogin = vi.fn();
    render(<SupabaseAuthPage onAuthenticated={vi.fn()} onQuickLogin={onQuickLogin} />);

    fireEvent.click(screen.getByRole('button', { name: /quick login/i }));
    expect(onQuickLogin).toHaveBeenCalledTimes(1);
    expect(mockSignInWithEmail).not.toHaveBeenCalled();
  });
});
