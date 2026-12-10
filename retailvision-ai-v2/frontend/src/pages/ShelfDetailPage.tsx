import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Boxes,
  ClipboardCheck,
  Cpu,
  Download,
  History,
  Image as ImageIcon,
  IndianRupee,
  Package,
  ScanLine,
  UserCheck,
} from "lucide-react";
import { api } from "../services/api";
import { useToast } from "../hooks/useToast";
import { formatCurrency, formatDateTime } from "../utils/format";
import {
  Button,
  Card,
  CardHeader,
  ConditionBadge,
  EmptyState,
  KpiCard,
  Modal,
  RiskBadge,
  ShelfStatusBadge,
  SkeletonBlock,
} from "../components/ui/Primitives";
import { SampleGallerySection } from "../components/samples/SampleGallerySection";

export function ShelfDetailPage() {
  const { shelfCode = "A3" } = useParams<{ shelfCode: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const [auditOpen, setAuditOpen] = useState(false);
  const [auditCounts, setAuditCounts] = useState<Record<number, number>>({});
  const [auditNotes, setAuditNotes] = useState("");

  const shelfQ = useQuery({
    queryKey: ["shelf", shelfCode],
    queryFn: () => api.getShelf(shelfCode),
  });

  const settingsQ = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

  const shelfSamplesQ = useQuery({
    queryKey: ["samples", shelfCode],
    queryFn: () => api.samples({ shelf_id: shelfCode }),
  });

  const shelf = shelfQ.data;
  const sym = settingsQ.data?.currency_symbol || "₹";

  useEffect(() => {
    if (shelf) {
      const initial: Record<number, number> = {};
      const stockByPid = new Map(
        (shelf.latest_inspection?.stock_results || []).map((sr) => [sr.product_id, sr.detected_quantity])
      );
      for (const ap of shelf.assigned_products) {
        initial[ap.product_id] = stockByPid.get(ap.product_id) ?? ap.target_quantity;
      }
      setAuditCounts(initial);
    }
  }, [shelf]);

  const auditMut = useMutation({
    mutationFn: () => {
      if (!shelf) throw new Error("Shelf not loaded");
      return api.submitManualAudit({
        shelf_code: shelf.shelf_code,
        notes: auditNotes || undefined,
        items: shelf.assigned_products.map((ap) => ({
          product_id: ap.product_id,
          verified_quantity: Math.max(0, Number(auditCounts[ap.product_id] ?? 0)),
        })),
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["shelf", shelfCode] });
      queryClient.invalidateQueries({ queryKey: ["shelves"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      queryClient.invalidateQueries({ queryKey: ["inspections"] });
      setAuditOpen(false);
      setAuditNotes("");
      notify("success", `Audit saved for ${res.shelf_code}`, `Recorded inspection ${res.inspection_code}.`);
    },
    onError: (err) => {
      notify("error", "Manual audit failed", err instanceof Error ? err.message : "Could not submit audit");
    },
  });

  if (shelfQ.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-24" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  if (shelfQ.isError || !shelf) {
    return (
      <EmptyState
        icon={Package}
        title={`Shelf "${shelfCode}" not found`}
        description="The requested supermarket shelf code does not exist or could not be loaded."
        action={
          <Button onClick={() => navigate("/store")}>
            <ArrowLeft className="h-4 w-4" />
            Back to Store Overview
          </Button>
        }
      />
    );
  }

  const latest = shelf.latest_inspection;
  const stockByPid = new Map((latest?.stock_results || []).map((s) => [s.product_id, s]));

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <Link
            to="/store"
            className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Store Overview
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-md bg-slate-900 px-2.5 py-1 text-sm font-bold text-white dark:bg-emerald-600">
              {shelf.shelf_code}
            </span>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {shelf.name}
            </h1>
            <ShelfStatusBadge healthStatus={shelf.health_status} statusColor={shelf.status_color} />
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {shelf.category_name} • {shelf.aisle_zone} •{" "}
            {shelf.ai_supported
              ? `AI Model Active: ${shelf.model_name || "YOLOv8n Custom"} (${shelf.supported_classes.join(", ")})`
              : "No custom YOLO model bound — supports Manual Physical Stock Audits"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {shelf.ai_supported && (
            <Button onClick={() => navigate(`/scanner?shelf=${shelf.shelf_code}`)}>
              <ScanLine className="h-4 w-4" />
              Scan Shelf (AI)
            </Button>
          )}
          <Button
            variant={shelf.ai_supported ? "secondary" : "primary"}
            onClick={() => setAuditOpen(true)}
            disabled={shelf.assigned_products.length === 0}
          >
            <ClipboardCheck className="h-4 w-4" />
            Record Manual Stock Audit
          </Button>
          <a
            href={api.shelfReportUrl(shelf.shelf_code, "csv")}
            download
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </a>
          <a
            href={api.shelfReportUrl(shelf.shelf_code, "pdf")}
            download
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            PDF Report
          </a>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Shelf Availability"
          value={shelf.availability_pct !== null ? `${shelf.availability_pct.toFixed(1)}%` : "Not Inspected"}
          subtext={latest ? `Last scan: ${formatDateTime(latest.created_at)}` : "Awaiting first scan or manual audit"}
          icon={Boxes}
          tone={shelf.status_color === "green" ? "emerald" : shelf.status_color === "amber" ? "amber" : shelf.status_color === "red" ? "red" : "default"}
        />
        <KpiCard
          label="Visible / Target Stock"
          value={`${shelf.detected_stock_total} / ${shelf.target_stock_total}`}
          subtext={`${shelf.assigned_product_count} assigned SKU(s)`}
          icon={Package}
        />
        <KpiCard
          label="Estimated Revenue Risk"
          value={formatCurrency(shelf.estimated_revenue_loss, sym)}
          subtext={shelf.highest_risk_product ? `Highest risk: ${shelf.highest_risk_product}` : "No projected unmet demand"}
          icon={IndianRupee}
          tone={shelf.estimated_revenue_loss > 0 ? "red" : "default"}
        />
        <KpiCard
          label="Detection Mode & Priority"
          value={shelf.ai_supported ? "YOLO AI Enabled" : "Manual Audit"}
          subtext={shelf.restocking_priority ? `Store Restocking Priority #${shelf.restocking_priority}` : "No urgent shelf queue"}
          icon={shelf.ai_supported ? Cpu : UserCheck}
        />
      </div>

      {/* Visual Inspection Images */}
      <Card>
        <CardHeader
          title="Latest Visual Inspection"
          description={
            latest
              ? `${latest.inspection_code} • Type: ${latest.inspection_type === "ai_yolo" ? "Automated YOLO Vision" : "Manual Physical Audit"}`
              : "No image inspection recorded for this shelf yet."
          }
        />
        <div className="p-5">
          {latest && latest.original_image_url ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-500">Original Shelf Image</p>
                <img
                  src={latest.original_image_url}
                  alt={`${shelf.shelf_code} original`}
                  className="max-h-72 w-full rounded-md border border-slate-200 object-contain dark:border-slate-700"
                />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-500">Annotated AI Detection Output</p>
                <img
                  src={latest.annotated_image_url || latest.original_image_url}
                  alt={`${shelf.shelf_code} annotated`}
                  className="max-h-72 w-full rounded-md border border-slate-200 object-contain dark:border-slate-700"
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-slate-300 py-10 text-center dark:border-slate-700">
              <ImageIcon className="mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {latest?.inspection_type === "manual_audit"
                  ? `Latest record (${latest.inspection_code}) was submitted via Verified Manual Stock Audit.`
                  : "No shelf photograph inspected yet."}
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                {shelf.ai_supported
                  ? "Use Scan Shelf (AI) to upload or capture a photograph for automated YOLO detection."
                  : "This aisle does not have a trained YOLO model yet. Use Record Manual Stock Audit to update shelf availability and revenue risk."}
              </p>
            </div>
          )}
        </div>
      </Card>

      {/* Shelf Demo Sample Scenarios */}
      {(shelfSamplesQ.data?.samples || []).length > 0 && (
        <SampleGallerySection
          samples={shelfSamplesQ.data?.samples || []}
          onSelectSample={(sample) =>
            navigate(`/scanner?shelf=${encodeURIComponent(shelf.shelf_code)}&sample=${encodeURIComponent(sample.name)}`)
          }
          title={`Shelf ${shelf.shelf_code} Sample Scenarios`}
          description="Select a Healthy, Low Stock, or Critical sample image to load into Shelf Scanner & Analysis."
          showFilters={false}
          shelfFilterDefault={shelf.shelf_code}
        />
      )}

      {/* Assigned Product Catalogue & Stock Performance */}
      <Card>
        <CardHeader
          title="Assigned Product Catalogue & Shelf Stock"
          description="Product-wise detected/audited counts compared against this shelf's minimum thresholds and target quantities."
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Detected / Audited</th>
                <th className="px-4 py-3">Target / Min</th>
                <th className="px-4 py-3">Shortage</th>
                <th className="px-4 py-3">Availability</th>
                <th className="px-4 py-3">Confidence</th>
                <th className="px-4 py-3">Condition</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {shelf.assigned_products.map((ap) => {
                const sr = stockByPid.get(ap.product_id);
                return (
                  <tr key={ap.assignment_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{ap.sku}</td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{ap.product_name}</td>
                    <td className="px-4 py-3">{formatCurrency(ap.selling_price, sym)}</td>
                    <td className="px-4 py-3 font-semibold">{sr ? sr.detected_quantity : "—"}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {ap.target_quantity} / {ap.min_threshold}
                    </td>
                    <td className="px-4 py-3 font-semibold text-red-600 dark:text-red-400">
                      {sr ? sr.shortage_quantity : "—"}
                    </td>
                    <td className="px-4 py-3">{sr ? `${sr.availability_pct.toFixed(1)}%` : "—"}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {sr?.avg_confidence != null ? `${(sr.avg_confidence * 100).toFixed(1)}%` : latest?.inspection_type === "manual_audit" ? "Manual" : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {sr ? <ConditionBadge condition={sr.stock_condition} /> : <span className="text-slate-400">Not Inspected</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Revenue Estimation & Restocking Recommendations */}
      {latest && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Shelf Revenue Loss Estimation"
              description="Calculated from expected restocking duration demand vs visible shelf quantity."
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Rank</th>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5">Exp. Demand</th>
                    <th className="px-4 py-2.5">Unmet</th>
                    <th className="px-4 py-2.5">Est. Loss</th>
                    <th className="px-4 py-2.5">Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {latest.revenue_estimates.map((re) => (
                    <tr key={re.product_name}>
                      <td className="px-4 py-2.5 font-semibold">#{re.priority_rank}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{re.product_name}</td>
                      <td className="px-4 py-2.5">{re.expected_demand.toFixed(1)}</td>
                      <td className="px-4 py-2.5">{re.unmet_demand.toFixed(1)}</td>
                      <td className="px-4 py-2.5 font-semibold">{formatCurrency(re.potential_revenue_loss, sym)}</td>
                      <td className="px-4 py-2.5">
                        <RiskBadge level={re.risk_level} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Restocking Recommendations"
              description="Actionable shelf replenishment steps prioritized by revenue risk."
            />
            <div className="divide-y divide-slate-100 p-4 dark:divide-slate-800">
              {latest.restocking_tasks.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">All assigned products meet minimum shelf thresholds.</p>
              ) : (
                latest.restocking_tasks.map((task) => (
                  <div key={task.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Priority #{task.priority_rank}: {task.product_name} (+{task.recommended_quantity} units)
                      </span>
                      <RiskBadge level={task.risk_level} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{task.recommendation_message}</p>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Inspection History */}
      <Card>
        <CardHeader
          title={`Shelf ${shelf.shelf_code} Inspection History`}
          description="Historical scans and manual audits stored exclusively for this shelf."
          action={<History className="h-4 w-4 text-slate-400" />}
        />
        {shelf.inspection_history.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">No historical inspections recorded for {shelf.shelf_code}.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Items</th>
                  <th className="px-4 py-2.5">Availability</th>
                  <th className="px-4 py-2.5">Health</th>
                  <th className="px-4 py-2.5">Revenue Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {shelf.inspection_history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px] font-medium">{h.inspection_code}</td>
                    <td className="px-4 py-2.5">{h.inspection_type === "ai_yolo" ? "AI Vision" : "Manual Audit"}</td>
                    <td className="px-4 py-2.5 text-slate-500">{formatDateTime(h.created_at)}</td>
                    <td className="px-4 py-2.5">{h.total_detected_items}</td>
                    <td className="px-4 py-2.5">{h.overall_availability_pct.toFixed(1)}%</td>
                    <td className="px-4 py-2.5">{h.shelf_health_status}</td>
                    <td className="px-4 py-2.5 font-semibold">{formatCurrency(h.total_revenue_at_risk, sym)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Manual Stock Audit Modal */}
      <Modal
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        title={`Manual Stock Audit — Shelf ${shelf.shelf_code} (${shelf.name})`}
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enter physically verified front-facing shelf counts for assigned products on Shelf {shelf.shelf_code}. This updates shelf health and store revenue risk immediately.
          </p>
          <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
            {shelf.assigned_products.map((ap) => (
              <div
                key={ap.product_id}
                className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">{ap.product_name}</p>
                  <p className="text-[11px] text-slate-500">
                    Target: {ap.target_quantity} • Min: {ap.min_threshold}
                  </p>
                </div>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={auditCounts[ap.product_id] ?? 0}
                  onChange={(e) =>
                    setAuditCounts((prev) => ({
                      ...prev,
                      [ap.product_id]: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-24 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-right text-sm font-semibold text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            ))}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Audit Notes (Optional)</label>
            <input
              type="text"
              value={auditNotes}
              onChange={(e) => setAuditNotes(e.target.value)}
              placeholder="e.g., Morning floor count check"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAuditOpen(false)}>
              Cancel
            </Button>
            <Button loading={auditMut.isPending} onClick={() => auditMut.mutate()}>
              Save Stock Audit
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
