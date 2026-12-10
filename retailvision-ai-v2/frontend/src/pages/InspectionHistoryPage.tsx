import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ClipboardCheck, Download, Eye, History, Search, Trash2 } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { formatCurrency, formatDateTime } from "../utils/format";
import type { InspectionDetail } from "../types/api";
import { Button, Card, CardHeader, ConditionBadge, EmptyState, Modal, SkeletonBlock } from "../components/ui/Primitives";

export function InspectionHistoryPage() {
  const queryClient = useQueryClient();
  const { isAdmin, openLoginModal } = useAuth();
  const { notify } = useToast();

  const [page, setPage] = useState(1);
  const [shelfFilter, setShelfFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState("all");
  const [qualityFilter, setQualityFilter] = useState("all");

  const [selectedDetail, setSelectedDetail] = useState<InspectionDetail | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const shelvesQ = useQuery({ queryKey: ["shelves"], queryFn: () => api.listShelves() });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const sym = settingsQ.data?.currency_symbol || "₹";

  const listQ = useQuery({
    queryKey: ["inspections", page, shelfFilter, search, modeFilter, qualityFilter],
    queryFn: () =>
      api.listInspections({
        page,
        page_size: 10,
        shelf_code: shelfFilter,
        search: search || undefined,
        model_mode: modeFilter,
        quality_status: qualityFilter,
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteInspection(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["inspections"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      setConfirmDeleteId(null);
      notify("info", "Inspection deleted", res.message);
    },
    onError: (err) => {
      notify("error", "Delete failed", err instanceof Error ? err.message : "Unable to delete inspection");
    },
  });

  const openDetail = async (id: number) => {
    try {
      const detail = await api.getInspection(id);
      setSelectedDetail(detail);
    } catch (err) {
      notify("error", "Load failed", err instanceof Error ? err.message : "Unable to load inspection details");
    }
  };

  const totalPages = Math.max(1, Math.ceil((listQ.data?.total || 0) / 10));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Shelf Inspection History
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Auditable archive of uploaded images, YOLO bounding boxes, stock snapshots, and financial risk estimates.
        </p>
      </div>

      {/* Filter Bar */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-56 flex-1">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by inspection ID, filename, or highest-risk product..."
              className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={shelfFilter}
            onChange={(e) => {
              setShelfFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">All Shelves</option>
            {(shelvesQ.data || []).map((s) => (
              <option key={s.shelf_code} value={s.shelf_code}>
                {s.shelf_code} — {s.name}
              </option>
            ))}
          </select>
          <select
            value={modeFilter}
            onChange={(e) => {
              setModeFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">All Model Modes</option>
            <option value="custom">Custom Model</option>
            <option value="demo">COCO Demo Mode</option>
          </select>
          <select
            value={qualityFilter}
            onChange={(e) => {
              setQualityFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">All Image Qualities</option>
            <option value="good">Good</option>
            <option value="warning">Warning</option>
            <option value="poor">Poor</option>
          </select>
        </div>
      </Card>

      {listQ.isLoading ? (
        <SkeletonBlock className="h-64 w-full" />
      ) : (listQ.data?.items || []).length === 0 ? (
        <EmptyState
          icon={History}
          title="No inspection records found"
          description="Run a new shelf scan or adjust your search filters."
        />
      ) : (
        <Card>
          <CardHeader title={`Stored Inspections (${listQ.data?.total || 0})`} />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Preview</th>
                  <th className="px-4 py-2.5 font-medium">Inspection ID</th>
                  <th className="px-4 py-2.5 font-medium">Detected Items</th>
                  <th className="px-4 py-2.5 font-medium">Availability</th>
                  <th className="px-4 py-2.5 font-medium">Revenue Risk</th>
                  <th className="px-4 py-2.5 font-medium">Confidence / Mode</th>
                  <th className="px-4 py-2.5 font-medium">Timestamp</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(listQ.data?.items || []).map((insp) => (
                  <tr key={insp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5">
                      {insp.annotated_image_url ? (
                        <img
                          src={insp.annotated_image_url}
                          alt={insp.inspection_code}
                          className="h-10 w-14 rounded border border-slate-200 object-cover dark:border-slate-700"
                        />
                      ) : (
                        <div className="flex h-10 w-14 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-800">
                          <ClipboardCheck className="h-4 w-4" />
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-1.5">
                        <Link
                          to={`/shelves/${insp.shelf_code}`}
                          className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white hover:bg-emerald-600 dark:bg-slate-700"
                        >
                          {insp.shelf_code}
                        </Link>
                        <span>{insp.inspection_code}</span>
                      </div>
                      <span className="block text-[11px] font-normal text-slate-500">
                        {insp.shelf_name} • {insp.original_filename}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">{insp.total_detected_items}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span>{insp.overall_availability_pct}%</span>
                        <ConditionBadge
                          condition={
                            insp.shelf_health_status === "Healthy"
                              ? "Available"
                              : insp.shelf_health_status === "Attention Needed"
                              ? "Low Stock"
                              : insp.shelf_health_status === "Critical"
                              ? "Out of Stock"
                              : "Verification Required"
                          }
                        />
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-red-600 dark:text-red-400">
                      {formatCurrency(insp.total_revenue_at_risk, sym)}
                    </td>
                    <td className="px-4 py-2.5">
                      {(insp.avg_confidence * 100).toFixed(1)}% ·{" "}
                      <span className="uppercase">{insp.model_mode}</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">{formatDateTime(insp.created_at)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openDetail(insp.id)} title="View details">
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <a
                          href={api.reportDownloadUrl(insp.id, "pdf")}
                          className="inline-flex items-center rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          title="Download PDF Report"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (!isAdmin) return openLoginModal();
                            setConfirmDeleteId(insp.id);
                          }}
                          title="Delete inspection"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs dark:border-slate-800">
            <span className="text-slate-500">
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Inspection Detail Modal */}
      <Modal
        open={Boolean(selectedDetail)}
        onClose={() => setSelectedDetail(null)}
        title={selectedDetail ? `Inspection Details — ${selectedDetail.inspection_code}` : "Inspection Details"}
      >
        {selectedDetail && (
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1 font-medium text-slate-500">Original Image</p>
                <img
                  src={selectedDetail.original_image_url}
                  alt="Original"
                  className="max-h-44 w-full rounded border object-contain dark:border-slate-700"
                />
              </div>
              <div>
                <p className="mb-1 font-medium text-slate-500">Annotated Detections</p>
                <img
                  src={selectedDetail.annotated_image_url}
                  alt="Annotated"
                  className="max-h-44 w-full rounded border object-contain dark:border-slate-700"
                />
              </div>
            </div>
            <div className="rounded-md bg-slate-50 p-3 dark:bg-slate-800">
              <p>
                <strong>Model:</strong> {selectedDetail.model_name} (conf={selectedDetail.confidence_threshold}, iou=
                {selectedDetail.iou_threshold})
              </p>
              <p className="mt-1">
                <strong>Quality:</strong> {selectedDetail.image_quality_status.toUpperCase()} (Brightness{" "}
                {selectedDetail.brightness_score}, Sharpness {selectedDetail.sharpness_score})
              </p>
              <p className="mt-1">
                <strong>Total Revenue at Risk:</strong>{" "}
                {formatCurrency(selectedDetail.total_revenue_at_risk, sym)}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <a
                href={api.reportDownloadUrl(selectedDetail.id, "csv")}
                className="rounded-md border border-slate-300 px-3 py-1.5 font-medium dark:border-slate-700"
              >
                Export CSV
              </a>
              <a
                href={api.reportDownloadUrl(selectedDetail.id, "pdf")}
                className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white dark:bg-emerald-600"
              >
                Download PDF
              </a>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={confirmDeleteId !== null}
        onClose={() => setConfirmDeleteId(null)}
        title="Confirm Inspection Deletion"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            Are you sure you want to delete this shelf inspection and its associated detection, stock, and revenue
            records? This action cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmDeleteId(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleteMutation.isPending}
              onClick={() => confirmDeleteId !== null && deleteMutation.mutate(confirmDeleteId)}
            >
              Delete Permanently
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
