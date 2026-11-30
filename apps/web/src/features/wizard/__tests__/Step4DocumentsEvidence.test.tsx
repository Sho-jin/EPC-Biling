import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Step4DocumentsEvidence } from '../Step4DocumentsEvidence';
import { api } from '../../../lib/api-client';

vi.mock('../../../lib/api-client', () => {
  const actual = vi.importActual('../../../lib/api-client');
  return {
    ...actual,
    api: {
      postDocument: vi.fn(),
    },
  };
});

const mockDraft = {
  id: 'draft-1',
  documents: [],
} as any;

const onChange = vi.fn();

describe('Step4DocumentsEvidence', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('uploads a file and marks SYNCED on success', async () => {
    (api.postDocument as jest.Mock).mockResolvedValue({});
    render(<Step4DocumentsEvidence draft={mockDraft} onChange={onChange} />);

    // Simulate file selection
    const file = new File(['content'], 'test.png', { type: 'image/png' });
    const input = screen.getByLabelText(/upload/i) || screen.getByTestId('file-input');
    // The hidden input has no label, target it directly by role
    const fileInput = screen.getByRole('textbox', { hidden: true }) || screen.getByTestId('file-input');
    // Instead, query the hidden input by its type
    const hiddenInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(hiddenInput, 'files', { value: [file] });
    fireEvent.change(hiddenInput);

    await waitFor(() => expect(api.postDocument).toHaveBeenCalled());
    // onChange should be called with a document having SYNCED status
    expect(onChange).toHaveBeenCalledWith({
      documents: [expect.objectContaining({ syncStatus: 'SYNCED' })],
    });
  });

  test('marks SYNC_FAILED on upload error and retry succeeds', async () => {
    (api.postDocument as jest.Mock).mockRejectedValue(new Error('Network'));
    render(<Step4DocumentsEvidence draft={mockDraft} onChange={onChange} />);
    const file = new File(['content'], 'test.pdf', { type: 'application/pdf' });
    const hiddenInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(hiddenInput, 'files', { value: [file] });
    fireEvent.change(hiddenInput);

    await waitFor(() => expect(api.postDocument).toHaveBeenCalled());
    expect(onChange).toHaveBeenCalledWith({
      documents: [expect.objectContaining({ syncStatus: 'SYNC_FAILED' })],
    });

    // Prepare retry mock success
    (api.postDocument as jest.Mock).mockResolvedValue({});
    const retryBtn = await screen.findByText('Retry');
    fireEvent.click(retryBtn);
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({
      documents: [expect.objectContaining({ syncStatus: 'SYNCED' })],
    }));
  });
});
