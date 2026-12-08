import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Step4DocumentsEvidence } from '../Step4DocumentsEvidence';
import { api } from '../../../lib/api-client';

vi.mock('../../../lib/api-client', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    ApiClient: {
      ...actual.ApiClient,
      getToken: vi.fn(() => 'dummy-token'),
    },
    api: {
      ...actual.api,
      postDocument: vi.fn(),
    },
  };
});

const mockDraft = {
  id: 'draft-1',
  documents: [],
} as any;

const attachFile = (input: HTMLInputElement, file: File) => {
  Object.defineProperty(input, 'files', {
    value: [file],
    configurable: true,
  });
  fireEvent.change(input, { target: { files: [file] } });
};

describe('Step4DocumentsEvidence', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('uploads a file with Idempotency-Key and marks SYNCED on success', async () => {
    const onChange = vi.fn();
    (api.postDocument as any).mockResolvedValue({});
    render(<Step4DocumentsEvidence draft={mockDraft} onChange={onChange} />);

    const file = new File(['%PDF-1.7'], 'mb-sheet.pdf', { type: 'application/pdf' });
    const fileInput = screen.getByTestId('file-input') as HTMLInputElement;
    attachFile(fileInput, file);

    await waitFor(() => expect(api.postDocument).toHaveBeenCalled());
    const callArgs = (api.postDocument as any).mock.calls[0];
    expect(typeof callArgs[2]).toBe('string');
    expect(callArgs[2]).toContain('doc-');

    expect(onChange).toHaveBeenLastCalledWith({
      documents: [expect.objectContaining({ syncStatus: 'SYNCED' })],
    });
  });

  test('marks SYNC_FAILED on upload error and retry succeeds', async () => {
    const onChange = vi.fn();
    (api.postDocument as any).mockRejectedValueOnce(new Error('Network'));
    const { rerender } = render(<Step4DocumentsEvidence draft={mockDraft} onChange={onChange} />);

    const file = new File(['%PDF-1.7'], 'test.pdf', { type: 'application/pdf' });
    const fileInput = screen.getByTestId('file-input') as HTMLInputElement;
    attachFile(fileInput, file);

    await waitFor(() => expect(api.postDocument).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith({
        documents: [expect.objectContaining({ syncStatus: 'SYNC_FAILED' })],
      })
    );

    const failedDocs = onChange.mock.calls.at(-1)?.[0].documents;
    rerender(<Step4DocumentsEvidence draft={{ ...mockDraft, documents: failedDocs }} onChange={onChange} />);

    (api.postDocument as any).mockResolvedValueOnce({});
    const retryBtn = await screen.findByText('Retry');
    fireEvent.click(retryBtn);

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith({
        documents: [expect.objectContaining({ syncStatus: 'SYNCED' })],
      })
    );
  });
});
