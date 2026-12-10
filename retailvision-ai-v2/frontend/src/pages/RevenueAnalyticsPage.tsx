import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Calculator, Download, IndianRupee, ShieldCheck, TrendingDown, Upload } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { formatCurrency } from "../utils/format";
import { Card, CardHeader, KpiCard, RiskBadge } from "../components/ui/Primitives";
import {
  InspectionTrendChart,
  RevenueRiskChart,
  ScenarioComparisonChart,
} from "../components/charts/AnalyticsCharts";

interface EditableRow {
  product_id: number | null;
  product_name: string;
  detected_quantity: number;
  selling_price: number;
  cost_price: number | null;
  hourly_demand: number;
  demand_source: string;
  is_reliable: boolean;
}

export function RevenueAnalyticsPage() {
  const queryClient = useQueryClient();
  const { isAdmin, openLoginModal } = useAuth();
  const { notify } = useToast();

  const summaryQ = useQuery({ queryKey: ["dashboard-summary", "rev"], queryFn: () => api.dashboardSummary() });
  const trendsQ = useQuery({ queryKey: ["dashboard-trends", "rev"], queryFn: () => api.dashboardTrends() });
  const salesQ = useQuery({ queryKey: ["sales"], queryFn: api.listSales });

  const [duration, setDuration] = useState(5);
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [salesProductId, setSalesProductId] = useState<string>("");
  const [salesUnits, setSalesUnits] = useState<string>("12");
  const [salesHours, setSalesHours] = useState<string>("8");

  const productsQ = useQuery({ queryKey: ["products", "rev"], queryFn: () => api.listProducts({ status: "active" }) });

  useEffect(() => {
    if (!salesProductId && productsQ.data && productsQ.data.length > 0) {
      setSalesProductId(String(productsQ.data[0].id));
    }
  }, [productsQ.data, salesProductId]);

  useEffect(() => {
    if (summaryQ.data?.revenue_breakdown && summaryQ.data.revenue_breakdown.length > 0) {
      const firstDur = summaryQ.data.revenue_breakdown[0].restocking_duration_hours;
      setDuration(firstDur || 5);
      setRows(
        summaryQ.data.revenue_breakdown.map((r) => ({
          product_id: r.product_id ?? null,
          product_name: r.product_name,
          detected_quantity: r.detected_quantity,
          selling_price: r.selling_price_snapshot,
          cost_price: r.cost_price_snapshot,
          hourly_demand: r.hourly_demand_snapshot,
          demand_source: r.demand_source,
          is_reliable: r.is_reliable_estimate,
        }))
      );
    }
  }, [summaryQ.data]);

  const allInputsValid =
    rows.length > 0 &&
    rows.every((r) => r.selling_price > 0 && r.hourly_demand >= 0 && r.detected_quantity >= 0);

  const calcQ = useQuery({
    queryKey: ["revenue-calc", duration, rows],
    queryFn: () =>
      api.calculateRevenue({
        restocking_duration_hours: duration,
        items: rows,
      }),
    enabled: allInputsValid,
  });

  const scenarioQ = useQuery({
    queryKey: ["revenue-scenarios", rows],
    queryFn: () =>
      api.revenueScenarios({
        durations: [1, 2, 4, 5, 8, 12, 24, 48],
        items: rows,
      }),
    enabled: allInputsValid,
  });

  const manualSalesMutation = useMutation({
    mutationFn: () =>
      api.addSalesRecord({
        product_id: parseInt(salesProductId, 10),
        units_sold: parseFloat(salesUnits),
        hours_observed: parseFloat(salesHours),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sales"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      notify("success", "Sales record logged", "Historical demand dataset updated.");
    },
    onError: (err) => {
      notify("error", "Save failed", err instanceof Error ? err.message : "Invalid sales record");
    },
  });

  const csvUploadMutation = useMutation({
    mutationFn: (file: File) => api.importSalesCsv(file),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["sales"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      notify("success", "Sales history imported", `Inserted ${res.inserted} record(s).`);
    },
    onError: (err) => {
      notify("error", "Import failed", err instanceof Error ? err.message : "Invalid CSV");
    },
  });

  const sym = calcQ.data?.currency_symbol || summaryQ.data?.currency_symbol || "₹";
  const computed = calcQ.data;
  const latestInspId = summaryQ.data?.recent_inspections?.[0]?.id;

  const updateRow = (idx: number, field: keyof EditableRow, value: number) => {
    setRows((prev) =>
      prev.map((r, i) =>
        i === idx
          ? {
              ...r,
              [field]: Number.isNaN(value) ? 0 : value,
              demand_source: field === "hourly_demand" ? "manual_config" : r.demand_source,
            }
          : r
      )
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Revenue Loss Estimation &amp; Financial Risk Analytics
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Dynamic demand-driven revenue risk modeling tied directly to detected visible shelf inventory.
          </p>
        </div>
        {latestInspId && (
          <a
            href={api.reportDownloadUrl(latestInspId, "csv")}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Export Financial CSV
          </a>
        )}
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        <p>
          <strong>Analytical Disclaimer:</strong> Figures below represent <strong>estimated potential revenue at risk</strong>{" "}
          (<code>Unmet Demand × Selling Price</code>) based on detected visible shelf quantities and configured/historical
          hourly demand assumptions — not actual recorded accounting loss.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Est. Revenue at Risk"
          value={formatCurrency(computed?.total_estimated_revenue_loss ?? 0, sym)}
          subtext={`Over ${duration}h restocking duration`}
          icon={IndianRupee}
          tone={(computed?.total_estimated_revenue_loss ?? 0) > 0 ? "red" : "emerald"}
        />
        <KpiCard
          label="Estimated Unmet Demand"
          value={`${computed?.total_unmet_demand ?? 0} units`}
          subtext="Demand exceeding visible shelf stock"
          icon={TrendingDown}
          tone={(computed?.total_unmet_demand ?? 0) > 0 ? "amber" : "emerald"}
        />
        <KpiCard
          label="Highest Risk Product"
          value={computed?.highest_risk_product || "None"}
          subtext="Priority #1 for replenishment"
          icon={Calculator}
        />
        <KpiCard
          label="Potential Protected Revenue"
          value={formatCurrency(computed?.total_protected_revenue ?? 0, sym)}
          subtext={`Est. profit protected: ${formatCurrency(computed?.total_estimated_profit_loss ?? 0, sym)}`}
          icon={ShieldCheck}
          tone="emerald"
        />
      </div>

      {/* Interactive Simulator */}
      <Card>
        <CardHeader
          title="Interactive What-If Demand & Restocking Simulator"
          description="Adjust restocking duration (1–48 hrs), selling prices, and hourly demand rates to recalculate live risk"
        />
        <div className="space-y-4 p-5">
          <div className="max-w-md">
            <div className="flex justify-between text-xs font-medium">
              <span>Restocking Duration Window</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">{duration} hours</span>
            </div>
            <input
              type="range"
              min={1}
              max={48}
              step={1}
              value={duration}
              onChange={(e) => setDuration(parseInt(e.target.value, 10))}
              className="mt-2 w-full accent-slate-900 dark:accent-emerald-500"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-3 py-2 font-medium">Priority</th>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 font-medium">Shelf Qty</th>
                  <th className="px-3 py-2 font-medium">Selling Price ({sym})</th>
                  <th className="px-3 py-2 font-medium">Demand/hr</th>
                  <th className="px-3 py-2 font-medium">Assumption Source</th>
                  <th className="px-3 py-2 font-medium">Exp. Demand</th>
                  <th className="px-3 py-2 font-medium">Unmet</th>
                  <th className="px-3 py-2 font-medium">Est. Rev Loss</th>
                  <th className="px-3 py-2 font-medium">Est. Profit Loss</th>
                  <th className="px-3 py-2 font-medium">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(computed?.items || []).map((item) => {
                  const rowIdx = rows.findIndex((r) => r.product_name === item.product_name);
                  const row = rows[rowIdx];
                  return (
                    <tr key={item.product_name}>
                      <td className="px-3 py-2.5 font-semibold">#{item.priority_rank}</td>
                      <td className="px-3 py-2.5 font-medium">{item.product_name}</td>
                      <td className="px-3 py-2.5">
                        {row && (
                          <input
                            type="number"
                            min={0}
                            value={row.detected_quantity}
                            onChange={(e) => updateRow(rowIdx, "detected_quantity", parseInt(e.target.value, 10))}
                            className="w-16 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                          />
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {row && (
                          <input
                            type="number"
                            min={1}
                            step="1"
                            value={row.selling_price}
                            onChange={(e) => updateRow(rowIdx, "selling_price", parseFloat(e.target.value))}
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                          />
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {row && (
                          <input
                            type="number"
                            min={0}
                            step="0.1"
                            value={row.hourly_demand}
                            onChange={(e) => updateRow(rowIdx, "hourly_demand", parseFloat(e.target.value))}
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                          />
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-slate-500">
                        {item.demand_source.replace("_", " ")}
                      </td>
                      <td className="px-3 py-2.5">{item.expected_demand}</td>
                      <td className="px-3 py-2.5">{item.unmet_demand}</td>
                      <td className="px-3 py-2.5 font-semibold text-red-600 dark:text-red-400">
                        {formatCurrency(item.potential_revenue_loss, sym)}
                      </td>
                      <td className="px-3 py-2.5">
                        {formatCurrency(item.potential_profit_loss, sym)}
                      </td>
                      <td className="px-3 py-2.5">
                        <RiskBadge level={item.risk_level} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Card>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Revenue Risk by Product" description="Comparison of revenue vs profit exposure" />
          <div className="p-4">
            {computed && <RevenueRiskChart items={computed.items} currencySymbol={sym} />}
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Restocking Delay Scenario Analysis (1h – 48h)"
            description="Impact of replenishment delay on projected financial exposure"
          />
          <div className="p-4">
            {scenarioQ.data && (
              <ScenarioComparisonChart scenarios={scenarioQ.data.scenarios} currencySymbol={sym} />
            )}
          </div>
        </Card>
      </div>

      {/* Historical Revenue Trend + Sales CSV Import */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Historical Revenue-Risk Trend" description="Across stored shelf inspections" />
          <div className="p-4">
            {trendsQ.data && (
              <InspectionTrendChart points={trendsQ.data.points} currencySymbol={sym} />
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Historical Sales Data Entry & CSV Import" description="Derives hourly demand from sales records" />
          <div className="space-y-3 p-4 text-xs">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!isAdmin) return openLoginModal();
                manualSalesMutation.mutate();
              }}
              className="grid grid-cols-3 gap-2 rounded-md border border-slate-200 p-2.5 dark:border-slate-700"
            >
              <select
                value={salesProductId}
                onChange={(e) => setSalesProductId(e.target.value)}
                className="col-span-3 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {(productsQ.data || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="0"
                step="0.5"
                value={salesUnits}
                onChange={(e) => setSalesUnits(e.target.value)}
                placeholder="Units"
                className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                min="0.5"
                step="0.5"
                value={salesHours}
                onChange={(e) => setSalesHours(e.target.value)}
                placeholder="Hours"
                className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="submit"
                disabled={manualSalesMutation.isPending}
                className="rounded bg-slate-900 px-2 py-1 text-xs font-medium text-white hover:bg-slate-800 dark:bg-emerald-600"
              >
                Add Entry
              </button>
            </form>
            <p className="text-slate-500 dark:text-slate-400">
              Or upload CSV (<code>product_name, units_sold, hours_observed, date</code>). When 3+ records exist,
              hourly rate updates automatically.
            </p>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Upload className="h-3.5 w-3.5" />
              Import Sales CSV
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (!isAdmin) {
                    openLoginModal();
                    return;
                  }
                  csvUploadMutation.mutate(file);
                }}
              />
            </label>
            <div className="max-h-44 overflow-y-auto border-t border-slate-100 pt-2 dark:border-slate-800">
              <p className="mb-1.5 font-medium text-slate-700 dark:text-slate-300">
                Recent Sales Records ({salesQ.data?.length || 0})
              </p>
              {(salesQ.data || []).slice(0, 6).map((s) => (
                <div key={s.id} className="flex justify-between py-1 text-[11px] text-slate-500">
                  <span>
                    {s.product_name} ({s.units_sold}u / {s.hours_observed}h)
                  </span>
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {s.derived_hourly_rate}/hr
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
