import type {
  AppSettings,
  CategoryItem,
  InspectionDetail,
  InspectionSummary,
  ManualAuditRequest,
  ModelRegistryItem,
  Product,
  RestockingTask,
  RevenueEstimate,
  SalesRecord,
  SamplesResponse,
  ShelfDetail,
  ShelfSummary,
  StoreDashboardSummary,
  TrendPoint,
  User,
} from "../types/api";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem("rv_access_token");
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem("rv_access_token", token);
  } else {
    localStorage.removeItem("rv_access_token");
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) {
        detail = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
      }
    } catch {
      // ignore non-JSON body
    }
    throw new ApiError(detail, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  // Auth
  login: (username: string, password: string) =>
    request<{ access_token: string; token_type: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  getMe: () => request<User>("/api/auth/me"),

  // Health & System
  health: () =>
    request<{ status: string; app: string; version: string; model_mode: string; supported_classes: string[] }>(
      "/api/health"
    ),
  systemInfo: () => request<Record<string, unknown>>("/api/system/info"),
  samples: (params?: { shelf_id?: string; category?: string; scenario?: string }) => {
    const sp = new URLSearchParams();
    if (params?.shelf_id && params.shelf_id !== "all") sp.set("shelf_id", params.shelf_id);
    if (params?.category && params.category !== "all") sp.set("category", params.category);
    if (params?.scenario && params.scenario !== "all") sp.set("scenario", params.scenario);
    const q = sp.toString();
    return request<SamplesResponse>(`/api/samples${q ? `?${q}` : ""}`);
  },
  resetDemo: () => request<{ message: string }>("/api/demo/reset", { method: "POST" }),

  // Categories & Models
  listCategories: () => request<CategoryItem[]>("/api/categories"),
  listModels: () => request<ModelRegistryItem[]>("/api/models"),
  createModel: (payload: Record<string, unknown>) =>
    request<ModelRegistryItem>("/api/models", { method: "POST", body: JSON.stringify(payload) }),
  updateModel: (id: number, payload: Record<string, unknown>) =>
    request<ModelRegistryItem>(`/api/models/${id}`, { method: "PUT", body: JSON.stringify(payload) }),

  // Shelves
  listShelves: (params?: {
    category?: string;
    search?: string;
    status?: string;
    sort_by?: string;
    include_archived?: boolean;
    include_demo?: boolean;
  }) => {
    const sp = new URLSearchParams();
    if (params?.category && params.category !== "all") sp.set("category", params.category);
    if (params?.search) sp.set("search", params.search);
    if (params?.status && params.status !== "all") sp.set("status", params.status);
    if (params?.sort_by) sp.set("sort_by", params.sort_by);
    if (params?.include_archived !== undefined) sp.set("include_archived", String(params.include_archived));
    if (params?.include_demo !== undefined) sp.set("include_demo", String(params.include_demo));
    const q = sp.toString();
    return request<ShelfSummary[]>(`/api/shelves${q ? `?${q}` : ""}`);
  },
  getShelf: (shelfCode: string, includeDemo = true) =>
    request<ShelfDetail>(`/api/shelves/${encodeURIComponent(shelfCode)}?include_demo=${includeDemo}`),
  createShelf: (payload: Record<string, unknown>) =>
    request<ShelfDetail>("/api/shelves", { method: "POST", body: JSON.stringify(payload) }),
  updateShelf: (shelfCode: string, payload: Record<string, unknown>) =>
    request<ShelfDetail>(`/api/shelves/${encodeURIComponent(shelfCode)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  updateShelfAssignments: (
    shelfCode: string,
    items: Array<{ product_id: number; target_quantity: number; min_threshold: number }>
  ) =>
    request<ShelfDetail>(`/api/shelves/${encodeURIComponent(shelfCode)}/assignments`, {
      method: "PUT",
      body: JSON.stringify(items),
    }),
  archiveShelf: (shelfCode: string) =>
    request<{ message: string }>(`/api/shelves/${encodeURIComponent(shelfCode)}`, { method: "DELETE" }),

  // Dashboard
  dashboardSummary: (params?: { category?: string; shelf_code?: string; include_demo?: boolean }) => {
    const sp = new URLSearchParams();
    if (params?.category && params.category !== "all") sp.set("category", params.category);
    if (params?.shelf_code && params.shelf_code !== "all") sp.set("shelf_code", params.shelf_code);
    if (params?.include_demo !== undefined) sp.set("include_demo", String(params.include_demo));
    const q = sp.toString();
    return request<StoreDashboardSummary>(`/api/dashboard/summary${q ? `?${q}` : ""}`);
  },
  dashboardTrends: (params?: { shelf_code?: string; product_name?: string; include_demo?: boolean }) => {
    const sp = new URLSearchParams();
    if (params?.shelf_code && params.shelf_code !== "all") sp.set("shelf_code", params.shelf_code);
    if (params?.product_name && params.product_name !== "all") sp.set("product_name", params.product_name);
    if (params?.include_demo !== undefined) sp.set("include_demo", String(params.include_demo));
    const q = sp.toString();
    return request<{ points: TrendPoint[] }>(`/api/dashboard/trends${q ? `?${q}` : ""}`);
  },

  // Inspections & Manual Audits
  analyzeShelf: (formData: FormData) =>
    request<InspectionDetail>("/api/inspections/analyze", {
      method: "POST",
      body: formData,
    }),
  submitManualAudit: (payload: ManualAuditRequest) =>
    request<InspectionDetail>("/api/inspections/manual-audit", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listInspections: (params?: {
    page?: number;
    page_size?: number;
    shelf_code?: string;
    inspection_type?: string;
    search?: string;
    model_mode?: string;
    quality_status?: string;
    include_demo?: boolean;
  }) => {
    const sp = new URLSearchParams();
    if (params?.page) sp.set("page", String(params.page));
    if (params?.page_size) sp.set("page_size", String(params.page_size));
    if (params?.shelf_code && params.shelf_code !== "all") sp.set("shelf_code", params.shelf_code);
    if (params?.inspection_type && params.inspection_type !== "all") sp.set("inspection_type", params.inspection_type);
    if (params?.search) sp.set("search", params.search);
    if (params?.model_mode && params.model_mode !== "all") sp.set("model_mode", params.model_mode);
    if (params?.quality_status && params.quality_status !== "all") sp.set("quality_status", params.quality_status);
    if (params?.include_demo !== undefined) sp.set("include_demo", String(params.include_demo));
    return request<{ items: InspectionSummary[]; total: number; page: number; page_size: number }>(
      `/api/inspections?${sp.toString()}`
    );
  },
  getInspection: (id: number) => request<InspectionDetail>(`/api/inspections/${id}`),
  deleteInspection: (id: number) => request<{ message: string }>(`/api/inspections/${id}`, { method: "DELETE" }),

  // Products
  listProducts: (params?: { search?: string; category?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.search) sp.set("search", params.search);
    if (params?.category && params.category !== "all") sp.set("category", params.category);
    if (params?.status) sp.set("status", params.status);
    const q = sp.toString();
    return request<Product[]>(`/api/products${q ? `?${q}` : ""}`);
  },
  createProduct: (payload: Record<string, unknown>) =>
    request<Product>("/api/products", { method: "POST", body: JSON.stringify(payload) }),
  updateProduct: (id: number, payload: Record<string, unknown>) =>
    request<Product>(`/api/products/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteProduct: (id: number, hardDelete = false) =>
    request<{ message: string }>(`/api/products/${id}?hard_delete=${hardDelete}`, { method: "DELETE" }),

  // Inventory
  inventoryStatus: (params?: { shelf_code?: string; search?: string; condition?: string }) => {
    const sp = new URLSearchParams();
    if (params?.shelf_code && params.shelf_code !== "all") sp.set("shelf_code", params.shelf_code);
    if (params?.search) sp.set("search", params.search);
    if (params?.condition && params.condition !== "all") sp.set("condition", params.condition);
    const q = sp.toString();
    return request<{ inspection: InspectionSummary | null; items: InspectionDetail["stock_results"] }>(
      `/api/inventory/status${q ? `?${q}` : ""}`
    );
  },

  // Revenue
  calculateRevenue: (payload: {
    restocking_duration_hours: number;
    items: Array<{
      product_id?: number | null;
      product_name: string;
      detected_quantity: number;
      selling_price: number;
      cost_price?: number | null;
      hourly_demand: number;
      demand_source: string;
      is_reliable: boolean;
      reliability_note?: string | null;
    }>;
  }) =>
    request<{
      restocking_duration_hours: number;
      total_estimated_revenue_loss: number;
      total_estimated_profit_loss: number;
      total_unmet_demand: number;
      total_protected_revenue: number;
      highest_risk_product: string | null;
      currency_symbol: string;
      disclaimer: string;
      items: RevenueEstimate[];
    }>("/api/revenue/calculate", { method: "POST", body: JSON.stringify(payload) }),
  revenueHistory: (includeDemo = true, shelfCode?: string) => {
    const sp = new URLSearchParams({ include_demo: String(includeDemo) });
    if (shelfCode && shelfCode !== "all") sp.set("shelf_code", shelfCode);
    return request<{
      items: Array<{
        inspection_id: number;
        inspection_code: string;
        shelf_code: string;
        shelf_name: string;
        timestamp: string;
        total_revenue_at_risk: number;
        total_profit_at_risk: number;
        highest_risk_product: string | null;
        is_demo_seed: boolean;
        breakdown: Record<string, number>;
      }>;
    }>(`/api/revenue/history?${sp.toString()}`);
  },
  revenueScenarios: (payload: { durations: number[]; items?: unknown[] }, shelfCode?: string) => {
    const q = shelfCode && shelfCode !== "all" ? `?shelf_code=${encodeURIComponent(shelfCode)}` : "";
    return request<{
      currency_symbol: string;
      scenarios: Array<{
        duration_hours: number;
        total_revenue_loss: number;
        total_profit_loss: number;
        total_unmet_demand: number;
        highest_risk_product: string | null;
        breakdown: Record<string, number>;
      }>;
    }>(`/api/revenue/scenarios${q}`, { method: "POST", body: JSON.stringify(payload) });
  },

  // Sales
  listSales: () => request<SalesRecord[]>("/api/sales"),
  addSalesRecord: (payload: { product_id: number; units_sold: number; hours_observed: number; notes?: string }) =>
    request<SalesRecord>("/api/sales/record", { method: "POST", body: JSON.stringify(payload) }),
  importSalesCsv: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<{ inserted: number; errors: string[] }>("/api/sales/import", {
      method: "POST",
      body: fd,
    });
  },

  // Recommendations
  listRecommendations: (status?: string, shelfCode?: string) => {
    const sp = new URLSearchParams();
    if (status && status !== "all") sp.set("status", status);
    if (shelfCode && shelfCode !== "all") sp.set("shelf_code", shelfCode);
    const q = sp.toString();
    return request<RestockingTask[]>(`/api/recommendations${q ? `?${q}` : ""}`);
  },
  updateRecommendationStatus: (id: number, status: "pending" | "in_progress" | "completed") =>
    request<RestockingTask>(`/api/recommendations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  // Settings
  getSettings: () => request<AppSettings>("/api/settings"),
  updateSettings: (payload: Partial<AppSettings>) =>
    request<AppSettings>("/api/settings", { method: "PUT", body: JSON.stringify(payload) }),

  // Reports
  reportDownloadUrl: (inspectionId: number, format: "pdf" | "csv") =>
    `${API_BASE}/api/reports/${inspectionId}?format=${format}`,
  shelfReportUrl: (shelfCode: string, format: "pdf" | "csv") =>
    `${API_BASE}/api/reports/shelf/${encodeURIComponent(shelfCode)}?format=${format}`,
  storeReportUrl: (format: "pdf" | "csv") =>
    `${API_BASE}/api/reports/store/summary?format=${format}`,
};
