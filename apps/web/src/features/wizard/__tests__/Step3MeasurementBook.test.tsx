import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Step3MeasurementBook } from '../Step3MeasurementBook';
import { api } from '../../../lib/api-client';

vi.mock('../../../lib/api-client', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    api: {
      ...actual.api,
      postMeasurement: vi.fn(),
      patchMeasurement: vi.fn(),
    },
  };
});

const createMockDraft = () =>
  ({
    id: 'draft-1',
    selectedItems: [
      {
        boqItemId: 'boq-1',
        itemNo: '01',
        unit: 'm3',
        description: 'Excavation',
        contractRate: 1000,
        partRatePct: 100,
        previousCumulativeQty: 0,
        measurements: [],
      },
    ],
  }) as any;

describe('Step3MeasurementBook', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('adds measurement row and calls api.postMeasurement', async () => {
    const onChange = vi.fn();
    const saved = { id: 'meas-1', rowVersion: 1 };
    (api.postMeasurement as any).mockResolvedValue(saved);
    render(<Step3MeasurementBook draft={createMockDraft()} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Entry \(\+1\)/i }));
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
    const draftWithRow = createMockDraft();
    draftWithRow.selectedItems[0].measurements = [
      {
        id: 'meas-1',
        sign: 1,
        chainageOrLocation: 'CH 0+000',
        numberUnits: 1,
        length: 10,
        width: 2,
        heightOrDepth: 1,
        calculatedQty: 20,
        rowVersion: 1,
      },
    ];
    const onChange = vi.fn();
    const conflictError = new Error('409 Conflict');
    (api.patchMeasurement as any).mockRejectedValue(conflictError);
    render(<Step3MeasurementBook draft={draftWithRow} onChange={onChange} />);

    fireEvent.change(screen.getByDisplayValue('10'), { target: { value: '20' } });
    await waitFor(() => expect(screen.getByText(/Conflict detected \(409\)/i)).toBeInTheDocument());

    fireEvent.click(screen.getByText(/Dismiss/i));
    expect(screen.queryByText(/Conflict detected/i)).not.toBeInTheDocument();
  });
});
