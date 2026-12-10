import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Archive,
  CheckSquare,
  Edit3,
  Layers,
  Plus,
  Square,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { formatCurrency } from "../utils/format";
import {
  Button,
  Card,
  Modal,
  ShelfStatusBadge,
  SkeletonBlock,
} from "../components/ui/Primitives";
import type { ShelfDetail, ShelfSummary } from "../types/api";

export function AllShelvesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAdmin, openLoginModal } = useAuth();
  const { notify } = useToast();

  const [includeArchived, setIncludeArchived] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editShelf, setEditShelf] = useState<ShelfSummary | null>(null);
  const [assignShelf, setAssignShelf] = useState<ShelfDetail | null>(null);

  // Add Shelf state
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("Snacks & Chips");
  const [newZone, setNewZone] = useState("Aisle 6 • East");
  const [newRow, setNewRow] = useState(3);
  const [newCol, setNewCol] = useState(1);
  const [newModelId, setNewModelId] = useState<string>("");
  const [newProductIds, setNewProductIds] = useState<number[]>([]);

  // Edit Shelf state
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editZone, setEditZone] = useState("");
  const [editModelId, setEditModelId] = useState<string>("");
  const [editStatus, setEditStatus] = useState<"active" | "archived">("active");

  // Assignments state
  const [selectedAssignments, setSelectedAssignments] = useState<
    Record<number, { selected: boolean; target: number; min: number }>
  >({});

  const shelvesQ = useQuery({
    queryKey: ["shelves", "all-page", includeArchived],
    queryFn: () => api.listShelves({ include_archived: includeArchived }),
  });
  const categoriesQ = useQuery({ queryKey: ["categories"], queryFn: api.listCategories });
  const modelsQ = useQuery({ queryKey: ["models"], queryFn: api.listModels });
  const productsQ = useQuery({ queryKey: ["products"], queryFn: () => api.listProducts({ status: "active" }) });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });

  const sym = settingsQ.data?.currency_symbol || "₹";
  const shelves = shelvesQ.data || [];
  const models = modelsQ.data || [];
  const products = productsQ.data || [];

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["shelves"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["products"] });
  };

  const createMut = useMutation({
    mutationFn: () =>
      api.createShelf({
        shelf_code: newCode.trim().toUpperCase(),
        name: newName.trim(),
        category_name: newCategory.trim(),
        aisle_zone: newZone.trim(),
        floor_row: newRow,
        floor_col: newCol,
        model_id: newModelId ? Number(newModelId) : null,
        product_ids: newProductIds,
      }),
    onSuccess: (created) => {
      invalidateAll();
      setAddOpen(false);
      setNewCode("");
      setNewName("");
      setNewProductIds([]);
      notify("success", "Shelf added", `Created Shelf ${created.shelf_code} (${created.name}).`);
    },
    onError: (err) => notify("error", "Create failed", err instanceof Error ? err.message : "Error"),
  });

  const updateMut = useMutation({
    mutationFn: () => {
      if (!editShelf) throw new Error("No shelf selected");
      return api.updateShelf(editShelf.shelf_code, {
        name: editName,
        category_name: editCategory,
        aisle_zone: editZone,
        model_id: editModelId ? Number(editModelId) : null,
        status: editStatus,
      });
    },
    onSuccess: (updated) => {
      invalidateAll();
      setEditShelf(null);
      notify("success", "Shelf updated", `Updated Shelf ${updated.shelf_code}.`);
    },
    onError: (err) => notify("error", "Update failed", err instanceof Error ? err.message : "Error"),
  });

  const assignMut = useMutation({
    mutationFn: () => {
      if (!assignShelf) throw new Error("No shelf selected");
      const items = Object.entries(selectedAssignments)
        .filter(([, cfg]) => cfg.selected)
        .map(([pid, cfg]) => ({
          product_id: Number(pid),
          target_quantity: cfg.target,
          min_threshold: cfg.min,
        }));
      return api.updateShelfAssignments(assignShelf.shelf_code, items);
    },
    onSuccess: (updated) => {
      invalidateAll();
      queryClient.invalidateQueries({ queryKey: ["shelf", updated.shelf_code] });
      setAssignShelf(null);
      notify("success", "Catalogue assigned", `Updated ${updated.assigned_product_count} products for ${updated.shelf_code}.`);
    },
    onError: (err) => notify("error", "Assignment failed", err instanceof Error ? err.message : "Error"),
  });

  const archiveMut = useMutation({
    mutationFn: (code: string) => api.archiveShelf(code),
    onSuccess: (res) => {
      invalidateAll();
      notify("info", "Shelf archived", res.message);
    },
    onError: (err) => notify("error", "Archive failed", err instanceof Error ? err.message : "Error"),
  });

  const openEditModal = (s: ShelfSummary) => {
    if (!isAdmin) return openLoginModal();
    setEditShelf(s);
    setEditName(s.name);
    setEditCategory(s.category_name);
    setEditZone(s.aisle_zone);
    setEditModelId(s.model_id ? String(s.model_id) : "");
    setEditStatus(s.status);
  };

  const openAssignModal = async (s: ShelfSummary) => {
    if (!isAdmin) return openLoginModal();
    try {
      const detail = await api.getShelf(s.shelf_code);
      const map: Record<number, { selected: boolean; target: number; min: number }> = {};
      const existing = new Map(detail.assigned_products.map((a) => [a.product_id, a]));
      for (const p of products) {
        const match = existing.get(p.id);
        map[p.id] = {
          selected: Boolean(match),
          target: match ? match.target_quantity : p.target_stock_qty,
          min: match ? match.min_threshold : p.min_stock_threshold,
        };
      }
      setSelectedAssignments(map);
      setAssignShelf(detail);
    } catch (err) {
      notify("error", "Load failed", err instanceof Error ? err.message : "Failed to load assignments");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-emerald-600" />
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              All Supermarket Shelves
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Dynamically add, configure, archive shelves, assign category catalogues, and manage AI model bindings.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-slate-300"
            />
            Show archived
          </label>
          <Button
            onClick={() => {
              if (!isAdmin) return openLoginModal();
              setAddOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add New Shelf
          </Button>
        </div>
      </div>

      {shelvesQ.isLoading ? (
        <SkeletonBlock className="h-72" />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Shelf ID</th>
                  <th className="px-4 py-3">Name & Zone</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Assigned SKUs</th>
                  <th className="px-4 py-3">AI / Audit Model</th>
                  <th className="px-4 py-3">Health</th>
                  <th className="px-4 py-3">Est. Risk</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {shelves.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/shelves/${s.shelf_code}`)}
                        className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white hover:bg-emerald-600 dark:bg-slate-700"
                      >
                        {s.shelf_code}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/shelves/${s.shelf_code}`)}
                        className="font-semibold text-slate-900 hover:underline dark:text-slate-100"
                      >
                        {s.name}
                      </button>
                      <p className="text-[11px] text-slate-500">
                        {s.aisle_zone} • Row {s.floor_row}, Col {s.floor_col}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{s.category_name}</td>
                    <td className="px-4 py-3">
                      {s.assigned_product_count} SKUs ({s.target_stock_total} target units)
                    </td>
                    <td className="px-4 py-3">
                      {s.ai_supported ? (
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          {s.model_name || "Custom YOLO"}
                        </span>
                      ) : (
                        <span className="text-slate-500">Manual Audit Ready</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {s.status === "archived" ? (
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">Archived</span>
                      ) : (
                        <ShelfStatusBadge healthStatus={s.health_status} statusColor={s.status_color} />
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold">{formatCurrency(s.estimated_revenue_loss, sym)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <Button variant="secondary" size="sm" onClick={() => openAssignModal(s)}>
                          Products
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => openEditModal(s)}>
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        {s.status === "active" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Archive ${s.shelf_code}`}
                            onClick={() => {
                              if (!isAdmin) return openLoginModal();
                              archiveMut.mutate(s.shelf_code);
                            }}
                          >
                            <Archive className="h-3.5 w-3.5 text-slate-500" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add Shelf Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Supermarket Shelf">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-3.5"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Shelf ID</label>
              <input
                type="text"
                required
                placeholder="e.g., A11"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Shelf Name</label>
              <input
                type="text"
                required
                placeholder="e.g., Frozen Desserts"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Category</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {(categoriesQ.data || []).map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Aisle Zone</label>
              <input
                type="text"
                value={newZone}
                onChange={(e) => setNewZone(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Floor Row</label>
              <input
                type="number"
                min={1}
                max={20}
                value={newRow}
                onChange={(e) => setNewRow(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Floor Col</label>
              <input
                type="number"
                min={1}
                max={20}
                value={newCol}
                onChange={(e) => setNewCol(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">AI Model</label>
              <select
                value={newModelId}
                onChange={(e) => setNewModelId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">None (Manual Audit)</option>
                {models
                  .filter((m) => m.model_type === "custom")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Assign Initial Products ({newProductIds.length} selected)
            </label>
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 dark:border-slate-700">
              {products.map((p) => {
                const checked = newProductIds.includes(p.id);
                return (
                  <label key={p.id} className="flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setNewProductIds((prev) =>
                          e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)
                        )
                      }
                    />
                    <span className="truncate font-medium">{p.name}</span>
                    <span className="ml-auto text-[10px] text-slate-400">{p.category}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createMut.isPending}>
              Create Shelf
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Shelf Modal */}
      <Modal open={Boolean(editShelf)} onClose={() => setEditShelf(null)} title={`Edit Shelf ${editShelf?.shelf_code || ""}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMut.mutate();
          }}
          className="space-y-3.5"
        >
          <div>
            <label className="mb-1 block text-xs font-medium">Shelf Name</label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <input
                type="text"
                required
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Aisle Zone</label>
              <input
                type="text"
                value={editZone}
                onChange={(e) => setEditZone(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Model Assignment</label>
              <select
                value={editModelId}
                onChange={(e) => setEditModelId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">None (Manual Audit)</option>
                {models
                  .filter((m) => m.model_type === "custom")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as "active" | "archived")}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditShelf(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={updateMut.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Assign Products Modal */}
      <Modal
        open={Boolean(assignShelf)}
        onClose={() => setAssignShelf(null)}
        title={`Assign Catalogue — Shelf ${assignShelf?.shelf_code || ""}`}
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Select products stocked on this shelf and customize shelf-specific target quantities and minimum stock thresholds.
          </p>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {products.map((p) => {
              const cfg = selectedAssignments[p.id] || {
                selected: false,
                target: p.target_stock_qty,
                min: p.min_stock_threshold,
              };
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedAssignments((prev) => ({
                        ...prev,
                        [p.id]: { ...cfg, selected: !cfg.selected },
                      }))
                    }
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {cfg.selected ? (
                      <CheckSquare className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Square className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <span className="truncate font-medium text-slate-900 dark:text-slate-100">{p.name}</span>
                  </button>
                  {cfg.selected && (
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] text-slate-500">
                        Target
                        <input
                          type="number"
                          min={1}
                          value={cfg.target}
                          onChange={(e) =>
                            setSelectedAssignments((prev) => ({
                              ...prev,
                              [p.id]: { ...cfg, target: Math.max(1, Number(e.target.value)) },
                            }))
                          }
                          className="ml-1 w-14 rounded border border-slate-300 px-1.5 py-0.5 text-right text-xs dark:border-slate-600 dark:bg-slate-800"
                        />
                      </label>
                      <label className="text-[11px] text-slate-500">
                        Min
                        <input
                          type="number"
                          min={1}
                          value={cfg.min}
                          onChange={(e) =>
                            setSelectedAssignments((prev) => ({
                              ...prev,
                              [p.id]: { ...cfg, min: Math.max(1, Number(e.target.value)) },
                            }))
                          }
                          className="ml-1 w-14 rounded border border-slate-300 px-1.5 py-0.5 text-right text-xs dark:border-slate-600 dark:bg-slate-800"
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setAssignShelf(null)}>
              Cancel
            </Button>
            <Button loading={assignMut.isPending} onClick={() => assignMut.mutate()}>
              Save Shelf Catalogue
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
