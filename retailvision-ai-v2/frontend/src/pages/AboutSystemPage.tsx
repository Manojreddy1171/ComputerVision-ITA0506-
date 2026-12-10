import { useQuery } from "@tanstack/react-query";
import { api } from "../services/api";
import { Card, CardHeader } from "../components/ui/Primitives";

const FIVE_MODULES = [
  {
    num: "Module 1",
    title: "Intelligent Shelf Image Acquisition & Preprocessing",
    desc: "Validates JPG/JPEG/PNG/WEBP formats and dimensions, applies proportional resizing (max 1280px), Gaussian Blur noise reduction, LAB-space CLAHE contrast enhancement, and brightness/sharpness quality scoring.",
  },
  {
    num: "Module 2",
    title: "AI-Based Product Detection, Recognition & Counting",
    desc: "Uses Ultralytics YOLOv8 (models/best.pt) with class-agnostic NMS, IoU/IoMin enclosing-box suppression, brand-color background filtering, and optional HSV chromatic refinement for Coke, Pepsi, and Sprite.",
  },
  {
    num: "Module 3",
    title: "Intelligent Shelf Condition & Availability Analysis",
    desc: "Compares visible shelf detections against configurable product thresholds (Available >= 5, Low Stock 1–4, Out of Stock 0, Verification Required for unreliable images) and persists inspection records.",
  },
  {
    num: "Module 4",
    title: "Intelligent Revenue Loss Estimation & Financial Risk Analysis",
    desc: "Computes Expected Demand, Unmet Demand, Potential Revenue Loss, and Potential Profit Loss from historical sales or configured assumptions, ranking restocking priority across 1–48h durations.",
  },
  {
    num: "Module 5",
    title: "Intelligent Retail Monitoring & Business Analytics Dashboard",
    desc: "Integrates live shelf counts, financial risk charts, trend lines, restocking workflows, and downloadable CSV/PDF executive reports backed by SQLAlchemy persistence.",
  },
];

export function AboutSystemPage() {
  const sysQ = useQuery({ queryKey: ["system-info"], queryFn: api.systemInfo });
  const info = sysQ.data as
    | {
        model?: { model_mode: string; model_name: string; supported_classes: string[] };
        dataset?: { classes: string[]; train_images: number; val_images: number; test_images: number };
        recorded_training_metrics?: {
          logged_epochs: number;
          configured_target_epochs_in_script: number;
          precision_epoch_3: number;
          recall_epoch_3: number;
          map50_epoch_3: number;
          map50_95_epoch_3: number;
          note: string;
        };
      }
    | undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          About RetailVision AI (ITA 0506 Capstone)
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          System architecture, five core academic modules, recorded model metrics, and engineering boundaries.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Problem Statement & Proposed Solution" />
          <div className="space-y-2.5 p-5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <p>
              <strong>Problem:</strong> Manual retail shelf auditing is time-consuming and frequently misses fast-moving
              shelf stockouts, causing preventable lost sales and suboptimal replenishment prioritization.
            </p>
            <p>
              <strong>Solution:</strong> RetailVision AI couples automated YOLOv8 + OpenCV shelf product counting with
              demand-aware revenue risk estimation so store managers know not only <em>which</em> items are low on the
              shelf, but <em>which product to restock first</em> to protect revenue.
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Technology Stack & Architecture" />
          <div className="grid grid-cols-2 gap-2 p-5 text-xs">
            <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
              <p className="font-semibold">Frontend</p>
              <p className="mt-0.5 text-slate-500">React 19, TypeScript, Vite, Tailwind CSS, Recharts, TanStack Query</p>
            </div>
            <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
              <p className="font-semibold">Backend &amp; CV</p>
              <p className="mt-0.5 text-slate-500">FastAPI, Pydantic v2, Ultralytics YOLOv8, OpenCV, ReportLab</p>
            </div>
            <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
              <p className="font-semibold">Persistence</p>
              <p className="mt-0.5 text-slate-500">SQLAlchemy 2.0, Alembic migrations, SQLite (PostgreSQL-ready)</p>
            </div>
            <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
              <p className="font-semibold">Deployment</p>
              <p className="mt-0.5 text-slate-500">Docker, Docker Compose, Nginx SPA + Uvicorn API</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Five Core Modules */}
      <Card>
        <CardHeader title="Five Core Academic Modules" />
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {FIVE_MODULES.map((m) => (
            <div key={m.num} className="p-4">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">{m.num}</p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">{m.title}</p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{m.desc}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Recorded Model & Dataset Info */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Model & Dataset Facts (Recorded)" />
          <div className="space-y-2 p-5 text-xs text-slate-600 dark:text-slate-300">
            <p>
              <strong>Active Model:</strong> {info?.model?.model_name || "Custom Retail YOLOv8n (models/best.pt)"}
            </p>
            <p>
              <strong>Supported YOLO Classes:</strong>{" "}
              {(info?.model?.supported_classes || ["Coke", "Pepsi", "Sprite"]).join(", ")}
            </p>
            <p>
              <strong>Dataset Split:</strong> {info?.dataset?.train_images ?? 18} Train ·{" "}
              {info?.dataset?.val_images ?? 6} Val · {info?.dataset?.test_images ?? 4} Test images
            </p>
            <p>
              <strong>Recorded Evaluation Metrics (Epoch 3 of logged run in results.csv):</strong>{" "}
              mAP@0.50 = {info?.recorded_training_metrics?.map50_epoch_3 ?? 0.50715}, mAP@0.50:0.95 ={" "}
              {info?.recorded_training_metrics?.map50_95_epoch_3 ?? 0.41801}, Precision ={" "}
              {info?.recorded_training_metrics?.precision_epoch_3 ?? 0.38287}, Recall ={" "}
              {info?.recorded_training_metrics?.recall_epoch_3 ?? 0.80952}.
            </p>
            <p className="text-[11px] text-slate-500">{info?.recorded_training_metrics?.note}</p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Known Limitations & Future Enhancements" />
          <div className="grid gap-3 p-5 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">Current Limitations</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>Detects only visible front-facing shelf units, not backroom or deep-row occluded cans.</li>
                <li>YOLO weights are trained on 3 classes (Coke, Pepsi, Sprite) from a 3-epoch logged run.</li>
                <li>Operates on captured shelf photos rather than live continuous CCTV video streams.</li>
              </ul>
            </div>
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">Future Enhancements</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>Full 50+ epoch retraining on expanded multi-angle real supermarket datasets.</li>
                <li>Continuous RTSP IP-camera stream ingestion and automated POS ERP sync.</li>
                <li>Planogram spatial compliance verification across multi-tier gondola layouts.</li>
              </ul>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
