import { describe, test, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { ApprovalQueueView } from '../ApprovalQueueView';
import { SplitPaneReviewModal } from '../SplitPaneReviewModal';
import { AuthProvider } from '../../../context/AuthContext';
import { api } from '../../../lib/api-client';

vi.mock('../../../lib/api-client', () => {
  const actual = vi.importActual('../../../lib/api-client');
  return {
    ...actual,
    api: {
      // No network calls needed for these components in tests
    },
  };
});

// Helper to render with AuthProvider and override the demo user via localStorage
const renderWithAuth = (ui: React.ReactElement, userId: string) => {
  // Set demo user in localStorage before rendering
  localStorage.setItem('epc_demo_user', JSON.stringify({
    id: userId,
    fullName: 'Test User',
    email: 'test@example.com',
    role: 'HQ_APPROVER',
    companyId: 'comp-001',
  }));
  return render(<AuthProvider>{ui}</AuthProvider>);
};

describe('ApprovalQueueView and SplitPaneReviewModal creator check', () => {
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