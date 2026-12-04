// Updated API client with token expiry, auto‑refresh, centralized 401 handling, and full typed helpers
export interface ApiError {
  message: string;
  statusCode?: number;
}

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? '/api/v1' : 'https://epc-biling.onrender.com/api/v1');

// ---------- Auth response contracts ----------
export interface LoginResponse {
  tokens: {
    accessToken: string;
    refreshToken?: string;
    expiresIn?: number; // seconds
  };
  user: any;
}
export interface RefreshResponse {
  accessToken: string;
  expiresIn?: number;
}
export interface MeResponse {
  user: any;
}

// ---------- Domain response contracts (minimal typings) ----------
export interface Project {
  id: string;
  name: string;
  // add other fields as needed
}
export interface Contract {
  id: string;
  name: string;
  // other fields
}
export interface BoqItem {
  boqItemId: string;
  itemNo: string;
  description: string;
  unit: string;
  contractRate: number;
  contractQty: number;
  previousCumulativeQty: number;
  category: string;
}
export interface Measurement {
  id: string;
  rowVersion: number;
  calculatedQty: number;
  // other measurement fields
}
export interface DocumentMeta {
  id: string;
  filename: string;
  url: string;
  // other metadata
}
export interface BillSubmitResponse {
  bill: any; // full bill snapshot from backend
}
export interface ApprovalItem {
  id: string;
  status: string;
  // other fields
}
export interface DashboardData {
  // structure defined by backend; using any for now
  [key: string]: any;
}

export class ApiClient {
  private static token: string | null = localStorage.getItem('epc_access_token');
  private static expiryTimestamp: number | null = null; // epoch ms
  private static refreshTimerId: NodeJS.Timeout | null = null;

  // ---------- Token handling ----------
  public static setToken(token: string | null, expiresIn?: number) {
    this.token = token;
    if (token) {
      localStorage.setItem('epc_access_token', token);
    } else {
      localStorage.removeItem('epc_access_token');
    }
    // set expiry if provided
    if (expiresIn) {
      this.expiryTimestamp = Date.now() + expiresIn * 1000;
      this.scheduleRefresh();
    } else {
      this.clearRefreshTimer();
      this.expiryTimestamp = null;
    }
  }

  public static getToken(): string | null {
    return this.token;
  }

  private static clearRefreshTimer() {
    if (this.refreshTimerId) {
      clearTimeout(this.refreshTimerId);
      this.refreshTimerId = null;
    }
  }

  private static scheduleRefresh() {
    this.clearRefreshTimer();
    if (!this.expiryTimestamp) return;
    const now = Date.now();
    const msUntilRefresh = this.expiryTimestamp - now - 60_000; // 1 min before expiry
    if (msUntilRefresh <= 0) return; // already expired or too close
    this.refreshTimerId = setTimeout(async () => {
      try {
        await ApiClient.refresh();
      } catch (e) {
        // Refresh failed – treat as unauthenticated
        ApiClient.handleUnauthenticated();
      }
    }, msUntilRefresh);
  }

  // ---------- Centralized 401 handling ----------
  private static handleUnauthenticated() {
    this.setToken(null);
    this.clearRefreshTimer();
    // Optional: redirect to login page; UI can react to token being null
    // window.location.href = '/login';
  }

  // ---------- Core request wrapper ----------
  public static async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string>),
    };

    if (this.token && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const url = endpoint.startsWith('http') ? endpoint : `${API_BASE}${endpoint}`;

    try {
      const response = await fetch(url, {
        ...options,
        headers,
      });

      if (response.status === 401) {
        // Unauthorized – clear session and abort
        ApiClient.handleUnauthenticated();
        throw new Error('Unauthorized');
      }

      if (!response.ok) {
        let errorData: any = {};
        try {
          errorData = await response.json();
        } catch {
          errorData = { message: response.statusText };
        }
        throw new Error(errorData.message || `Request failed with status ${response.status}`);
      }

      return (await response.json()) as T;
    } catch (err: any) {
      console.error(`API Error on [${options.method || 'GET'}] ${endpoint}:`, err);
      throw err;
    }
  }

  // ---------- HTTP verbs ----------
  public static get<T>(endpoint: string) {
    return this.request<T>(endpoint, { method: 'GET' });
  }
  public static post<T>(endpoint: string, body?: any, customHeaders?: Record<string, string>) {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
      headers: customHeaders,
    });
  }
  public static patch<T>(endpoint: string, body?: any) {
    return this.request<T>(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }
  public static delete<T>(endpoint: string) {
    return this.request<T>(endpoint, { method: 'DELETE' });
  }

  // ---------- Refresh endpoint (used internally) ----------
  public static async refresh(): Promise<void> {
    const res = await this.post<RefreshResponse>('/auth/refresh');
    if (res.accessToken) {
      this.setToken(res.accessToken, res.expiresIn);
    } else {
      throw new Error('Refresh failed: no access token');
    }
  }
}

// ---------- Typed helper export ----------
export const api = {
  // Generic helpers
  get: <T>(endpoint: string) => ApiClient.get<T>(endpoint),
  post: <T>(endpoint: string, body?: any, customHeaders?: Record<string, string>) =>
    ApiClient.post<T>(endpoint, body, customHeaders),
  // Auth
  login: (emailOrMobile: string, password: string) =>
    ApiClient.post<LoginResponse>('/auth/login', { emailOrMobile, password }).then((res) => {
      ApiClient.setToken(res.tokens.accessToken, res.tokens.expiresIn);
      return res;
    }),
  refresh: () => ApiClient.refresh(),
  logout: () => ApiClient.post<any>('/auth/logout'),
  me: () => ApiClient.get<MeResponse>('/auth/me'),

  // Projects & contracts
  getProjects: () => ApiClient.get<Project[]>('/projects'),
  getContracts: (projectId: string) => ApiClient.get<Contract[]>(`/projects/${projectId}/contracts`),
  getBoq: (projectId: string) => ApiClient.get<BoqItem[]>(`/projects/${projectId}/boq`),

  // Measurements
  postMeasurement: (billItemId: string, payload: any) =>
    ApiClient.post<Measurement>(`/bill-items/${billItemId}/measurements`, payload),
  patchMeasurement: (billItemId: string, measurementId: string, payload: any) =>
    ApiClient.patch<Measurement>(`/bill-items/${billItemId}/measurements/${measurementId}`, payload),

  // Documents
  postDocument: (billId: string, formData: FormData) =>
    ApiClient.post<DocumentMeta>(`/bills/${billId}/documents`, formData, {
      'Idempotency-Key': crypto.randomUUID(),
    }),

  // Bill submission
  submitBill: (billId: string, payload: any, idempotencyKey: string) =>
    ApiClient.post<BillSubmitResponse>(`/bills/${billId}/submit`, payload, {
      'Idempotency-Key': idempotencyKey,
    }),

  // HQ approvals & comments (basic stubs)
  getApprovalsQueue: () => ApiClient.get<ApprovalItem[]>('/approvals/queue'),
  getComments: (billId: string) => ApiClient.get<any[]>(`/bills/${billId}/review_comments`),
  postComment: (billId: string, comment: any) =>
    ApiClient.post<any>(`/bills/${billId}/review_comments`, comment),
  approveBill: (approvalId: string) =>
    ApiClient.post<any>(`/approvals/${approvalId}/approve`),
  returnBill: (approvalId: string, payload: any) =>
    ApiClient.post<any>(`/approvals/${approvalId}/return`, payload),
  rejectBill: (approvalId: string, payload: any) =>
    ApiClient.post<any>(`/approvals/${approvalId}/reject`, payload),

  // Dashboard
  getDashboard: () => ApiClient.get<DashboardData>('/reports/dashboard'),
};
