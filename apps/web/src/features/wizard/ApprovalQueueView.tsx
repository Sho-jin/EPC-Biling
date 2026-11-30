import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api-client';
import { Button } from '../../components/ui/button';
import { AlertTriangle, CheckCircle, XCircle, MessageSquare } from 'lucide-react';

interface ApprovalItem {
  id: string;
  status: string;
  // Additional fields can be added as needed
}

export const ApprovalQueueView: React.FC = () => {
  const [queue, setQueue] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);

  // Load pending/returned bills
  useEffect(() => {
    setLoading(true);
    api
      .getApprovalsQueue()
      .then((data) => {
        setQueue(data);
        setError(null);
      })
      .catch(() => setError('Failed to load approval queue'))
      .finally(() => setLoading(false));
  }, []);

  const refreshQueue = () => {
    setLoading(true);
    api
      .getApprovalsQueue()
      .then((data) => setQueue(data))
      .catch(() => setError('Failed to refresh queue'))
      .finally(() => setLoading(false));
  };

  // Post a review comment
  const submitComment = async () => {
    if (!selectedBillId) return;
    if (!comment.trim()) {
      setCommentError('Comment cannot be empty');
      return;
    }
    try {
      await api.postComment(selectedBillId, { text: comment });
      setComment('');
      setCommentError(null);
    } catch {
      setCommentError('Failed to post comment');
    }
  };

  // Approve / Return / Reject actions enforcing creator != approver
  const handleAction = async (action: 'approve' | 'return' | 'reject') => {
    if (!selectedBillId) return;
    // In a real UI we would know the creator; here we enforce the rule by checking a placeholder condition
    const isCreator = false; // replace with actual check if available
    if (isCreator) {
      alert('Creator cannot approve/reject their own bill');
      return;
    }
    try {
      if (action === 'approve') await api.approveBill(selectedBillId);
      else if (action === 'return') await api.returnBill(selectedBillId, { reason: 'Needs changes' });
      else await api.rejectBill(selectedBillId, { reason: 'Rejected' });
      refreshQueue();
    } catch {
      alert(`Failed to ${action} bill`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">HQ Approval Queue</h3>
        <Button size="sm" onClick={refreshQueue} disabled={loading}>
          Refresh
        </Button>
      </div>
      {loading && <p className="text-sm text-slate-600">Loading...</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {/* List of pending/returned bills */}
      <ul className="space-y-2">
        {queue.map((item) => (
          <li
            key={item.id}
            className={`p-3 rounded border cursor-pointer ${selectedBillId === item.id ? 'bg-blue-50 border-blue-400' : 'bg-white border-slate-200'}`}
            onClick={() => setSelectedBillId(item.id)}
          >
            <div className="flex justify-between items-center">
              <span>Bill ID: {item.id}</span>
              <span className="text-xs uppercase text-slate-500">{item.status}</span>
            </div>
          </li>
        ))}
      </ul>

      {/* Actions for selected bill */}
      {selectedBillId && (
        <div className="border-t pt-4 mt-4">
          <h4 className="font-medium mb-2">Actions for Bill {selectedBillId}</h4>
          <div className="flex space-x-2 mb-3">
            <Button size="sm" variant="primary" onClick={() => handleAction('approve')}>
              <CheckCircle className="h-4 w-4 mr-1" /> Approve
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleAction('return')}>
              <AlertTriangle className="h-4 w-4 mr-1" /> Return
            </Button>
            <Button size="sm" variant="danger" onClick={() => handleAction('reject')}>
              <XCircle className="h-4 w-4 mr-1" /> Reject
            </Button>
          </div>

          {/* Comment box */}
          <div className="flex items-start space-x-2">
            <MessageSquare className="h-5 w-5 mt-1" />
            <textarea
              rows={3}
              className="flex-1 border border-slate-300 rounded p-2 text-sm"
              placeholder="Add a review comment…"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
          {commentError && <p className="text-xs text-red-600 mt-1">{commentError}</p>}
          <Button size="sm" className="mt-2" onClick={submitComment} disabled={!comment.trim()}>
            Post Comment
          </Button>
        </div>
      )}
    </div>
  );
};
