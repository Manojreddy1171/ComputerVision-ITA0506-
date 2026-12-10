import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, Download, FileSpreadsheet, FileText, Layers } from "lucide-react";
import { api } from "../services/api";
import { formatCurrency, formatDateTime } from "../utils/format";
import { Card, CardHeader, EmptyState, SkeletonBlock } from "../components/ui/Primitives";

export function ReportsPage() {
  const [selectedShelf, setSelectedShelf] = useState("A3");
  const shelvesQ = useQuery({ queryKey: ["shelves"], queryFn: () => api.listShelves() });
  const listQ = useQuery({
    queryKey: ["inspections", "reports"],
    queryFn: () => api.listInspections({ page: 1, page_size: 25 }),
  });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const sym = settingsQ.data?.currency_symbol || "₹";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Store-Wide, Shelf-Wise &amp; Inspection Reports
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Download store-wide supermarket executive summaries, individual aisle reports, or inspection-level CSV &amp; PDF exports.
        </p>
      </div>

      {/* Store-Wide & Shelf-Wise Export Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Store-Wide Executive Summary"
            description="Aggregates latest inspection status and financial risk across all active supermarket shelves"
            action={<Building2 className="h-4 w-4 text-emerald-600" />}
          />
          <div className="flex flex-wrap items-center gap-3 p-5">
            <a
              href={api.storeReportUrl("csv")}
              download
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Download Store CSV
            </a>
            <a
              href={api.storeReportUrl("pdf")}
              download
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-emerald-600"
            >
              <Download className="h-4 w-4" />
              Download Store PDF
            </a>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Shelf-Specific Export"
            description="Export assigned product catalogue, shortages, and revenue risk for a single aisle shelf"
            action={<Layers className="h-4 w-4 text-slate-500" />}
          />
          <div className="flex flex-wrap items-center gap-3 p-5">
            <select
              value={selectedShelf}
              onChange={(e) => setSelectedShelf(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {(shelvesQ.data || []).map((s) => (
                <option key={s.shelf_code} value={s.shelf_code}>
                  {s.shelf_code} — {s.name}
                </option>
              ))}
            </select>
            <a
              href={api.shelfReportUrl(selectedShelf, "csv")}
              download
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Shelf CSV
            </a>
            <a
              href={api.shelfReportUrl(selectedShelf, "pdf")}
              download
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-emerald-600"
            >
              <Download className="h-4 w-4" />
              Shelf PDF
            </a>
          </div>
        </Card>
      </div>

      {/* Inspection-Level Registry */}
      {listQ.isLoading ? (
        <SkeletonBlock className="h-64 w-full" />
      ) : (listQ.data?.items || []).length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No individual inspection reports yet"
          description="Complete an AI shelf scan or Manual Stock Audit to generate inspection-level CSV and PDF reports."
        />
      ) : (
        <Card>
          <CardHeader
            title="Inspection-Level Report Registry"
            description="Individual AI scan and manual audit snapshots with full visual and financial attribution"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Shelf</th>
                  <th className="px-4 py-2.5 font-medium">Inspection ID</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Items</th>
                  <th className="px-4 py-2.5 font-medium">Availability</th>
                  <th className="px-4 py-2.5 font-medium">Est. Revenue Risk</th>
                  <th className="px-4 py-2.5 font-medium">Timestamp</th>
                  <th className="px-4 py-2.5 font-medium text-right">Downloads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(listQ.data?.items || []).map((insp) => (
                  <tr key={insp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-300">
                      <span className="mr-1.5 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white dark:bg-slate-700">
                        {insp.shelf_code}
                      </span>
                      {insp.shelf_name}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {insp.inspection_code}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {insp.inspection_type === "ai_yolo" ? "AI Vision" : "Manual Audit"}
                    </td>
                    <td className="px-4 py-3">{insp.total_detected_items}</td>
                    <td className="px-4 py-3">{insp.overall_availability_pct}%</td>
                    <td className="px-4 py-3 font-semibold text-red-600 dark:text-red-400">
                      {formatCurrency(insp.total_revenue_at_risk, sym)}
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDateTime(insp.created_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <a
                          href={api.reportDownloadUrl(insp.id, "csv")}
                          download
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          CSV
                        </a>
                        <a
                          href={api.reportDownloadUrl(insp.id, "pdf")}
                          download
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-emerald-600"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </a>
                      </div>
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
