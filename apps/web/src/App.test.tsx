import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { App } from './App';

vi.mock('./lib/api-client', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    ApiClient: {
      ...actual.ApiClient,
      getToken: vi.fn(() => null),
      setToken: vi.fn(),
      refresh: vi.fn(),
      onUnauthorized: vi.fn(() => () => {}),
    },
    api: {
      ...actual.api,
      login: vi.fn().mockRejectedValue(new Error('Offline demo')),
      logout: vi.fn().mockResolvedValue({}),
      me: vi.fn().mockRejectedValue(new Error('Offline demo')),
    },
  };
});

describe('App navigation & routes', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('renders Revision Diff and Dashboard routes cleanly from navigation', async () => {
    render(<App />);

    // Click Revision Diff in desktop nav
    fireEvent.click(screen.getByRole('button', { name: 'Revision Diff' }));
    expect(await screen.findByText(/Bill Revision Diff & Cloning/i)).toBeInTheDocument();

    // Click Dashboard in desktop nav
    fireEvent.click(screen.getAllByRole('button', { name: 'Dashboard' })[0]);
    expect(await screen.findByText(/HQ & Executive Billing Dashboard/i)).toBeInTheDocument();
  });
});
