// API client with token expiry, auto-refresh, centralized 401 handling, and typed helpers
export interface ApiError {
  message: string;
  statusCode?: number;
}

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? '/api/v1' : 'https://epc-biling.onrender.com/api/v1');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value?: string | null): boolean {
  return Boolean(value && UUID_REGEX.test(value));
}

export interface LoginResponse {
  tokens: { accessToken: string; expiresIn?: number };
  user: any;
}
export interface RefreshResponse { accessToken: string; expiresIn?: number; csrfToken: string; }
export interface MeResponse { user: any; }
export interface Project { id: string; name: string; projectCode?: string; }
export interface Contract { id: string; name: string; contractNo?: string; title?: string; }
export interface BoqItem {
  boqItemId: string; itemNo: string; description: string; unit: string;
  contractRate: number; contractQty: number; previousCumulativeQty: number; category: string;
}
export interface Measurement { id: string; rowVersion: number; calculatedQty: number; }
export interface DocumentMeta {
  id: string;
  bill_id?: string;
  bill_revision_id?: string | null;
  document_type?: string;
  file_name?: string;
  file_size?: number;
  mime_type?: string;
  storage_key?: string;
  verification_status?: string;
  uploaded_by?: string;
  created_at?: string;
  filename?: string;
  storageKey?: string;
}
export interface BillSubmitResponse { bill: any; calculationSnapshot?: any; }
export interface ApprovalItem { id: string; status: string; [key: string]: any; }
export interface DashboardData {
  totalBills?: number; pendingApprovals?: number; overdueBills?: number; approvedBills?: number;
  returnedBills?: number; totalCertifiedPayable?: string | number; totalPaid?: string | number;
  outstandingReceivable?: string | number; ageingBuckets?: Record<string, number>;
  recentBills?: any[]; [key: string]: any;
}


export interface NotificationItem {
  id: string;
  event_type: string;
  title: string;
  message: string;
  entity_type?: string | null;
  entity_id?: string | null;
  project_id?: string | null;
  action_url?: string | null;
  read_at?: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  limit: number;
  offset: number;
}

export class ApiClient {
  private static token: string | null = localStorage.getItem('epc_access_token');
  private static csrfToken: string | null = localStorage.getItem('epc_csrf_token');
  private static expiryTimestamp: number | null = null;
  private static refreshTimerId: ReturnType<typeof setTimeout> | null = null;
  private static unauthorizedListeners = new Set<() => void>();

  public static onUnauthorized(listener: () => void): () => void {
    this.unauthorizedListeners.add(listener);
    return () => this.unauthorizedListeners.delete(listener);
  }

  public static setToken(token: string | null, expiresIn?: number) {
    this.token = token;
    if (token) localStorage.setItem('epc_access_token', token);
    else localStorage.removeItem('epc_access_token');
    if (expiresIn) {
      this.expiryTimestamp = Date.now() + expiresIn * 1000;
      this.scheduleRefresh();
    } else {
      this.clearRefreshTimer();
      this.expiryTimestamp = null;
    }
  }

  public static getToken(): string | null { return this.token; }
  public static setCsrfToken(token: string | null) {
    this.csrfToken = token;
    if (token) localStorage.setItem('epc_csrf_token', token);
    else localStorage.removeItem('epc_csrf_token');
  }
  private static clearRefreshTimer() {
    if (this.refreshTimerId) { clearTimeout(this.refreshTimerId); this.refreshTimerId = null; }
  }
  private static scheduleRefresh() {
    this.clearRefreshTimer();
    if (!this.expiryTimestamp) return;
    const msUntilRefresh = this.expiryTimestamp - Date.now() - 60_000;
    if (msUntilRefresh <= 0) return;
    this.refreshTimerId = setTimeout(async () => {
      try { await ApiClient.refresh(); } catch { ApiClient.handleUnauthenticated(); }
    }, msUntilRefresh);
  }
  private static handleUnauthenticated() {
    this.setToken(null);
    this.setCsrfToken(null);
    this.clearRefreshTimer();
    this.unauthorizedListeners.forEach((cb) => cb());
  }

  public static async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = { ...(options.headers as Record<string, string>) };
    if (this.token && !headers['Authorization']) headers['Authorization'] = `Bearer ${this.token}`;
    if (!(options.body instanceof FormData) && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

    const method = (options.method || 'GET').toUpperCase();
    if (method === 'POST' && (endpoint === '/auth/refresh' || endpoint === '/auth/logout')) {
      if (this.csrfToken) headers['X-CSRF-Token'] = this.csrfToken;
    }
    const url = endpoint.startsWith('http') ? endpoint : `${API_BASE}${endpoint}`;
    try {
      const response = await fetch(url, { ...options, headers, credentials: 'include' });
      if (response.status === 401) {
        this.handleUnauthenticated();
        const err: any = new Error('Unauthorized'); err.statusCode = 401; throw err;
      }
      if (!response.ok) {
        let data: any = {};
        try { data = await response.json(); } catch { data = { message: response.statusText }; }
        const err: any = new Error(data.message || `Request failed with status ${response.status}`);
        err.statusCode = response.status; throw err;
      }
      return (await response.json()) as T;
    } catch (err: any) {
      console.error(`API Error on [${options.method || 'GET'}] ${endpoint}:`, err);
      throw err;
    }
  }

  public static get<T>(endpoint: string) { return this.request<T>(endpoint, { method: 'GET' }); }
  public static post<T>(endpoint: string, body?: any, customHeaders?: Record<string, string>) {
    return this.request<T>(endpoint, {
      method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body), headers: customHeaders,
    });
  }
  public static patch<T>(endpoint: string, body?: any) { return this.request<T>(endpoint, { method: 'PATCH', body: JSON.stringify(body) }); }
  public static delete<T>(endpoint: string) { return this.request<T>(endpoint, { method: 'DELETE' }); }

  public static async downloadBlob(endpoint: string, fallbackFilename: string): Promise<void> {
    const headers: Record<string, string> = {};
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    const url = endpoint.startsWith('http') ? endpoint : `${API_BASE}${endpoint}`;
    const response = await fetch(url, { headers, credentials: 'include' });
    if (!response.ok) throw new Error(`Export failed with status ${response.status}`);
    const blob = await response.blob();
    const disposition = response.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match?.[1] || fallbackFilename;
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = objectUrl; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(objectUrl);
  }

  public static async refresh(): Promise<void> {
    const res = await this.post<RefreshResponse>('/auth/refresh');
    if (res.accessToken) {
      this.setToken(res.accessToken, res.expiresIn);
      this.setCsrfToken(res.csrfToken || null);
    } else throw new Error('Refresh failed: no access token');
  }
}

export const api = {
  get: <T>(endpoint: string) => ApiClient.get<T>(endpoint),
  post: <T>(endpoint: string, body?: any, customHeaders?: Record<string, string>) => ApiClient.post<T>(endpoint, body, customHeaders),
  patch: <T>(endpoint: string, body?: any) => ApiClient.patch<T>(endpoint, body),
  login: (emailOrMobile: string, password: string) =>
    ApiClient.post<LoginResponse & { csrfToken: string }>('/auth/login', { emailOrMobile, password }).then((res) => {
      ApiClient.setToken(res.tokens.accessToken, res.tokens.expiresIn);
      ApiClient.setCsrfToken(res.csrfToken);
      return res;
    }),
  refresh: () => ApiClient.refresh(),
  logout: () => ApiClient.post<any>('/auth/logout').finally(() => {
    ApiClient.setToken(null);
    ApiClient.setCsrfToken(null);
  }),
  me: () => ApiClient.get<MeResponse>('/auth/me'),
  getProjects: async (): Promise<Project[]> => {
    const rows = await ApiClient.get<any[]>('/projects');
    return (rows || []).map((p) => ({ id: p.id, name: p.name, projectCode: p.project_code || p.projectCode }));
  },
  getContracts: async (projectId: string): Promise<Contract[]> => {
    const rows = await ApiClient.get<any[]>(`/projects/${projectId}/contracts`);
    return (rows || []).map((c) => ({ id: c.id, name: c.title || c.name || c.contract_no || 'Contract', contractNo: c.contract_no || c.contractNo, title: c.title }));
  },
  getBoq: async (projectId: string, contractId?: string): Promise<BoqItem[]> => {
    const endpoint = contractId ? `/projects/${projectId}/contracts/${contractId}/boq/cumulative-tracking` : `/projects/${projectId}/boq`;
    const rows = await ApiClient.get<any[]>(endpoint);
    return (rows || []).map((item) => ({
      boqItemId: item.boqItemId || item.id, itemNo: item.itemNo || item.item_no, description: item.description,
      unit: item.unit, contractRate: Number(item.contractRate ?? item.rate ?? 0),
      contractQty: Number(item.contractQty ?? item.contract_qty ?? 0),
      previousCumulativeQty: Number(item.previousCumulativeQty ?? item.previous_cumulative_qty ?? 0),
      category: item.category || 'BOQ',
    }));
  },
  postMeasurement: (billItemId: string, payload: any) => ApiClient.post<Measurement>(`/bill-items/${billItemId}/measurements`, payload),
  patchMeasurement: (billItemId: string, measurementId: string, payload: any) => ApiClient.patch<Measurement>(`/bill-items/${billItemId}/measurements/${measurementId}`, payload),
  deleteMeasurement: (billItemId: string, measurementId: string, rowVersion: number) => ApiClient.delete<any>(`/bill-items/${billItemId}/measurements/${measurementId}?rowVersion=${encodeURIComponent(rowVersion)}`),
  postDocument: (billId: string, formData: FormData, idempotencyKey: string) => {
    if (!billId || !isUuid(billId)) {
      throw new Error('A valid server bill ID is required before uploading documents.');
    }
    if (!idempotencyKey || !idempotencyKey.trim()) {
      throw new Error('A stable document upload idempotency key is required.');
    }
    if (!formData.get('billId')) formData.append('billId', billId);
    if (!formData.get('documentType')) formData.append('documentType', 'SITE_PHOTOS');
    return ApiClient.post<DocumentMeta>('/documents/upload', formData, { 'Idempotency-Key': idempotencyKey });
  },
  getDocumentsForBill: (billId: string) => ApiClient.get<DocumentMeta[]>(`/documents/bill/${billId}`),
  getDocumentSignedUrl: (docId: string) => ApiClient.get<{ downloadUrl: string; expiresInSeconds: number }>(`/documents/${docId}/signed-url`),
  updateDocumentVerification: (docId: string, verificationStatus: string) => ApiClient.patch<any>(`/documents/${docId}/verification`, { verificationStatus }),
  createDraftBill: (payload: any) => ApiClient.post<any>('/bills', payload),
  updateBillItemPartRate: (billId: string, billItemId: string, partRatePct: number) => ApiClient.patch<any>(`/bills/${billId}/items/${billItemId}`, { partRatePct }),
  getBills: (status?: string) => ApiClient.get<any[]>(status ? `/bills?status=${encodeURIComponent(status)}` : '/bills'),
  getBillDetails: (billId: string) => ApiClient.get<any>(`/bills/${billId}`),
  getBillRevisions: (billId: string) => ApiClient.get<any[]>(`/bills/${billId}/revisions`),
  submitBill: (billId: string, payload: any, idempotencyKey: string) => ApiClient.post<BillSubmitResponse>(`/bills/${billId}/submit`, payload, { 'Idempotency-Key': idempotencyKey }),
  exportBillExcel: (billId: string, fallbackName = 'bill-abstract.xlsx') => ApiClient.downloadBlob(`/bills/${billId}/export/excel`, fallbackName),
  exportBillPdf: (billId: string, fallbackName = 'bill-abstract.pdf') => ApiClient.downloadBlob(`/bills/${billId}/export/pdf`, fallbackName),
  getPayments: (billId: string) => ApiClient.get<any>(`/bills/${billId}/payments`),
  recordPayment: (
    billId: string,
    payload: any,
    idempotencyKey: string = crypto.randomUUID()
  ) => ApiClient.post<any>(
    `/bills/${billId}/payments`,
    payload,
    { 'Idempotency-Key': idempotencyKey }
  ),
  reversePayment: (billId: string, paymentId: string, payload: { amount: number | string; reason: string }, idempotencyKey : string = crypto.randomUUID()) => ApiClient.post<any>(`/bills/${billId}/payments/${paymentId}/reversals`, payload, { 'Idempotency-Key': idempotencyKey }),
  getApprovalsQueue: () => ApiClient.get<ApprovalItem[]>('/approvals/queue'),
  // Compatibility helpers used by the current HQ review screens.
  getComments: (revisionId: string): Promise<any[]> =>
    ApiClient.get<any[]>(`/approvals/${revisionId}/comments`),
  postComment: (revisionId: string, comment: any) =>
    ApiClient.post<any>(`/approvals/${revisionId}/comments`, comment),
  approveBill: (revisionId: string) =>
    ApiClient.post<any>(`/approvals/${revisionId}/approve`, {}),
  returnBill: (revisionId: string, payload: any) =>
    ApiClient.post<any>(`/approvals/${revisionId}/return`, payload),
  rejectBill: (revisionId: string, payload: any) =>
    ApiClient.post<any>(`/approvals/${revisionId}/reject`, payload),
  getRevisionDiff: (revIdA: string, revIdB: string) =>
    ApiClient.get<any[]>(`/approvals/${revIdA}/diff/${revIdB}`),
  getDashboard: () => ApiClient.get<DashboardData>('/reports/dashboard'),
  getNotifications: (limit = 20, offset = 0, unreadOnly = false) =>
    ApiClient.get<NotificationListResponse>(`/notifications?limit=${limit}&offset=${offset}&unreadOnly=${unreadOnly}`),
  getNotificationUnreadCount: () => ApiClient.get<{ count: number }>('/notifications/unread-count'),
  markNotificationRead: (notificationId: string) =>
    ApiClient.patch<{ success: boolean; notification: { id: string; read_at: string } }>(`/notifications/${notificationId}/read`, {}),
  markAllNotificationsRead: () =>
    ApiClient.patch<{ updated: number }>('/notifications/read-all', {}),
};
