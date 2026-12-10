export interface User {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
}

export interface CategoryItem {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  color_hex: string;
}

export interface ModelRegistryItem {
  id: number;
  name: string;
  model_key: string;
  framework: string;
  weights_path: string;
  supported_classes: string[];
  model_type: "custom" | "demo";
  is_active: boolean;
  notes: string | null;
  created_at: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  category: string;
  image_url: string | null;
  selling_price: number;
  cost_price: number | null;
  min_stock_threshold: number;
  target_stock_qty: number;
  default_hourly_demand: number;
  restocking_duration_hours: number;
  is_model_supported: boolean;
  status: "active" | "archived";
  derived_hourly_demand: number | null;
  sales_record_count: number;
  assigned_shelves: string[];
  created_at: string;
  updated_at: string;
}

export interface ShelfAssignedProduct {
  assignment_id: number;
  product_id: number;
  sku: string;
  product_name: string;
  category: string;
  selling_price: number;
  cost_price: number | null;
  target_quantity: number;
  min_threshold: number;
  hourly_demand: number;
  restocking_duration_hours: number;
  is_model_supported: boolean;
}

export interface ShelfSummary {
  id: number;
  shelf_code: string;
  name: string;
  category_name: string;
  aisle_zone: string;
  floor_row: number;
  floor_col: number;
  model_id: number | null;
  model_name: string | null;
  ai_supported: boolean;
  supported_classes: string[];
  status: "active" | "archived";
  assigned_product_count: number;
  target_stock_total: number;
  detected_stock_total: number;
  availability_pct: number | null;
  health_status: "Healthy" | "Low Stock" | "Critical" | "Not Inspected" | "Verification Required" | string;
  status_color: "green" | "amber" | "red" | "gray" | "purple" | string;
  estimated_revenue_loss: number;
  highest_risk_product: string | null;
  restocking_priority: number | null;
  last_inspection_id: number | null;
  last_inspection_code: string | null;
  last_inspection_type: string | null;
  last_inspected_at: string | null;
  last_image_url: string | null;
  is_demo_seed: boolean;
}

export interface ShelfDetail extends ShelfSummary {
  assigned_products: ShelfAssignedProduct[];
  latest_inspection: InspectionDetail | null;
  inspection_history: InspectionSummary[];
}

export interface ManualAuditRequest {
  shelf_code: string;
  restocking_duration_hours?: number | null;
  notes?: string | null;
  items: Array<{ product_id: number; verified_quantity: number }>;
}

export interface ProductDetection {
  id?: number;
  detected_label: string;
  yolo_raw_label: string;
  confidence: number;
  bbox_x1: number;
  bbox_y1: number;
  bbox_x2: number;
  bbox_y2: number;
  hsv_refined: boolean;
}

export interface StockAnalysisResult {
  id?: number;
  shelf_id?: number | null;
  shelf_code?: string;
  shelf_name?: string;
  inspection_type?: string;
  inspection_code?: string;
  product_id?: number | null;
  product_name: string;
  detected_quantity: number;
  target_quantity: number;
  min_threshold: number;
  shortage_quantity: number;
  availability_pct: number;
  avg_confidence: number | null;
  stock_condition: "Available" | "Low Stock" | "Out of Stock" | "Verification Required";
  recommended_restock_qty: number;
  recommendation_text: string;
}

export interface RevenueEstimate {
  id?: number;
  shelf_id?: number | null;
  product_id?: number | null;
  product_name: string;
  detected_quantity: number;
  selling_price_snapshot: number;
  cost_price_snapshot: number | null;
  hourly_demand_snapshot: number;
  demand_source: string;
  restocking_duration_hours: number;
  expected_demand: number;
  unmet_demand: number;
  potential_revenue_loss: number;
  potential_profit_loss: number | null;
  protected_revenue_estimate: number;
  risk_level: "low" | "medium" | "high" | "critical";
  priority_rank: number;
  is_reliable_estimate: boolean;
  reliability_note: string | null;
}

export interface RestockingTask {
  id: number;
  inspection_id: number;
  shelf_id?: number | null;
  shelf_code: string;
  product_id: number | null;
  product_name: string;
  priority_rank: number;
  shortage_quantity: number;
  recommended_quantity: number;
  revenue_at_risk: number;
  risk_level: "low" | "medium" | "high" | "critical";
  recommendation_message: string;
  status: "pending" | "in_progress" | "completed";
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AlertItem {
  id: number;
  inspection_id: number;
  shelf_id?: number | null;
  shelf_code: string;
  product_id: number | null;
  product_name: string | null;
  severity: "info" | "warning" | "critical";
  alert_type: string;
  title: string;
  message: string;
  is_resolved: boolean;
  created_at: string;
}

export interface InspectionSummary {
  id: number;
  inspection_code: string;
  shelf_id?: number | null;
  shelf_code: string;
  shelf_name: string;
  inspection_type: "ai_yolo" | "manual_audit" | string;
  source_type: string;
  original_filename: string;
  original_image_url: string;
  preprocessed_image_url: string;
  annotated_image_url: string;
  image_width: number;
  image_height: number;
  file_size_kb: number;
  brightness_score: number;
  sharpness_score: number;
  image_quality_status: "good" | "warning" | "poor";
  image_quality_warnings: string[];
  model_mode: "custom" | "demo" | "manual" | string;
  model_name: string;
  confidence_threshold: number;
  iou_threshold: number;
  preprocessing_enabled: boolean;
  hsv_refinement_enabled: boolean;
  total_detected_items: number;
  avg_confidence: number;
  overall_availability_pct: number;
  shelf_health_status: string;
  total_revenue_at_risk: number;
  total_profit_at_risk: number;
  highest_risk_product: string | null;
  currency: string;
  is_demo_seed: boolean;
  notes: string | null;
  created_at: string;
}

export interface InspectionDetail extends InspectionSummary {
  detections: ProductDetection[];
  stock_results: StockAnalysisResult[];
  revenue_estimates: RevenueEstimate[];
  restocking_tasks: RestockingTask[];
  alerts: AlertItem[];
  inventory_scope_note: string;
}

export interface CategoryDistPoint {
  category: string;
  shelf_count: number;
  product_count: number;
  revenue_at_risk: number;
}

export interface StoreDashboardSummary {
  store_name: string;
  store_location: string;
  total_shelves: number;
  inspected_shelves: number;
  healthy_shelves: number;
  low_stock_shelves: number;
  critical_shelves: number;
  uninspected_shelves: number;
  verification_shelves: number;
  total_monitored_products: number;
  total_detected_products: number;
  store_availability_pct: number;
  total_estimated_revenue_at_risk: number;
  total_estimated_profit_at_risk: number;
  highest_risk_shelf: string | null;
  highest_risk_product: string | null;
  total_completed_inspections: number;
  shelves: ShelfSummary[];
  category_distribution: CategoryDistPoint[];
  stock_breakdown: StockAnalysisResult[];
  revenue_breakdown: RevenueEstimate[];
  recent_alerts: AlertItem[];
  priority_tasks: RestockingTask[];
  recent_inspections: InspectionSummary[];
  currency_symbol: string;
}

export type DashboardSummary = StoreDashboardSummary;

export interface TrendPoint {
  inspection_code: string;
  shelf_code: string;
  timestamp: string;
  total_detected_items: number;
  overall_availability_pct: number;
  total_revenue_at_risk: number;
  is_demo_seed: boolean;
}

export interface AppSettings {
  confidence_threshold: number;
  iou_threshold: number;
  preprocessing_enabled: boolean;
  hsv_refinement_enabled: boolean;
  default_min_stock_threshold: number;
  default_target_stock_qty: number;
  default_restocking_duration_hours: number;
  risk_low_max: number;
  risk_medium_max: number;
  risk_high_max: number;
  currency_code: string;
  currency_symbol: string;
  theme_mode: "light" | "dark";
}

export interface SampleImage {
  sample_id: string;
  name: string;
  filename: string;
  url: string;
  shelf_id: string;
  shelf_category: string;
  stock_scenario: string;
  expected_products: string[];
  verified_visible_counts: Record<string, number>;
  total_verified_units: number;
  description: string;
  image_source: string;
  is_synthetic: boolean;
  supported_detection_model: string;
  resolution: string;
  size_kb: number;
}

export interface SamplesResponse {
  samples: SampleImage[];
  synthetic_disclosure?: string | null;
  generation_status_summary?: {
    requested_total: number;
    generated_verified_count: number;
    completed_shelves: string[];
    pending_shelves: string[];
    limitation_note: string;
  } | null;
  open_vocab_evaluation?: {
    model_tested: string;
    a1_snacks_zero_shot_result: string;
    a4_biscuits_zero_shot_result: string;
    conclusion: string;
  } | null;
}

export interface SalesRecord {
  id: number;
  product_id: number;
  product_name: string;
  recorded_date: string;
  units_sold: number;
  hours_observed: number;
  derived_hourly_rate: number;
  source: string;
  notes: string | null;
}
