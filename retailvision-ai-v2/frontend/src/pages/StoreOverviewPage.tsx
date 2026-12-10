import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  Cpu,
  LayoutGrid,
  List,
  ScanLine,
  Search,
  Store,
  UserCheck,
} from "lucide-react";
import { api } from "../services/api";
import { formatCurrency, formatDateTime, cn, getShelfColorTokens } from "../utils/format";
import {
  Button,
  Card,
  EmptyState,
  ShelfStatusBadge,
  SkeletonBlock,
} from "../components/ui/Primitives";
import type { ShelfSummary } from "../types/api";

function ShelfRackIllustration({
  statusColor,
  availabilityPct,
  aiSupported,
}: {
  statusColor: string;
  availabilityPct: number | null;
  aiSupported: boolean;
}) {
  const fill = availabilityPct ?? 0;
  const barColor =
    statusColor === "green"
      ? "bg-emerald-500"
      : statusColor === "amber"
      ? "bg-amber-500"
      : statusColor === "red"
      ? "bg-red-500"
      : statusColor === "purple"
      ? "bg-purple-500"
      : "bg-slate-300 dark:bg-slate-600";

  const tierLevels = [
    Math.min(100, Math.max(0, fill)),
    Math.min(100, Math.max(0, fill * 0.9)),
    Math.min(100, Math.max(0, fill * 1.05)),
  ];

  return (
    <div className="rounded-md border border-slate-200/80 bg-slate-50/90 p-2 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-slate-400">
        <span>SHELF BAY RACK</span>
        <span>{aiSupported ? "AI CAM" : "MANUAL"}</span>
      </div>
      <div className="space-y-1.5">
        {tierLevels.map((lvl, idx) => (
          <div key={idx} className="space-y-0.5">
            <div className="flex gap-0.5">
              {Array.from({ length: 8 }).map((_, slotIdx) => {
                const slotThreshold = ((slotIdx + 1) / 8) * 100;
                const filled = availabilityPct !== null && lvl >= slotThreshold - 8;
                return (
                  <div
                    key={slotIdx}
                    className={cn(
                      "h-2.5 flex-1 rounded-[2px] transition-all",
                      filled ? barColor : "bg-slate-200/80 dark:bg-slate-800"
                    )}
                  />
                );
              })}
            </div>
            <div className="h-0.5 w-full rounded bg-slate-300 dark:bg-slate-700" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function StoreOverviewPage() {
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState<"floor" | "list">("floor");
  const [category, setCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("shelf_code");

  const categoriesQ = useQuery({
    queryKey: ["categories"],
    queryFn: api.listCategories,
  });

  const shelvesQ = useQuery({
    queryKey: ["shelves", category, statusFilter, search, sortBy],
    queryFn: () =>
      api.listShelves({
        category,
        status: statusFilter,
        search: search || undefined,
        sort_by: sortBy,
      }),
  });

  const settingsQ = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

  const sym = settingsQ.data?.currency_symbol || "₹";
  const shelves = useMemo(() => shelvesQ.data || [], [shelvesQ.data]);

  const shelvesByRow = useMemo(() => {
    if (sortBy !== "shelf_code") {
      return [{ rowNum: 0, label: "Sorted Shelves", items: shelves }];
    }
    const grouped = new Map<number, ShelfSummary[]>();
    for (const s of shelves) {
      const arr = grouped.get(s.floor_row) || [];
      arr.push(s);
      grouped.set(s.floor_row, arr);
    }
    return Array.from(grouped.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([rowNum, items]) => ({
        rowNum,
        label: rowNum === 1 ? "North Hypermarket Corridor (A1 – A5)" : rowNum === 2 ? "South Grocery Corridor (A6 – A10)" : `Floor Corridor ${rowNum}`,
        items: [...items].sort((a, b) => a.floor_col - b.floor_col),
      }));
  }, [shelves, sortBy]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Store className="h-5 w-5 text-emerald-600" />
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Supermarket Store Overview
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Interactive multi-shelf floor layout across all active retail aisles. Click any shelf bay to inspect stock, camera results, and financial risk.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode("floor")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium",
                viewMode === "floor"
                  ? "bg-slate-900 text-white dark:bg-emerald-600"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Floor Layout
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium",
                viewMode === "list"
                  ? "bg-slate-900 text-white dark:bg-emerald-600"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
              )}
            >
              <List className="h-3.5 w-3.5" />
              List View
            </button>
          </div>
          <Button size="sm" onClick={() => navigate("/scanner?shelf=A3")}>
            <ScanLine className="h-3.5 w-3.5" />
            Scan Shelf
          </Button>
        </div>
      </div>

      {/* Status Color Legend & Filters */}
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center gap-3 border-b border-slate-100 pb-3 text-xs dark:border-slate-800">
          <span className="font-medium text-slate-500 dark:text-slate-400">Condition Legend:</span>
          {[
            { label: "Healthy Stock", color: "bg-emerald-500" },
            { label: "Low Stock", color: "bg-amber-500" },
            { label: "Critical Stock", color: "bg-red-500" },
            { label: "Not Inspected / Unsupported", color: "bg-slate-400" },
            { label: "Verification Required", color: "bg-purple-500" },
          ].map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <span className={cn("h-2.5 w-2.5 rounded-full", item.color)} />
              {item.label}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">Search Shelf</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search A1, Soft Drinks, Dairy..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
            <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">Shelf Condition</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">All Conditions</option>
              <option value="Healthy">Healthy</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Critical">Critical</option>
              <option value="Not Inspected">Not Inspected</option>
              <option value="Verification Required">Verification Required</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">Sort By</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="shelf_code">Floor Position (A1 → A10)</option>
              <option value="availability">Availability % (Lowest First)</option>
              <option value="revenue_risk">Estimated Revenue Risk (Highest First)</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Content */}
      {shelvesQ.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <SkeletonBlock key={idx} className="h-56" />
          ))}
        </div>
      ) : shelves.length === 0 ? (
        <EmptyState
          icon={Store}
          title="No shelves match your filters"
          description="Try clearing your search or category filter, or add new shelves under Shelf Management."
        />
      ) : viewMode === "floor" ? (
        <div className="space-y-6">
          {shelvesByRow.map((rowGroup) => (
            <div key={rowGroup.rowNum} className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {rowGroup.label}
                </h2>
                <span className="text-[11px] text-slate-400">{rowGroup.items.length} Shelf Bay(s)</span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {rowGroup.items.map((shelf) => {
                  const tokens = getShelfColorTokens(shelf.status_color);
                  return (
                    <button
                      key={shelf.shelf_code}
                      type="button"
                      onClick={() => navigate(`/shelves/${shelf.shelf_code}`)}
                      className={cn(
                        "group flex flex-col justify-between rounded-lg border-2 bg-white p-3.5 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md dark:bg-slate-900",
                        tokens.border,
                        tokens.tint
                      )}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[11px] font-bold text-white dark:bg-slate-700">
                                {shelf.shelf_code}
                              </span>
                              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                {shelf.aisle_zone}
                              </span>
                            </div>
                            <h3 className="mt-1 text-sm font-semibold text-slate-900 group-hover:underline dark:text-slate-100">
                              {shelf.name}
                            </h3>
                          </div>
                          <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-700 dark:group-hover:text-slate-200" />
                        </div>

                        <ShelfRackIllustration
                          statusColor={shelf.status_color}
                          availabilityPct={shelf.availability_pct}
                          aiSupported={shelf.ai_supported}
                        />

                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <ShelfStatusBadge healthStatus={shelf.health_status} statusColor={shelf.status_color} />
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {shelf.ai_supported ? (
                              <>
                                <Cpu className="h-3 w-3 text-emerald-600" />
                                YOLO AI
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3 w-3 text-slate-500" />
                                Manual Audit
                              </>
                            )}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 space-y-1.5 border-t border-slate-200/70 pt-2.5 text-xs dark:border-slate-800">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 dark:text-slate-400">Availability</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {shelf.availability_pct !== null ? `${shelf.availability_pct.toFixed(1)}%` : "—"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 dark:text-slate-400">Revenue Risk</span>
                          <span
                            className={cn(
                              "font-semibold",
                              shelf.estimated_revenue_loss > 0
                                ? "text-red-600 dark:text-red-400"
                                : "text-slate-700 dark:text-slate-300"
                            )}
                          >
                            {formatCurrency(shelf.estimated_revenue_loss, sym)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">Last Scan</span>
                          <span className="truncate text-slate-500 dark:text-slate-400">
                            {shelf.last_inspected_at ? formatDateTime(shelf.last_inspected_at) : "Never"}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Shelf</th>
                  <th className="px-4 py-3">Category & Zone</th>
                  <th className="px-4 py-3">Model Mode</th>
                  <th className="px-4 py-3">Availability</th>
                  <th className="px-4 py-3">Stock Condition</th>
                  <th className="px-4 py-3">Est. Revenue Risk</th>
                  <th className="px-4 py-3">Last Inspected</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {shelves.map((shelf) => (
                  <tr
                    key={shelf.shelf_code}
                    onClick={() => navigate(`/shelves/${shelf.shelf_code}`)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      <span className="mr-2 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white dark:bg-slate-700">
                        {shelf.shelf_code}
                      </span>
                      {shelf.name}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {shelf.category_name} <span className="text-slate-400">• {shelf.aisle_zone}</span>
                    </td>
                    <td className="px-4 py-3">
                      {shelf.ai_supported ? (
                        <span className="text-emerald-700 dark:text-emerald-400">YOLO AI ({shelf.supported_classes.join(", ")})</span>
                      ) : (
                        <span className="text-slate-500">Manual Stock Audit</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      {shelf.availability_pct !== null ? `${shelf.availability_pct.toFixed(1)}%` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <ShelfStatusBadge healthStatus={shelf.health_status} statusColor={shelf.status_color} />
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {formatCurrency(shelf.estimated_revenue_loss, sym)}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {shelf.last_inspected_at ? formatDateTime(shelf.last_inspected_at) : "Never"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="font-medium text-emerald-600 hover:underline dark:text-emerald-400">
                        Open Shelf →
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
