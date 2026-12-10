import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  ScanLine,
  SlidersHorizontal,
  Upload,
  UserCheck,
} from "lucide-react";
import { api } from "../services/api";
import { useToast } from "../hooks/useToast";
import { formatCurrency } from "../utils/format";
import type { InspectionDetail, SampleImage } from "../types/api";
import {
  Button,
  Card,
  CardHeader,
  ConditionBadge,
  KpiCard,
  RiskBadge,
} from "../components/ui/Primitives";
import { RevenueRiskChart, StockAvailabilityChart } from "../components/charts/AnalyticsCharts";
import { SampleGallerySection, ScenarioBadge } from "../components/samples/SampleGallerySection";

export function ShelfScannerPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [selectedShelfCode, setSelectedShelfCode] = useState<string>(
    () => (searchParams.get("shelf") || "A3").toUpperCase()
  );
  const [inputTab, setInputTab] = useState<"upload" | "camera" | "sample">("upload");
  const [manualCounts, setManualCounts] = useState<Record<number, number>>({});

  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const samplesQ = useQuery({ queryKey: ["samples"], queryFn: () => api.samples() });
  const shelvesQ = useQuery({ queryKey: ["shelves"], queryFn: () => api.listShelves() });
  const shelfDetailQ = useQuery({
    queryKey: ["shelf", selectedShelfCode],
    queryFn: () => api.getShelf(selectedShelfCode),
    enabled: Boolean(selectedShelfCode),
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedSample, setSelectedSample] = useState<string>("");
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [sourceType, setSourceType] = useState<"upload" | "camera" | "sample">("upload");
  const [dragActive, setDragActive] = useState(false);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [confThreshold, setConfThreshold] = useState(0.25);
  const [iouThreshold, setIouThreshold] = useState(0.45);
  const [preprocessingEnabled, setPreprocessingEnabled] = useState(true);
  const [hsvRefinementEnabled, setHsvRefinementEnabled] = useState(true);
  const [restockingDuration, setRestockingDuration] = useState(5);
  const [notes, setNotes] = useState("");

  const [result, setResult] = useState<InspectionDetail | null>(null);

  useEffect(() => {
    if (settingsQ.data) {
      setConfThreshold(settingsQ.data.confidence_threshold);
      setIouThreshold(settingsQ.data.iou_threshold);
      setPreprocessingEnabled(settingsQ.data.preprocessing_enabled);
      setHsvRefinementEnabled(settingsQ.data.hsv_refinement_enabled);
      setRestockingDuration(settingsQ.data.default_restocking_duration_hours);
    }
  }, [settingsQ.data]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    const paramShelf = searchParams.get("shelf");
    if (paramShelf && paramShelf.toUpperCase() !== selectedShelfCode) {
      setSelectedShelfCode(paramShelf.toUpperCase());
    }
    const paramSample = searchParams.get("sample");
    if (paramSample && samplesQ.data?.samples) {
      const found = samplesQ.data.samples.find((s) => s.name === paramSample);
      if (found) {
        setSelectedSample(found.name);
        setSelectedFile(null);
        setSourceType("sample");
        setInputTab("sample");
        setPreviewUrl(found.url);
      }
    }
  }, [searchParams, selectedShelfCode, samplesQ.data]);

  const allSamples = useMemo(() => samplesQ.data?.samples || [], [samplesQ.data]);
  const shelfSamples = useMemo(
    () => allSamples.filter((s) => s.shelf_id.toUpperCase() === selectedShelfCode && s.is_synthetic),
    [allSamples, selectedShelfCode]
  );
  const selectedSampleObj: SampleImage | undefined = useMemo(
    () => allSamples.find((s) => s.name === selectedSample),
    [allSamples, selectedSample]
  );

  const selectGallerySample = (sample: SampleImage) => {
    if (sample.shelf_id && sample.shelf_id.toUpperCase() !== selectedShelfCode) {
      setSelectedShelfCode(sample.shelf_id.toUpperCase());
    }
    setSelectedSample(sample.name);
    setSelectedFile(null);
    setSourceType("sample");
    setInputTab("sample");
    setPreviewUrl(sample.url);
    setResult(null);
    setSearchParams({ shelf: sample.shelf_id, sample: sample.name });
  };

  useEffect(() => {
    if (shelfDetailQ.data) {
      const next: Record<number, number> = {};
      for (const ap of shelfDetailQ.data.assigned_products) {
        next[ap.product_id] = ap.target_quantity;
      }
      setManualCounts(next);
    }
  }, [shelfDetailQ.data]);

  const sym = settingsQ.data?.currency_symbol || "₹";
  const selectedShelf = shelfDetailQ.data;

  const invalidateShelfQueries = (shelfCode: string) => {
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-trends"] });
    queryClient.invalidateQueries({ queryKey: ["inspections"] });
    queryClient.invalidateQueries({ queryKey: ["recommendations"] });
    queryClient.invalidateQueries({ queryKey: ["shelves"] });
    queryClient.invalidateQueries({ queryKey: ["shelf", shelfCode] });
  };

  const analyzeMutation = useMutation({
    mutationFn: (fd: FormData) => api.analyzeShelf(fd),
    onSuccess: (data) => {
      setResult(data);
      invalidateShelfQueries(data.shelf_code);
      notify(
        "success",
        `Shelf ${data.shelf_code} inspection saved`,
        `Inspection ${data.inspection_code} recorded (${data.total_detected_items} items detected).`
      );
    },
    onError: (err) => {
      notify("error", "Analysis failed", err instanceof Error ? err.message : "Unable to process shelf image.");
    },
  });

  const manualAuditMutation = useMutation({
    mutationFn: () => {
      if (!selectedShelf) throw new Error("No shelf selected");
      return api.submitManualAudit({
        shelf_code: selectedShelf.shelf_code,
        restocking_duration_hours: restockingDuration,
        notes: notes.trim() || undefined,
        items: selectedShelf.assigned_products.map((ap) => ({
          product_id: ap.product_id,
          verified_quantity: Math.max(0, Number(manualCounts[ap.product_id] ?? 0)),
        })),
      });
    },
    onSuccess: (data) => {
      setResult(data);
      invalidateShelfQueries(data.shelf_code);
      notify("success", `Manual audit saved for ${data.shelf_code}`, `Recorded ${data.inspection_code}.`);
    },
    onError: (err) => {
      notify("error", "Manual audit failed", err instanceof Error ? err.message : "Unable to submit audit.");
    },
  });

  const handleFileSelect = (file: File, src: "upload" | "camera" = "upload") => {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!["jpg", "jpeg", "png", "webp"].includes(ext)) {
      notify("error", "Invalid format", "Supported formats: JPG, JPEG, PNG, and WEBP.");
      return;
    }
    setSelectedFile(file);
    setSelectedSample("");
    setSourceType(src);
    setPreviewUrl(URL.createObjectURL(file));
    setResult(null);
  };

  const handleSampleChange = (sampleName: string) => {
    setSelectedSample(sampleName);
    setSelectedFile(null);
    setSourceType("sample");
    const found = samplesQ.data?.samples.find((s) => s.name === sampleName);
    setPreviewUrl(found ? found.url : "");
    setResult(null);
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Browser camera capture is not supported in this context.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      setCameraError("Camera permission denied or no camera device detected.");
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const capturedFile = new File([blob], `camera_capture_${Date.now()}.jpg`, { type: "image/jpeg" });
      handleFileSelect(capturedFile, "camera");
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCameraOpen(false);
    }, "image/jpeg", 0.92);
  };

  const runAnalysis = () => {
    if (!selectedFile && !selectedSample) {
      notify("warning", "No shelf image selected", "Upload a photo, capture from camera, or pick a sample.");
      return;
    }
    const fd = new FormData();
    fd.append("shelf_code", selectedShelfCode);
    if (selectedFile) {
      fd.append("file", selectedFile);
      fd.append("source_type", sourceType);
    } else if (selectedSample) {
      fd.append("sample_name", selectedSample);
      fd.append("source_type", "sample");
    }
    fd.append("confidence_threshold", String(confThreshold));
    fd.append("iou_threshold", String(iouThreshold));
    fd.append("preprocessing_enabled", String(preprocessingEnabled));
    fd.append("hsv_refinement_enabled", String(hsvRefinementEnabled));
    fd.append("restocking_duration_hours", String(restockingDuration));
    if (notes.trim()) fd.append("notes", notes.trim());

    analyzeMutation.mutate(fd);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Shelf Scanner &amp; AI Inspection Pipeline
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          End-to-end acquisition, OpenCV enhancement, YOLOv8 detection, availability rules, and revenue risk persistence.
        </p>
      </div>

      {/* Step 0: Supermarket Shelf Selector */}
      <Card>
        <CardHeader
          title="Target Supermarket Shelf Selection"
          description="Inspections and manual audits are saved strictly to the chosen shelf without overwriting other aisles."
          action={<Layers className="h-4 w-4 text-emerald-600" />}
        />
        <div className="grid gap-4 p-5 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Select Shelf ID &amp; Category
            </label>
            <select
              value={selectedShelfCode}
              onChange={(e) => {
                const code = e.target.value;
                setSelectedShelfCode(code);
                setSearchParams({ shelf: code });
                setResult(null);
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {(shelvesQ.data || []).map((s) => (
                <option key={s.shelf_code} value={s.shelf_code}>
                  {s.shelf_code}: {s.name} ({s.ai_supported ? "AI YOLO Supported" : "Manual Stock Audit"})
                </option>
              ))}
            </select>
            {selectedShelf && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {selectedShelf.ai_supported ? (
                    <>
                      <Cpu className="h-3.5 w-3.5 text-emerald-600" />
                      AI Model: {selectedShelf.model_name}
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-3.5 w-3.5 text-amber-600" />
                      Manual Audit Shelf (No Custom YOLO Weights)
                    </>
                  )}
                </span>
                <Link
                  to={`/shelves/${selectedShelf.shelf_code}`}
                  className="font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  Open {selectedShelf.shelf_code} Dashboard →
                </Link>
              </div>
            )}
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Assigned Shelf Catalogue ({selectedShelf?.assigned_products.length || 0} SKUs)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(selectedShelf?.assigned_products || []).map((ap) => (
                <span
                  key={ap.assignment_id}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {ap.product_name} (Target: {ap.target_quantity})
                </span>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {selectedShelf && !selectedShelf.ai_supported ? (
        <div className="space-y-5">
          {shelfSamples.length > 0 && (
            <Card>
              <CardHeader
                title={`Shelf ${selectedShelf.shelf_code} Sample Scenarios (Visual Audit Reference)`}
                description="Select a Healthy, Low Stock, or Critical sample image to inspect on screen while performing a verified manual stock audit."
              />
              <div className="grid gap-3 p-5 sm:grid-cols-3">
                {shelfSamples.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => selectGallerySample(s)}
                    className={`overflow-hidden rounded-lg border text-left transition-all ${
                      selectedSample === s.name
                        ? "border-emerald-500 ring-2 ring-emerald-500/20"
                        : "border-slate-200 hover:border-slate-300 dark:border-slate-800"
                    }`}
                  >
                    <img src={s.url} alt={s.stock_scenario} className="aspect-[4/3] w-full object-cover" />
                    <div className="flex items-center justify-between px-3 py-2 text-xs">
                      <ScenarioBadge scenario={s.stock_scenario} />
                      <span className="text-[11px] text-slate-500">{s.total_verified_units} visible units</span>
                    </div>
                  </button>
                ))}
              </div>
              {selectedSampleObj && selectedSampleObj.shelf_id === selectedShelf.shelf_code && (
                <div className="border-t border-slate-100 p-5 dark:border-slate-800">
                  <div className="grid gap-4 md:grid-cols-2">
                    <img
                      src={selectedSampleObj.url}
                      alt={selectedSampleObj.stock_scenario}
                      className="max-h-72 w-full rounded-md border border-slate-200 object-contain bg-slate-100 dark:border-slate-700"
                    />
                    <div className="space-y-2 text-xs">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        Loaded Visual Sample: {selectedSampleObj.shelf_category} ({selectedSampleObj.stock_scenario})
                      </p>
                      <p className="text-slate-500">{selectedSampleObj.description}</p>
                      <p className="rounded bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                        {samplesQ.data?.open_vocab_evaluation?.conclusion ||
                          "No custom YOLO model trained for these packaged SKUs yet — enter observed counts manually below."}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </Card>
          )}

          <Card>
            <CardHeader
              title={`Manual Physical Stock Audit — Shelf ${selectedShelf.shelf_code} (${selectedShelf.name})`}
              description="No trained YOLO weights are bound to this aisle yet. Submit verified shelf counts below or bind a custom model in Model Management."
              action={
                <Link
                  to="/models"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Model Management
                </Link>
              }
            />
            <div className="space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {selectedShelf.assigned_products.map((ap) => (
                  <div
                    key={ap.product_id}
                    className="flex items-center justify-between gap-3 rounded-md border border-slate-200 p-3 dark:border-slate-700"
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
                      value={manualCounts[ap.product_id] ?? 0}
                      onChange={(e) =>
                        setManualCounts((prev) => ({
                          ...prev,
                          [ap.product_id]: Math.max(0, Number(e.target.value)),
                        }))
                      }
                      className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 text-right text-sm font-semibold dark:border-slate-600 dark:bg-slate-800"
                    />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional audit notes (e.g., Floor associate verification)..."
                  className="min-w-[260px] flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <Button
                  type="button"
                  loading={manualAuditMutation.isPending}
                  onClick={() => manualAuditMutation.mutate()}
                  disabled={selectedShelf.assigned_products.length === 0}
                >
                  <ClipboardCheck className="h-4 w-4" />
                  Submit Verified Shelf Audit
                </Button>
              </div>
            </div>
          </Card>
        </div>
      ) : (
      /* Stage 1-3: Acquisition & Settings */
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="1. Shelf Image Acquisition"
            description="Upload a shelf photo, capture via camera, or select a stock scenario sample"
          />
          <div className="space-y-4 p-5">
            {/* Three Input Mode Tabs */}
            <div className="flex flex-wrap gap-2">
              {[
                { key: "upload" as const, label: "Upload Shelf Image", icon: Upload },
                { key: "camera" as const, label: "Capture Shelf Image", icon: Camera },
                { key: "sample" as const, label: "Select Sample Image", icon: ImageIcon },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      setInputTab(t.key);
                      if (t.key === "camera" && !cameraOpen) startCamera();
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      inputTab === t.key
                        ? "border-slate-900 bg-slate-900 text-white dark:border-emerald-600 dark:bg-emerald-600"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Shelf-specific quick scenario thumbnails */}
            {shelfSamples.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Shelf {selectedShelfCode} Quick Sample Scenarios
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {shelfSamples.map((s) => (
                    <button
                      key={s.name}
                      type="button"
                      onClick={() => selectGallerySample(s)}
                      className={`overflow-hidden rounded-md border bg-white text-left transition-all dark:bg-slate-900 ${
                        selectedSample === s.name
                          ? "border-emerald-500 ring-2 ring-emerald-500/20"
                          : "border-slate-200 hover:border-slate-300 dark:border-slate-700"
                      }`}
                    >
                      <img src={s.url} alt={s.stock_scenario} className="aspect-[4/3] w-full object-cover" />
                      <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px]">
                        <ScenarioBadge scenario={s.stock_scenario} />
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          {s.total_verified_units} units
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Drag & Drop Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleFileSelect(f, "upload");
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors ${
                dragActive
                  ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30"
                  : "border-slate-300 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-600"
              }`}
            >
              <Upload className="h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                Drop a shelf photograph here, or click to browse
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Supports JPG, JPEG, PNG, WEBP up to 15 MB
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileSelect(f, "upload");
                }}
              />
            </div>

            {/* Sample Selector + Camera Trigger */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Pre-loaded Sample Shelf Images
                </label>
                <select
                  value={selectedSample}
                  onChange={(e) => handleSampleChange(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">-- Select sample image --</option>
                  {samplesQ.data?.samples.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} ({s.size_kb} KB)
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end gap-2">
                <Button type="button" variant="secondary" className="w-full" onClick={startCamera}>
                  <Camera className="h-4 w-4" />
                  Capture from Camera
                </Button>
              </div>
            </div>

            {cameraError && (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                {cameraError}
              </p>
            )}

            {cameraOpen && (
              <div className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <video ref={videoRef} autoPlay playsInline className="w-full rounded-md bg-black" />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      streamRef.current?.getTracks().forEach((t) => t.stop());
                      setCameraOpen(false);
                    }}
                  >
                    Close Camera
                  </Button>
                  <Button type="button" size="sm" onClick={captureFromCamera}>
                    Capture Frame
                  </Button>
                </div>
              </div>
            )}

            {previewUrl && !result && (
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <p className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  Selected Shelf Preview ({selectedFile?.name || selectedSample})
                </p>
                <img
                  src={previewUrl}
                  alt="Selected shelf preview"
                  className="max-h-72 w-full rounded-md object-contain bg-slate-100 dark:bg-slate-950"
                />
              </div>
            )}
          </div>
        </Card>

        {/* Stage 3: Settings Panel */}
        <Card>
          <CardHeader
            title="2. Detection & Risk Parameters"
            description="Configure inference and restock window"
            action={<SlidersHorizontal className="h-4 w-4 text-slate-400" />}
          />
          <div className="space-y-4 p-5 text-xs">
            <div>
              <div className="flex justify-between font-medium">
                <span>Confidence Threshold</span>
                <span>{confThreshold.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.05}
                value={confThreshold}
                onChange={(e) => setConfThreshold(parseFloat(e.target.value))}
                className="mt-1.5 w-full accent-slate-900 dark:accent-emerald-500"
              />
            </div>

            <div>
              <div className="flex justify-between font-medium">
                <span>NMS IoU Threshold</span>
                <span>{iouThreshold.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={0.8}
                step={0.05}
                value={iouThreshold}
                onChange={(e) => setIouThreshold(parseFloat(e.target.value))}
                className="mt-1.5 w-full accent-slate-900 dark:accent-emerald-500"
              />
            </div>

            <div>
              <div className="flex justify-between font-medium">
                <span>Expected Restocking Duration</span>
                <span>{restockingDuration} hrs</span>
              </div>
              <input
                type="range"
                min={1}
                max={48}
                step={1}
                value={restockingDuration}
                onChange={(e) => setRestockingDuration(parseInt(e.target.value, 10))}
                className="mt-1.5 w-full accent-slate-900 dark:accent-emerald-500"
              />
            </div>

            <label className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <span className="font-medium">Gaussian Blur + CLAHE Preprocessing</span>
              <input
                type="checkbox"
                checked={preprocessingEnabled}
                onChange={(e) => setPreprocessingEnabled(e.target.checked)}
              />
            </label>

            <label className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <span className="font-medium">HSV Brand Color Refinement</span>
              <input
                type="checkbox"
                checked={hsvRefinementEnabled}
                onChange={(e) => setHsvRefinementEnabled(e.target.checked)}
              />
            </label>

            <div>
              <label className="mb-1 block font-medium">Inspection Notes (Optional)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Aisle 4 Beverage Cooler - Morning Audit"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <Button
              type="button"
              className="w-full"
              loading={analyzeMutation.isPending}
              onClick={runAnalysis}
            >
              <ScanLine className="h-4 w-4" />
              {analyzeMutation.isPending ? "Running YOLO & Financial Pipeline..." : "Run Shelf Inspection"}
            </Button>
          </div>
        </Card>
      </div>
      )}

      {/* Results Section */}
      {result && (
        <div className="space-y-6">
          {/* Model Mode & Quality Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <Link
                to={`/shelves/${result.shelf_code}`}
                className="rounded bg-slate-900 px-2 py-0.5 font-bold text-white hover:bg-emerald-600 dark:bg-slate-700"
              >
                {result.shelf_code}: {result.shelf_name}
              </Link>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Inspection {result.inspection_code}
              </span>
              <span
                className={`rounded px-2 py-0.5 font-medium ${
                  result.model_mode === "custom"
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                }`}
              >
                {result.model_name}
              </span>
              <span className="text-slate-500">
                Brightness: {result.brightness_score}/255 · Sharpness: {result.sharpness_score} · Quality:{" "}
                <strong className="uppercase">{result.image_quality_status}</strong>
              </span>
            </div>
            <div className="flex gap-2">
              <a
                href={api.reportDownloadUrl(result.id, "csv")}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export CSV
              </a>
              <a
                href={api.reportDownloadUrl(result.id, "pdf")}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-emerald-600"
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF Report
              </a>
            </div>
          </div>

          {result.image_quality_warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4" />
                Image Quality Warning
              </p>
              <ul className="mt-1 list-disc pl-5">
                {result.image_quality_warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {selectedSampleObj &&
            selectedSampleObj.filename === result.original_filename &&
            Object.keys(selectedSampleObj.verified_visible_counts || {}).length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/60">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Reference Ground-Truth vs Live AI Detection ({selectedSampleObj.sample_id})
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Verified reference counts below are benchmark ground-truth labels for this sample image and never replace live YOLO detections.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {Object.entries(selectedSampleObj.verified_visible_counts).map(([brand, refQty]) => {
                    const aiQty = result.stock_results.find((sr) => sr.product_name === brand)?.detected_quantity ?? 0;
                    return (
                      <span
                        key={brand}
                        className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                      >
                        <strong>{brand}:</strong> AI detected {aiQty} / Verified {refQty}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

          {/* KPI Summary */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Detected Items"
              value={result.total_detected_items}
              subtext={`Avg confidence ${(result.avg_confidence * 100).toFixed(1)}%`}
              icon={ImageIcon}
            />
            <KpiCard
              label="Overall Availability"
              value={`${result.overall_availability_pct}%`}
              subtext={result.shelf_health_status}
              icon={CheckCircle2}
              tone={result.overall_availability_pct >= 80 ? "emerald" : "amber"}
            />
            <KpiCard
              label="Est. Revenue at Risk"
              value={formatCurrency(result.total_revenue_at_risk, sym)}
              subtext={result.highest_risk_product ? `Top risk: ${result.highest_risk_product}` : "No loss risk"}
              icon={AlertTriangle}
              tone={result.total_revenue_at_risk > 0 ? "red" : "emerald"}
            />
            <KpiCard
              label="Est. Profit at Risk"
              value={formatCurrency(result.total_profit_at_risk, sym)}
              subtext={`Restock window: ${restockingDuration} hrs`}
              icon={ScanLine}
            />
          </div>

          {/* Side-by-side Original, Preprocessed, and Annotated */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader
                title="Original Shelf Photograph"
                description={`${result.image_width} × ${result.image_height}px · ${result.file_size_kb} KB`}
              />
              <div className="p-4">
                <img
                  src={result.original_image_url}
                  alt="Original shelf"
                  className="max-h-80 w-full rounded-md bg-slate-100 object-contain dark:bg-slate-950"
                />
              </div>
            </Card>
            <Card>
              <CardHeader
                title="Preprocessed (Blur + CLAHE)"
                description={
                  result.preprocessing_enabled
                    ? "3×3 Gaussian Blur + LAB CLAHE equalization"
                    : "Preprocessing disabled (raw resize)"
                }
              />
              <div className="p-4">
                <img
                  src={result.preprocessed_image_url || result.original_image_url}
                  alt="Preprocessed shelf"
                  className="max-h-80 w-full rounded-md bg-slate-100 object-contain dark:bg-slate-950"
                />
              </div>
            </Card>
            <Card>
              <CardHeader
                title="AI Detection & Recognition Output"
                description={
                  result.hsv_refinement_enabled
                    ? "YOLO boxes + IoU/IoMin NMS + HSV refinement"
                    : "YOLO bounding boxes + IoU/IoMin NMS"
                }
              />
              <div className="p-4">
                <img
                  src={result.annotated_image_url}
                  alt="Annotated YOLO detections"
                  className="max-h-80 w-full rounded-md bg-slate-100 object-contain dark:bg-slate-950"
                />
              </div>
            </Card>
          </div>

          {/* Structured Detection Log & Restocking Recommendations */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title={`Detection Bounding-Box Log (${result.detections.length})`}
                description="Individual localized items with raw vs HSV-refined labels"
              />
              <div className="max-h-64 overflow-y-auto overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-100 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800">
                    <tr>
                      <th className="px-4 py-2 font-medium">#</th>
                      <th className="px-4 py-2 font-medium">Product</th>
                      <th className="px-4 py-2 font-medium">Confidence</th>
                      <th className="px-4 py-2 font-medium">HSV</th>
                      <th className="px-4 py-2 font-medium">BBox (x1,y1,x2,y2)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {result.detections.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-4 text-center text-slate-500">
                          No products detected at confidence {result.confidence_threshold.toFixed(2)}.
                        </td>
                      </tr>
                    ) : (
                      result.detections.map((d, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2 text-slate-500">{idx + 1}</td>
                          <td className="px-4 py-2 font-medium">{d.detected_label}</td>
                          <td className="px-4 py-2">{(d.confidence * 100).toFixed(1)}%</td>
                          <td className="px-4 py-2 text-[11px] text-slate-500">
                            {d.hsv_refined ? `Refined (${d.yolo_raw_label})` : "Matched"}
                          </td>
                          <td className="px-4 py-2 font-mono text-[11px]">
                            ({d.bbox_x1}, {d.bbox_y1}, {d.bbox_x2}, {d.bbox_y2})
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Generated Restocking Recommendations"
                description="Automatically persisted to task workflow"
              />
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {result.restocking_tasks.length === 0 ? (
                  <p className="p-6 text-center text-xs text-emerald-600">
                    All visible shelf products meet minimum stock thresholds.
                  </p>
                ) : (
                  result.restocking_tasks.map((t) => (
                    <div key={t.id} className="flex items-start justify-between gap-3 px-4 py-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          Priority #{t.priority_rank}: {t.product_name}
                        </p>
                        <p className="mt-0.5 text-slate-500 dark:text-slate-400">{t.recommendation_message}</p>
                      </div>
                      <RiskBadge level={t.risk_level} />
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>

          {/* Stock & Revenue Tables */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Module 3: Shelf Stock Availability"
                description={result.inventory_scope_note}
              />
              <div className="p-4">
                <StockAvailabilityChart items={result.stock_results} />
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="py-2 font-medium">Product</th>
                        <th className="py-2 font-medium">Detected</th>
                        <th className="py-2 font-medium">Target</th>
                        <th className="py-2 font-medium">Shortage</th>
                        <th className="py-2 font-medium">Condition</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {result.stock_results.map((sr) => (
                        <tr key={sr.product_name}>
                          <td className="py-2 font-medium">{sr.product_name}</td>
                          <td className="py-2">{sr.detected_quantity}</td>
                          <td className="py-2">{sr.target_quantity}</td>
                          <td className="py-2">{sr.shortage_quantity}</td>
                          <td className="py-2">
                            <ConditionBadge condition={sr.stock_condition} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Module 4: Estimated Revenue Loss & Priority"
                description="Projected revenue at risk (not recorded financial loss)"
              />
              <div className="p-4">
                <RevenueRiskChart items={result.revenue_estimates} currencySymbol={sym} />
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="py-2 font-medium">Rank</th>
                        <th className="py-2 font-medium">Product</th>
                        <th className="py-2 font-medium">Exp. Demand</th>
                        <th className="py-2 font-medium">Unmet</th>
                        <th className="py-2 font-medium">Est. Loss</th>
                        <th className="py-2 font-medium">Risk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {result.revenue_estimates.map((reItem) => (
                        <tr key={reItem.product_name}>
                          <td className="py-2 font-semibold">#{reItem.priority_rank}</td>
                          <td className="py-2 font-medium">{reItem.product_name}</td>
                          <td className="py-2">{reItem.expected_demand}</td>
                          <td className="py-2">{reItem.unmet_demand}</td>
                          <td className="py-2 font-semibold text-red-600 dark:text-red-400">
                            {formatCurrency(reItem.potential_revenue_loss, sym)}
                          </td>
                          <td className="py-2">
                            <RiskBadge level={reItem.risk_level} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Full Sample Image Gallery */}
      {allSamples.length > 0 && (
        <SampleGallerySection
          samples={allSamples}
          selectedSampleName={selectedSample}
          onSelectSample={(s) => {
            selectGallerySample(s);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          syntheticDisclosure={samplesQ.data?.synthetic_disclosure}
          pendingShelves={samplesQ.data?.generation_status_summary?.pending_shelves}
        />
      )}
    </div>
  );
}
