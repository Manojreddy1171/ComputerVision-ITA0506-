import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Cpu, Link2, Plus, ShieldAlert } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import {
  Button,
  Card,
  CardHeader,
  Modal,
  SkeletonBlock,
} from "../components/ui/Primitives";

export function ModelManagementPage() {
  const queryClient = useQueryClient();
  const { isAdmin, openLoginModal } = useAuth();
  const { notify } = useToast();

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [modelKey, setModelKey] = useState("");
  const [framework, setFramework] = useState("Ultralytics YOLOv8n");
  const [weightsPath, setWeightsPath] = useState("models/custom_shelf.pt");
  const [classesInput, setClassesInput] = useState("");
  const [notes, setNotes] = useState("");

  const modelsQ = useQuery({ queryKey: ["models"], queryFn: api.listModels });
  const shelvesQ = useQuery({ queryKey: ["shelves"], queryFn: () => api.listShelves() });
  const samplesQ = useQuery({ queryKey: ["samples"], queryFn: () => api.samples() });

  const models = modelsQ.data || [];
  const shelves = shelvesQ.data || [];
  const evalData = samplesQ.data?.open_vocab_evaluation;

  const createMut = useMutation({
    mutationFn: () =>
      api.createModel({
        name: name.trim(),
        model_key: modelKey.trim(),
        framework: framework.trim(),
        weights_path: weightsPath.trim(),
        supported_classes: classesInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        model_type: "custom",
        notes: notes.trim() || null,
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["models"] });
      setAddOpen(false);
      setName("");
      setModelKey("");
      setClassesInput("");
      setNotes("");
      notify("success", "Model registered", `Added ${created.name} to Model Registry.`);
    },
    onError: (err) => notify("error", "Registration failed", err instanceof Error ? err.message : "Error"),
  });

  const bindMut = useMutation({
    mutationFn: ({ shelfCode, modelId }: { shelfCode: string; modelId: number | null }) =>
      api.updateShelf(shelfCode, { model_id: modelId, ai_supported: modelId !== null }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["shelves"] });
      queryClient.invalidateQueries({ queryKey: ["shelf", updated.shelf_code] });
      notify(
        "success",
        "Shelf model updated",
        updated.ai_supported
          ? `Bound ${updated.model_name} to Shelf ${updated.shelf_code}.`
          : `Shelf ${updated.shelf_code} set to Manual Stock Audit mode.`
      );
    },
    onError: (err) => notify("error", "Binding failed", err instanceof Error ? err.message : "Error"),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-emerald-600" />
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              AI Model Management & Shelf Binding
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Configure trained YOLO weights, verify supported retail classes, and map detection models to supermarket shelves.
          </p>
        </div>

        <Button
          onClick={() => {
            if (!isAdmin) return openLoginModal();
            setAddOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Register Custom Model
        </Button>
      </div>

      {/* Model Boundary Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <p className="font-semibold">Honest Model Detection Boundary</p>
          <p className="mt-0.5 leading-relaxed">
            Currently, custom weights on disk (<code>models/best.pt</code>) are trained strictly for{" "}
            <strong>Coke</strong>, <strong>Pepsi</strong>, and <strong>Sprite</strong> on Shelf <strong>A3 (Soft Drinks)</strong>.
            Other grocery categories (Snacks, Dairy, Bakery, Rice, Personal Care, Household) remain in{" "}
            <strong>Manual Stock Audit</strong> mode until dedicated custom YOLO weights are trained and assigned here.
          </p>
        </div>
      </div>

      {/* Registered Models */}
      {modelsQ.isLoading ? (
        <SkeletonBlock className="h-48" />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {models.map((m) => (
            <Card key={m.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {m.model_key}
                  </span>
                  <h2 className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">{m.name}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {m.framework} • Weights: <code>{m.weights_path}</code>
                  </p>
                </div>
                <span
                  className={
                    m.model_type === "custom"
                      ? "inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300"
                  }
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {m.model_type === "custom" ? "Production Custom Weights" : "Demo Fallback Only"}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {m.supported_classes.map((c) => (
                  <span
                    key={c}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {c}
                  </span>
                ))}
              </div>

              {m.notes && <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{m.notes}</p>}
            </Card>
          ))}
        </div>
      )}

      {/* Shelf-to-Model Binding Matrix */}
      <Card>
        <CardHeader
          title="Shelf-to-Model Binding Matrix"
          description="Control which supermarket shelves run automated YOLO detection versus manual physical stock audits."
          action={<Link2 className="h-4 w-4 text-slate-400" />}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Shelf</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">AI Status</th>
                <th className="px-4 py-3">Assigned Model</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {shelves.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                    {s.shelf_code} — {s.name}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{s.category_name}</td>
                  <td className="px-4 py-3">
                    {s.ai_supported ? (
                      <span className="text-emerald-600 font-medium dark:text-emerald-400">YOLO Automated</span>
                    ) : (
                      <span className="text-slate-500">Manual Audit Only</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={s.model_id ? String(s.model_id) : ""}
                      onChange={(e) => {
                        if (!isAdmin) return openLoginModal();
                        const val = e.target.value;
                        bindMut.mutate({ shelfCode: s.shelf_code, modelId: val ? Number(val) : null });
                      }}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="">None (Manual Stock Audit)</option>
                      {models
                        .filter((m) => m.model_type === "custom")
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Open-Vocabulary Evaluation & Dataset Requirements */}
      <Card className="p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Open-Vocabulary Detection Benchmark &amp; Custom Training Roadmap
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Empirical evaluation of zero-shot open-vocabulary detection ({evalData?.model_tested || "YOLOv8s-Worldv2"}) versus custom trained weights (<code>models/best.pt</code>).
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
            <p className="font-semibold text-slate-800 dark:text-slate-200">Zero-Shot Open-Vocabulary Results</p>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-600 dark:text-slate-300">
              <li>
                <strong>A1 (Snacks &amp; Chips):</strong>{" "}
                {evalData?.a1_snacks_zero_shot_result || "0 of 24 packs detected at conf=0.15."}
              </li>
              <li>
                <strong>A4 (Biscuits &amp; Cookies):</strong>{" "}
                {evalData?.a4_biscuits_zero_shot_result || "6 of 18 packs detected (Parle-G only)."}
              </li>
            </ul>
            <p className="mt-2 text-slate-500">
              {evalData?.conclusion || "Fine-tuning on annotated SKU photos is required before enabling AI inference on non-beverage shelves."}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
            <p className="font-semibold text-slate-800 dark:text-slate-200">Dataset &amp; Training Requirements for Shelves A1–A10</p>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-600 dark:text-slate-300">
              <li>Collect 300–500 bounding-box annotated shelf photos per target SKU across varying supermarket lighting and occlusion.</li>
              <li>Fine-tune YOLOv8n/YOLOv8s on the expanded YAML taxonomy and export weights to <code>models/shelf_&lt;category&gt;.pt</code>.</li>
              <li>Register the trained <code>.pt</code> entry above and bind it to target shelves to switch them from Manual Audit to YOLO AI mode.</li>
            </ul>
          </div>
        </div>
      </Card>

      {/* Register Model Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Register Trained Model Entry">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="mb-1 block text-xs font-medium">Display Name</label>
            <input
              type="text"
              required
              placeholder="e.g., Snacks & Crisps YOLOv8s"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Model Key</label>
              <input
                type="text"
                required
                placeholder="e.g., yolov8s-snacks-v1"
                value={modelKey}
                onChange={(e) => setModelKey(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Framework</label>
              <input
                type="text"
                value={framework}
                onChange={(e) => setFramework(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Weights File Path</label>
            <input
              type="text"
              required
              value={weightsPath}
              onChange={(e) => setWeightsPath(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Supported Classes (comma-separated)</label>
            <input
              type="text"
              required
              placeholder="e.g., Lay's Classic Potato Chips, Doritos Nacho Cheese Chips"
              value={classesInput}
              onChange={(e) => setClassesInput(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createMut.isPending}>
              Register Model
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
