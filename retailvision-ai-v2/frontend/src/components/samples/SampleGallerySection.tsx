import { useMemo, useState } from "react";
import { Check, Eye, Image as ImageIcon, Sparkles } from "lucide-react";
import type { SampleImage } from "../../types/api";
import { cn } from "../../utils/format";
import { Button, Card, CardHeader, Modal } from "../ui/Primitives";

export function ScenarioBadge({ scenario }: { scenario: string }) {
  const s = scenario.toLowerCase();
  const cls =
    s === "healthy"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300"
      : s === "low stock"
      ? "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300"
      : s === "critical"
      ? "bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950/60 dark:text-red-300"
      : "bg-slate-100 text-slate-700 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-300";

  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset", cls)}>
      {scenario}
    </span>
  );
}

export function SampleGallerySection({
  samples,
  selectedSampleName,
  onSelectSample,
  title = "Supermarket Shelf Sample Image Gallery",
  description = "Click any sample scenario thumbnail to preview or load it directly into the inspection pipeline.",
  showFilters = true,
  shelfFilterDefault = "all",
  syntheticDisclosure,
  pendingShelves,
}: {
  samples: SampleImage[];
  selectedSampleName?: string;
  onSelectSample: (sample: SampleImage) => void;
  title?: string;
  description?: string;
  showFilters?: boolean;
  shelfFilterDefault?: string;
  syntheticDisclosure?: string | null;
  pendingShelves?: string[];
}) {
  const [shelfFilter, setShelfFilter] = useState(shelfFilterDefault);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [scenarioFilter, setScenarioFilter] = useState("all");
  const [previewSample, setPreviewSample] = useState<SampleImage | null>(null);

  const categories = useMemo(
    () => Array.from(new Set(samples.map((s) => s.shelf_category))).sort(),
    [samples]
  );
  const shelfIds = useMemo(
    () => Array.from(new Set(samples.map((s) => s.shelf_id))).sort(),
    [samples]
  );

  const filtered = useMemo(() => {
    return samples.filter((s) => {
      if (shelfFilter !== "all" && s.shelf_id !== shelfFilter) return false;
      if (categoryFilter !== "all" && s.shelf_category !== categoryFilter) return false;
      if (scenarioFilter !== "all" && s.stock_scenario.toLowerCase() !== scenarioFilter.toLowerCase()) return false;
      return true;
    });
  }, [samples, shelfFilter, categoryFilter, scenarioFilter]);

  return (
    <>
      <Card>
        <CardHeader
          title={title}
          description={description}
          action={
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <ImageIcon className="h-3.5 w-3.5" />
              {filtered.length} Sample(s)
            </span>
          }
        />

        <div className="space-y-4 p-5">
          {syntheticDisclosure && (
            <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <div>
                <span>{syntheticDisclosure}</span>
                {pendingShelves && pendingShelves.length > 0 && (
                  <span className="mt-1 block text-amber-700 dark:text-amber-300">
                    Note: AI image generation reached provider quota before completing {pendingShelves.join(", ")}. Those shelves support full Manual Stock Audits and custom photo uploads.
                  </span>
                )}
              </div>
            </div>
          )}

          {showFilters && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">Shelf ID</label>
                <select
                  value={shelfFilter}
                  onChange={(e) => setShelfFilter(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="all">All Shelves</option>
                  {shelfIds.map((id) => (
                    <option key={id} value={id}>
                      Shelf {id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">Category</label>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="all">All Categories</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">Stock Scenario</label>
                <select
                  value={scenarioFilter}
                  onChange={(e) => setScenarioFilter(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="all">All Scenarios</option>
                  <option value="Healthy">Healthy Stock</option>
                  <option value="Low Stock">Low Stock</option>
                  <option value="Critical">Critical Stock</option>
                  <option value="Legacy Benchmark">Legacy Benchmark</option>
                </select>
              </div>
            </div>
          )}

          {filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No sample images match the active shelf or scenario filter.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((s) => {
                const isSelected = selectedSampleName === s.name;
                const countEntries = Object.entries(s.verified_visible_counts || {});
                return (
                  <div
                    key={s.name}
                    className={cn(
                      "flex flex-col justify-between overflow-hidden rounded-lg border bg-white transition-all dark:bg-slate-900",
                      isSelected
                        ? "border-emerald-500 ring-2 ring-emerald-500/20"
                        : "border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700"
                    )}
                  >
                    <div>
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-950">
                        <img
                          src={s.url}
                          alt={`${s.shelf_id} ${s.stock_scenario}`}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute left-2 top-2 flex items-center gap-1">
                          <span className="rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            {s.shelf_id}
                          </span>
                          <ScenarioBadge scenario={s.stock_scenario} />
                        </div>
                        {s.is_synthetic && (
                          <span className="absolute bottom-2 left-2 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
                            AI-Generated Demo • {s.resolution}
                          </span>
                        )}
                      </div>

                      <div className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {s.shelf_category} — {s.stock_scenario}
                          </p>
                          <span className="text-[10px] text-slate-400">{s.size_kb} KB</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                          {s.description}
                        </p>
                        {countEntries.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {countEntries.map(([brand, qty]) => (
                              <span
                                key={brand}
                                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              >
                                {brand}: {qty}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 border-t border-slate-100 px-3 py-2 dark:border-slate-800">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        onClick={() => setPreviewSample(s)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? "secondary" : "primary"}
                        className="flex-1"
                        onClick={() => onSelectSample(s)}
                      >
                        {isSelected ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Selected
                          </>
                        ) : (
                          "Use Sample Image"
                        )}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      {/* Fullscreen Lightbox Preview Modal */}
      <Modal
        open={Boolean(previewSample)}
        onClose={() => setPreviewSample(null)}
        title={previewSample ? `${previewSample.shelf_id} — ${previewSample.shelf_category} (${previewSample.stock_scenario})` : "Preview"}
      >
        {previewSample && (
          <div className="space-y-3">
            <img
              src={previewSample.url}
              alt={previewSample.name}
              className="max-h-96 w-full rounded-md border border-slate-200 object-contain bg-slate-100 dark:border-slate-700 dark:bg-slate-950"
            />
            <p className="text-xs text-slate-600 dark:text-slate-300">{previewSample.description}</p>
            <div className="rounded-md bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <p>
                <strong>Source:</strong> {previewSample.image_source} ({previewSample.is_synthetic ? "Synthetic Demonstration Image" : "Real Test Sample"}) •{" "}
                <strong>Resolution:</strong> {previewSample.resolution}
              </p>
              <p className="mt-1">
                <strong>Model Compatibility:</strong> {previewSample.supported_detection_model}
              </p>
              {Object.keys(previewSample.verified_visible_counts || {}).length > 0 && (
                <p className="mt-1">
                  <strong>Verified Reference Counts:</strong>{" "}
                  {Object.entries(previewSample.verified_visible_counts)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(" · ")}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPreviewSample(null)}>
                Close
              </Button>
              <Button
                onClick={() => {
                  onSelectSample(previewSample);
                  setPreviewSample(null);
                }}
              >
                Use Sample Image
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
