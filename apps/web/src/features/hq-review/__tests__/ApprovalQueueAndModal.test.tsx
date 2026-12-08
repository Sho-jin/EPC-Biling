import { describe, test, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { ApprovalQueueView } from '../ApprovalQueueView';
import { SplitPaneReviewModal } from '../SplitPaneReviewModal';
import { AuthProvider } from '../../../context/AuthContext';

vi.mock('../../../lib/api-client', async (importOriginal) => {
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
      getApprovalsQueue: vi.fn().mockResolvedValue([]),
      getComments: vi.fn().mockResolvedValue([]),
      postComment: vi.fn().mockResolvedValue({}),
    },
  };
});

const renderWithAuth = (ui: React.ReactElement, userId: string) => {
  localStorage.setItem(
    'epc_demo_user',
    JSON.stringify({
      id: userId,
      fullName: 'Test User',
      email: 'test@example.com',
      role: 'HQ_APPROVER',
      companyId: 'comp-001',
    })
  );
  return render(<AuthProvider>{ui}</AuthProvider>);
};

describe('ApprovalQueueView and SplitPaneReviewModal creator check', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.clearAllMocks();
  });

  test('Approve button disabled when current user is creator', async () => {
    const creatorId = 'user-creator-123';
    renderWithAuth(<ApprovalQueueView />, creatorId);
    const bill = {
      billId: 'test-bill',
      billNumber: 'RA/999',
      revisionNumber: 0,
      netPayableAmount: 1000,
      creatorId: creatorId,
      projectName: 'Proj',
      projectCode: 'P1',
      contractNo: 'C1',
      createdByName: 'Test Creator',
      submittedAt: new Date().toISOString(),
      ageingDays: 1,
    };
    renderWithAuth(<SplitPaneReviewModal bill={bill} onClose={() => {}} />, creatorId);
    const approveBtn = screen.getByRole('button', { name: /Approve RA Bill/i });
    expect(approveBtn).toBeDisabled();
    expect(approveBtn).toHaveAttribute('title', 'Creators cannot approve their own bill');
  });

  test('Approve button enabled when not creator', async () => {
    const userId = 'different-user-456';
    const bill = {
      billId: 'test-bill',
      billNumber: 'RA/999',
      revisionNumber: 0,
      netPayableAmount: 1000,
      creatorId: 'other-creator-999',
      projectName: 'Proj',
      projectCode: 'P1',
      contractNo: 'C1',
      createdByName: 'Other Creator',
      submittedAt: new Date().toISOString(),
      ageingDays: 1,
    };
    renderWithAuth(<SplitPaneReviewModal bill={bill} onClose={() => {}} />, userId);
    const approveBtn = screen.getByRole('button', { name: /Approve RA Bill/i });
    expect(approveBtn).not.toBeDisabled();
  });
});
