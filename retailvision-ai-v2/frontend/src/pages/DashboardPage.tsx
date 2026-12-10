import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Boxes,
  IndianRupee,
  Layers,
  LayoutGrid,
  Package,
  ScanLine,
  ShieldAlert,
} from "lucide-react";
import { api } from "../services/api";
import { cn, formatCurrency, formatDateTime, getShelfColorTokens } from "../utils/format";
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  KpiCard,
  RiskBadge,
  ShelfStatusBadge,
  SkeletonBlock,
} from "../components/ui/Primitives";
import {
  CategoryDistributionChart,
  InspectionTrendChart,
  ShelfAvailabilityBarChart,
  ShelfRevenueRiskChart,
} from "../components/charts/AnalyticsCharts";

export function DashboardPage() {
  const navigate = useNavigate();
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [shelfFilter, setShelfFilter] = useState("all");
  const [includeDemo, setIncludeDemo] = useState(true);

  const summaryQ = useQuery({
    queryKey: ["dashboard-summary", categoryFilter, shelfFilter, includeDemo],
    queryFn: () =>
      api.dashboardSummary({
        category: categoryFilter,
        shelf_code: shelfFilter,
        include_demo: includeDemo,
      }),
  });

  const trendsQ = useQuery({
    queryKey: ["dashboard-trends", shelfFilter, includeDemo],
    queryFn: () =>
      api.dashboardTrends({
        shelf_code: shelfFilter,
        include_demo: includeDemo,
      }),
  });

  const categoriesQ = useQuery({ queryKey: ["categories"], queryFn: api.listCategories });

  const data = summaryQ.data;
  const sym = data?.currency_symbol || "₹";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {data?.store_name || "Store-Wide Executive Retail Dashboard"}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Multi-shelf supermarket telemetry aggregating the latest snapshot per active shelf without duplicate historical counting.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => navigate("/store")}>
            <LayoutGrid className="h-4 w-4" />
            Store Overview
          </Button>
          <Button onClick={() => navigate("/scanner?shelf=A3")}>
            <ScanLine className="h-4 w-4" />
            Scan Shelf
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">Category</label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Categories</option>
              {(categoriesQ.data || []).map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">Shelf Filter</label>
            <select
              value={shelfFilter}
              onChange={(e) => setShelfFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Active Shelves</option>
              {(data?.shelves || []).map((s) => (
                <option key={s.shelf_code} value={s.shelf_code}>
                  {s.shelf_code} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <label className="mb-1 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeDemo}
              onChange={(e) => setIncludeDemo(e.target.checked)}
              className="rounded border-slate-300"
            />
            Include illustrative baseline demo seed
          </label>
        </div>
      </Card>

      {summaryQ.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <SkeletonBlock key={idx} className="h-28" />
          ))}
        </div>
      ) : !data ? (
        <EmptyState
          icon={AlertTriangle}
          title="Unable to load dashboard summary"
          description="Ensure the backend API server is running."
        />
      ) : (
        <>
          {/* Store-Wide Executive KPI Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Active Shelves"
              value={`${data.total_shelves} (${data.inspected_shelves} Inspected)`}
              subtext={`${data.healthy_shelves} Healthy • ${data.low_stock_shelves} Low • ${data.critical_shelves} Critical • ${data.uninspected_shelves} Pending`}
              icon={Layers}
            />
            <KpiCard
              label="Monitored Supermarket SKUs"
              value={`${data.total_monitored_products}`}
              subtext={`${data.total_detected_products} visible/audited units across inspected shelves`}
              icon={Package}
            />
            <KpiCard
              label="Store Availability (Inspected)"
              value={`${data.store_availability_pct.toFixed(1)}%`}
              subtext={`${data.total_completed_inspections} total inspection record(s)`}
              icon={Boxes}
              tone={data.store_availability_pct >= 80 ? "emerald" : data.store_availability_pct >= 50 ? "amber" : "red"}
            />
            <KpiCard
              label="Store Revenue at Risk"
              value={formatCurrency(data.total_estimated_revenue_at_risk, sym)}
              subtext={
                data.highest_risk_shelf
                  ? `Top risk: ${data.highest_risk_shelf}${data.highest_risk_product ? ` • ${data.highest_risk_product}` : ""}`
                  : "No active unmet demand"
              }
              icon={IndianRupee}
              tone={data.total_estimated_revenue_at_risk > 0 ? "red" : "default"}
            />
          </div>

          {/* Interactive Shelf Health Heatmap */}
          <Card>
            <CardHeader
              title="Store Shelf Health Heatmap"
              description="Live shelf-by-shelf operational overview. Click any tile to open its dedicated shelf dashboard."
              action={
                <Button variant="secondary" size="sm" onClick={() => navigate("/store")}>
                  Full Floor Layout
                </Button>
              }
            />
            <div className="grid grid-cols-2 gap-2.5 p-4 sm:grid-cols-5">
              {data.shelves.map((s) => {
                const tokens = getShelfColorTokens(s.status_color);
                return (
                  <button
                    key={s.shelf_code}
                    type="button"
                    onClick={() => navigate(`/shelves/${s.shelf_code}`)}
                    className={cn(
                      "rounded-md border p-3 text-left transition-all hover:shadow-sm",
                      tokens.border,
                      tokens.tint
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white dark:bg-slate-700">
                        {s.shelf_code}
                      </span>
                      <span className={cn("h-2.5 w-2.5 rounded-full", tokens.dot)} />
                    </div>
                    <p className="mt-1.5 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">{s.name}</p>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                      <span>{s.availability_pct !== null ? `${s.availability_pct.toFixed(0)}%` : "Uninspected"}</span>
                      <span className="font-semibold">{formatCurrency(s.estimated_revenue_loss, sym)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Analytics Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Shelf Availability Comparison"
                description="Click any shelf bar to inspect product shortages and detections"
              />
              <div className="p-4">
                <ShelfAvailabilityBarChart
                  shelves={data.shelves}
                  onShelfClick={(code) => navigate(`/shelves/${code}`)}
                />
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Shelf-Wise Estimated Revenue Risk"
                description="Aggregated over latest inspection per shelf (click bar to open shelf)"
              />
              <div className="p-4">
                <ShelfRevenueRiskChart
                  shelves={data.shelves}
                  currencySymbol={sym}
                  onShelfClick={(code) => navigate(`/shelves/${code}`)}
                />
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Supermarket Category SKU Distribution"
                description="Monitored SKU allocation across supermarket departments"
              />
              <div className="p-4">
                <CategoryDistributionChart items={data.category_distribution} />
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Inspection Trend Over Time"
                description="Availability % and projected revenue risk across completed scans"
              />
              <div className="p-4">
                {trendsQ.data && trendsQ.data.points.length > 0 ? (
                  <InspectionTrendChart points={trendsQ.data.points} currencySymbol={sym} />
                ) : (
                  <div className="flex h-64 items-center justify-center text-xs text-slate-400">
                    No inspection trend points for the selected filter.
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Alerts & Recent Shelf Inspections */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Urgent Restocking Alerts"
                description="Active low-stock, stockout, and high revenue-at-risk alerts by shelf"
                action={<ShieldAlert className="h-4 w-4 text-red-500" />}
              />
              <div className="divide-y divide-slate-100 p-4 dark:divide-slate-800">
                {data.recent_alerts.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">No urgent alerts recorded.</p>
                ) : (
                  data.recent_alerts.slice(0, 6).map((a) => (
                    <div
                      key={a.id}
                      onClick={() => navigate(`/shelves/${a.shelf_code}`)}
                      className="flex cursor-pointer items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0 hover:opacity-85"
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle
                          className={cn(
                            "mt-0.5 h-4 w-4 shrink-0",
                            a.severity === "critical" ? "text-red-500" : "text-amber-500"
                          )}
                        />
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{a.title}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{a.message}</p>
                        </div>
                      </div>
                      <RiskBadge level={a.severity === "critical" ? "critical" : "medium"} />
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Recent Shelf Inspections"
                description="Click any shelf inspection row to jump to that shelf's dashboard"
              />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                    <tr>
                      <th className="px-4 py-2.5">Shelf</th>
                      <th className="px-4 py-2.5">Code</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Risk</th>
                      <th className="px-4 py-2.5">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.recent_inspections.map((insp) => (
                      <tr
                        key={insp.id}
                        onClick={() => navigate(`/shelves/${insp.shelf_code}`)}
                        className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {insp.shelf_code} • {insp.shelf_name}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{insp.inspection_code}</td>
                        <td className="px-4 py-2.5">
                          <ShelfStatusBadge
                            healthStatus={insp.shelf_health_status}
                            statusColor={
                              insp.shelf_health_status === "Healthy"
                                ? "green"
                                : insp.shelf_health_status === "Critical"
                                ? "red"
                                : insp.shelf_health_status === "Verification Required"
                                ? "purple"
                                : "amber"
                            }
                          />
                        </td>
                        <td className="px-4 py-2.5 font-semibold">{formatCurrency(insp.total_revenue_at_risk, sym)}</td>
                        <td className="px-4 py-2.5 text-slate-500">{formatDateTime(insp.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
