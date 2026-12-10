import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useTheme } from "../hooks/useTheme";
import { useToast } from "../hooks/useToast";
import type { AppSettings } from "../types/api";
import { Button, Card, CardHeader, SkeletonBlock } from "../components/ui/Primitives";

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { isAdmin, openLoginModal } = useAuth();
  const { setTheme } = useTheme();
  const { notify } = useToast();

  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const sysQ = useQuery({ queryKey: ["system-info"], queryFn: api.systemInfo });
  const sysInfo = sysQ.data as { inspection_count?: number; product_count?: number } | undefined;
  const [form, setForm] = useState<AppSettings | null>(null);

  useEffect(() => {
    if (settingsQ.data) setForm(settingsQ.data);
  }, [settingsQ.data]);

  const saveMutation = useMutation({
    mutationFn: (payload: Partial<AppSettings>) => api.updateSettings(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(["settings"], updated);
      setTheme(updated.theme_mode);
      notify("success", "Settings saved", "Configuration persisted to database.");
    },
    onError: (err) => {
      notify("error", "Save failed", err instanceof Error ? err.message : "Unable to update settings");
    },
  });

  if (settingsQ.isLoading || !form) {
    return <SkeletonBlock className="h-72 w-full" />;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      openLoginModal();
      return;
    }
    saveMutation.mutate(form);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            System &amp; Detection Settings
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Configure YOLO inference thresholds, preprocessing defaults, financial risk bands, and display preferences.
          </p>
        </div>
        <Button type="submit" loading={saveMutation.isPending}>
          <Save className="h-4 w-4" />
          Save Settings
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Computer Vision & Inference Defaults" />
          <div className="space-y-4 p-5 text-xs">
            <div>
              <label className="mb-1 block font-medium">
                Default Confidence Threshold ({form.confidence_threshold.toFixed(2)})
              </label>
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.05}
                value={form.confidence_threshold}
                onChange={(e) => setForm({ ...form, confidence_threshold: parseFloat(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">
                Default NMS IoU Threshold ({form.iou_threshold.toFixed(2)})
              </label>
              <input
                type="range"
                min={0.2}
                max={0.8}
                step={0.05}
                value={form.iou_threshold}
                onChange={(e) => setForm({ ...form, iou_threshold: parseFloat(e.target.value) })}
                className="w-full"
              />
            </div>
            <label className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <span className="font-medium">Enable OpenCV Gaussian Blur + CLAHE</span>
              <input
                type="checkbox"
                checked={form.preprocessing_enabled}
                onChange={(e) => setForm({ ...form, preprocessing_enabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <span className="font-medium">Enable HSV Chromatic Brand Refinement</span>
              <input
                type="checkbox"
                checked={form.hsv_refinement_enabled}
                onChange={(e) => setForm({ ...form, hsv_refinement_enabled: e.target.checked })}
              />
            </label>
          </div>
        </Card>

        <Card>
          <CardHeader title="Inventory, Financial Risk & Theme" />
          <div className="grid gap-3 p-5 text-xs sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">Default Min Stock Threshold</label>
              <input
                type="number"
                min={1}
                value={form.default_min_stock_threshold}
                onChange={(e) => setForm({ ...form, default_min_stock_threshold: parseInt(e.target.value, 10) })}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Default Restock Duration (hrs)</label>
              <input
                type="number"
                min={1}
                max={48}
                step={1}
                value={form.default_restocking_duration_hours}
                onChange={(e) =>
                  setForm({ ...form, default_restocking_duration_hours: parseFloat(e.target.value) })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Low Risk Max ({form.currency_symbol})</label>
              <input
                type="number"
                min={0}
                value={form.risk_low_max}
                onChange={(e) => setForm({ ...form, risk_low_max: parseFloat(e.target.value) })}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Medium Risk Max ({form.currency_symbol})</label>
              <input
                type="number"
                min={1}
                value={form.risk_medium_max}
                onChange={(e) => setForm({ ...form, risk_medium_max: parseFloat(e.target.value) })}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">High Risk Max ({form.currency_symbol})</label>
              <input
                type="number"
                min={1}
                value={form.risk_high_max}
                onChange={(e) => setForm({ ...form, risk_high_max: parseFloat(e.target.value) })}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Currency Symbol &amp; Code</label>
              <div className="flex gap-2">
                <input
                  value={form.currency_symbol}
                  onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })}
                  className="w-16 rounded-md border border-slate-300 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  value={form.currency_code}
                  onChange={(e) => setForm({ ...form, currency_code: e.target.value })}
                  className="flex-1 rounded-md border border-slate-300 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium">Default Display Theme</label>
              <select
                value={form.theme_mode}
                onChange={(e) => setForm({ ...form, theme_mode: e.target.value as "light" | "dark" })}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode</option>
              </select>
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Data Management & Persistence Summary" />
        <div className="grid gap-4 p-5 text-xs sm:grid-cols-3">
          <div className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
            <p className="text-slate-500">Stored Shelf Inspections</p>
            <p className="mt-1 text-lg font-semibold">{sysInfo?.inspection_count ?? "—"}</p>
          </div>
          <div className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
            <p className="text-slate-500">Catalog Products</p>
            <p className="mt-1 text-lg font-semibold">{sysInfo?.product_count ?? "—"}</p>
          </div>
          <div className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
            <p className="text-slate-500">Database Engine</p>
            <p className="mt-1 text-sm font-semibold">SQLite (PostgreSQL-compatible SQLAlchemy)</p>
          </div>
        </div>
      </Card>
    </form>
  );
}
