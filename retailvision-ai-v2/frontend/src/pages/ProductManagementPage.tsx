import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Edit2, Plus, Search, ShieldAlert } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import type { Product } from "../types/api";
import { Button, Card, CardHeader, Modal, SkeletonBlock } from "../components/ui/Primitives";

export function ProductManagementPage() {
  const queryClient = useQueryClient();
  const { isAdmin, openLoginModal } = useAuth();
  const { notify } = useToast();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  const [form, setForm] = useState({
    sku: "",
    name: "",
    category: "Carbonated Beverages",
    image_url: "",
    selling_price: "40",
    cost_price: "28",
    min_stock_threshold: "5",
    target_stock_qty: "8",
    default_hourly_demand: "1.5",
    restocking_duration_hours: "5",
    status: "active",
  });

  const productsQ = useQuery({
    queryKey: ["products", search, statusFilter],
    queryFn: () => api.listProducts({ search: search || undefined, status: statusFilter }),
  });

  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const sym = settingsQ.data?.currency_symbol || "₹";

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      editing ? api.updateProduct(editing.id, payload) : api.createProduct(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      setModalOpen(false);
      notify("success", editing ? "Product updated" : "Product added");
    },
    onError: (err) => {
      notify("error", "Save failed", err instanceof Error ? err.message : "Validation error");
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: number) => api.deleteProduct(id, false),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      notify("info", "Catalog updated", res.message);
    },
    onError: (err) => {
      notify("error", "Action failed", err instanceof Error ? err.message : "Unable to archive product");
    },
  });

  const openAdd = () => {
    if (!isAdmin) {
      openLoginModal();
      return;
    }
    setEditing(null);
    setForm({
      sku: "",
      name: "",
      category: "Carbonated Beverages",
      image_url: "",
      selling_price: "40",
      cost_price: "25",
      min_stock_threshold: "5",
      target_stock_qty: "8",
      default_hourly_demand: "1.5",
      restocking_duration_hours: "5",
      status: "active",
    });
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    if (!isAdmin) {
      openLoginModal();
      return;
    }
    setEditing(p);
    setForm({
      sku: p.sku,
      name: p.name,
      category: p.category,
      image_url: p.image_url || "",
      selling_price: String(p.selling_price),
      cost_price: p.cost_price !== null ? String(p.cost_price) : "",
      min_stock_threshold: String(p.min_stock_threshold),
      target_stock_qty: String(p.target_stock_qty),
      default_hourly_demand: String(p.default_hourly_demand),
      restocking_duration_hours: String(p.restocking_duration_hours),
      status: p.status,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveMutation.mutate({
      sku: form.sku.trim(),
      name: form.name.trim(),
      category: form.category.trim(),
      image_url: form.image_url.trim() || null,
      selling_price: parseFloat(form.selling_price),
      cost_price: form.cost_price.trim() ? parseFloat(form.cost_price) : null,
      min_stock_threshold: parseInt(form.min_stock_threshold, 10),
      target_stock_qty: parseInt(form.target_stock_qty, 10),
      default_hourly_demand: parseFloat(form.default_hourly_demand),
      restocking_duration_hours: parseFloat(form.restocking_duration_hours),
      status: form.status,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Product Catalog Management
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Configure SKUs, pricing, stock thresholds, and demand assumptions.
          </p>
        </div>
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" />
          Add Product
        </Button>
      </div>

      {/* Explicit YOLO support disclaimer */}
      <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        <p>
          <strong>Model Detection Boundary:</strong> The trained YOLO weights (<code>models/best.pt</code>) support{" "}
          <strong>Coke</strong>, <strong>Pepsi</strong>, and <strong>Sprite</strong>. New catalog SKUs added here are
          tagged <em>Catalog Only</em> and will not be auto-detected until the YOLO model is retrained on labeled images
          for those brands.
        </p>
      </div>

      {/* Filters */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-56 flex-1">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product name, SKU, or category..."
              className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="active">Active SKUs</option>
            <option value="archived">Archived SKUs</option>
            <option value="all">All Statuses</option>
          </select>
        </div>
      </Card>

      <Card>
        <CardHeader title="Configured Products" description="Pricing and restock parameters snapshotted per inspection" />
        {productsQ.isLoading ? (
          <div className="space-y-2 p-4">
            {[...Array(4)].map((_, i) => (
              <SkeletonBlock key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Product</th>
                  <th className="px-4 py-2.5 font-medium">SKU</th>
                  <th className="px-4 py-2.5 font-medium">Model Support</th>
                  <th className="px-4 py-2.5 font-medium">Price / Cost</th>
                  <th className="px-4 py-2.5 font-medium">Min / Target</th>
                  <th className="px-4 py-2.5 font-medium">Demand/hr</th>
                  <th className="px-4 py-2.5 font-medium">Restock (h)</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(productsQ.data || []).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                      {p.name}
                      <span className="block text-[11px] font-normal text-slate-500">
                        {p.category}
                        {p.assigned_shelves?.length > 0 && (
                          <span className="ml-1.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                            [{p.assigned_shelves.join(", ")}]
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{p.sku}</td>
                    <td className="px-4 py-2.5">
                      {p.is_model_supported ? (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          YOLO Trained
                        </span>
                      ) : (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          Catalog Only
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {sym}
                      {p.selling_price} / {p.cost_price !== null ? `${sym}${p.cost_price}` : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {p.min_stock_threshold} / {p.target_stock_qty}
                    </td>
                    <td className="px-4 py-2.5">
                      {(p.derived_hourly_demand ?? p.default_hourly_demand).toFixed(2)}/hr
                    </td>
                    <td className="px-4 py-2.5">{p.restocking_duration_hours}h</td>
                    <td className="px-4 py-2.5 capitalize">{p.status}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(p)}>
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        {p.status === "active" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              if (!isAdmin) return openLoginModal();
                              archiveMutation.mutate(p.id);
                            }}
                          >
                            <Archive className="h-3.5 w-3.5 text-amber-600" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit ${editing.name}` : "Add Catalog Product"}>
        <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Product Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">SKU</label>
            <input
              required
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Category</label>
            <input
              required
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Selling Price ({sym})</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={form.selling_price}
              onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Cost Price ({sym}, optional)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.cost_price}
              onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Min Stock Threshold</label>
            <input
              type="number"
              min="1"
              required
              value={form.min_stock_threshold}
              onChange={(e) => setForm({ ...form, min_stock_threshold: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Target Shelf Stock</label>
            <input
              type="number"
              min="1"
              required
              value={form.target_stock_qty}
              onChange={(e) => setForm({ ...form, target_stock_qty: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Expected Hourly Demand</label>
            <input
              type="number"
              step="0.1"
              min="0"
              required
              value={form.default_hourly_demand}
              onChange={(e) => setForm({ ...form, default_hourly_demand: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Restocking Duration (hrs)</label>
            <input
              type="number"
              step="0.5"
              min="0"
              required
              value={form.restocking_duration_hours}
              onChange={(e) => setForm({ ...form, restocking_duration_hours: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              {editing ? "Save Changes" : "Create Product"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
