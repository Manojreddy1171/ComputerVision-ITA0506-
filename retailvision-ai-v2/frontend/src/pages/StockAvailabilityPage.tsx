import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Boxes, Search } from "lucide-react";
import { api } from "../services/api";
import { formatDateTime } from "../utils/format";
import { Card, CardHeader, ConditionBadge, EmptyState, SkeletonBlock } from "../components/ui/Primitives";

export function StockAvailabilityPage() {
  const [search, setSearch] = useState("");
  const [condition, setCondition] = useState("all");
  const [shelfFilter, setShelfFilter] = useState("all");

  const shelvesQ = useQuery({ queryKey: ["shelves"], queryFn: () => api.listShelves() });
  const invQ = useQuery({
    queryKey: ["inventory-status", shelfFilter, search, condition],
    queryFn: () => api.inventoryStatus({ shelf_code: shelfFilter, search: search || undefined, condition }),
  });

  const inspection = invQ.data?.inspection;
  const items = invQ.data?.items || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Shelf Stock Availability
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Latest confirmed visible shelf inventory compared against minimum thresholds and target quantities.
        </p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <strong>Inventory Scope:</strong> Detected counts represent <strong>visible front-facing shelf stock</strong>{" "}
        from the latest inspection{inspection ? ` (${inspection.inspection_code} · ${formatDateTime(inspection.created_at)})` : ""},
        not backroom or total warehouse inventory.
      </div>

      <Card className="p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-56 flex-1">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter products..."
              className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={shelfFilter}
            onChange={(e) => setShelfFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">All Inspected Shelves</option>
            {(shelvesQ.data || []).map((s) => (
              <option key={s.shelf_code} value={s.shelf_code}>
                {s.shelf_code} — {s.name}
              </option>
            ))}
          </select>
          <select
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">All Stock Conditions</option>
            <option value="Available">Available</option>
            <option value="Low Stock">Low Stock</option>
            <option value="Out of Stock">Out of Stock</option>
            <option value="Verification Required">Verification Required</option>
          </select>
        </div>
      </Card>

      {invQ.isLoading ? (
        <SkeletonBlock className="h-64 w-full" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No shelf stock records match your filter"
          description="Run a shelf scan or reset the search/condition filter."
        />
      ) : (
        <Card>
          <CardHeader
            title="Latest Confirmed Product Availability"
            description={
              inspection
                ? `Inspection ${inspection.inspection_code} · Model: ${inspection.model_mode.toUpperCase()}`
                : undefined
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Shelf</th>
                  <th className="px-4 py-2.5 font-medium">Product</th>
                  <th className="px-4 py-2.5 font-medium">Detected Visible</th>
                  <th className="px-4 py-2.5 font-medium">Target / Min</th>
                  <th className="px-4 py-2.5 font-medium">Shortage</th>
                  <th className="px-4 py-2.5 font-medium">Availability</th>
                  <th className="px-4 py-2.5 font-medium">Avg Confidence</th>
                  <th className="px-4 py-2.5 font-medium">Condition</th>
                  <th className="px-4 py-2.5 font-medium">Recommended Restock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((item, idx) => (
                  <tr key={`${item.shelf_code || "S"}-${item.product_name}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      {item.shelf_code ? (
                        <Link
                          to={`/shelves/${item.shelf_code}`}
                          className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white hover:bg-emerald-600 dark:bg-slate-700"
                        >
                          {item.shelf_code}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {item.product_name}
                    </td>
                    <td className="px-4 py-3 font-medium">{item.detected_quantity}</td>
                    <td className="px-4 py-3">
                      {item.target_quantity} / {item.min_threshold}
                    </td>
                    <td className="px-4 py-3">{item.shortage_quantity}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className={`h-full ${
                              item.availability_pct >= 80
                                ? "bg-emerald-500"
                                : item.availability_pct >= 40
                                ? "bg-amber-500"
                                : "bg-red-500"
                            }`}
                            style={{ width: `${Math.min(item.availability_pct, 100)}%` }}
                          />
                        </div>
                        <span>{item.availability_pct}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {item.avg_confidence !== null ? `${(item.avg_confidence * 100).toFixed(1)}%` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <ConditionBadge condition={item.stock_condition} />
                    </td>
                    <td className="px-4 py-3 font-medium">{item.recommended_restock_qty} units</td>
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
