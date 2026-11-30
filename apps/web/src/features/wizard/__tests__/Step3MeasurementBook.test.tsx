import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Step3MeasurementBook } from '../Step3MeasurementBook';
import { api } from '../../../lib/api-client';

// Mock the api client
vi.mock('../../../lib/api-client', () => {
  const actual = vi.importActual('../../../lib/api-client');
  return {
    ...actual,
    api: {
      postMeasurement: vi.fn(),
      patchMeasurement: vi.fn(),
    },
  };
});

const mockDraft = {
  id: 'draft-1',
  selectedItems: [
    {
      boqItemId: 'boq-1',
      itemNo: '01',
      unit: 'm3',
      description: 'Excavation',
      contractRate: 1000,
      partRatePct: 100,
      measurements: [],
    },
  ],
} as any;

const onChange = vi.fn();

describe('Step3MeasurementBook', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('adds measurement row and calls api.postMeasurement', async () => {
    const saved = { id: 'meas-1', rowVersion: 1 };
    (api.postMeasurement as jest.Mock).mockResolvedValue(saved);
    render(<Step3MeasurementBook draft={mockDraft} onChange={onChange} />);
    fireEvent.click(screen.getByText(/Add Entry \+1/i));
    await waitFor(() => expect(api.postMeasurement).toHaveBeenCalled());
    expect(onChange).toHaveBeenCalledWith({
      selectedItems: [
        expect.objectContaining({
          measurements: [expect.objectContaining({ id: 'meas-1', rowVersion: 1 })],
        }),
      ],
    });
  });

  test('handles 409 conflict on patch and shows error', async () => {
    // Setup a measurement first
    const saved = { id: 'meas-1', rowVersion: 1 };
    (api.postMeasurement as jest.Mock).mockResolvedValue(saved);
    render(<Step3MeasurementBook draft={mockDraft} onChange={onChange} />);
    fireEvent.click(screen.getByText(/Add Entry \+1/i));
    await waitFor(() => expect(api.postMeasurement).toHaveBeenCalled());
    // Simulate conflict on patch
    const conflictError = new Error('409 Conflict');
    (api.patchMeasurement as jest.Mock).mockRejectedValue(conflictError);
    // Edit the measurement row (change length)
    fireEvent.change(screen.getByDisplayValue('10'), { target: { value: '20' } });
    await waitFor(() => expect(screen.getByText(/Conflict detected \(409\)/i)).toBeInTheDocument());
    // Dismiss button clears the error
    fireEvent.click(screen.getByText(/Dismiss/i));
    expect(screen.queryByText(/Conflict detected/i)).not.toBeInTheDocument();
  });
});
