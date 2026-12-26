import { act, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { fakeApi, open, person } from './fake';

afterEach(() => vi.useRealTimers());
it('signs staff out after 20 quiet minutes, but not while the page is in use', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const calls = fakeApi({ 'POST /v1/auth/logout': {} }, person('SYSTEM_ADMIN')); open('/account');
  await screen.findByRole('heading', { name: 'Account' });
  await act(async () => { dispatchEvent(new Event('keydown')); });
  await act(() => vi.advanceTimersByTimeAsync(15 * 60_000)); await act(async () => { dispatchEvent(new Event('keydown')); });
  await act(() => vi.advanceTimersByTimeAsync(15 * 60_000)); expect(calls.some((c) => c.path === '/v1/auth/logout')).toBe(false);
  await act(() => vi.advanceTimersByTimeAsync(6 * 60_000)); expect(calls.some((c) => c.path === '/v1/auth/logout')).toBe(true);
  vi.useRealTimers(); expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
});
