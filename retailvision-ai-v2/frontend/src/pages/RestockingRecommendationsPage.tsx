import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CheckCircle2, ClipboardList, Clock, PlayCircle } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { formatCurrency, formatDateTime } from "../utils/format";
import { Button, Card, CardHeader, EmptyState, RiskBadge, SkeletonBlock } from "../components/ui/Primitives";

export function RestockingRecommendationsPage() {
  const queryClient = useQueryClient();
  const { isAdmin, openLoginModal } = useAuth();
  const { notify } = useToast();
  const [statusFilter, setStatusFilter] = useState("all");
  const [shelfFilter, setShelfFilter] = useState("all");

  const shelvesQ = useQuery({ queryKey: ["shelves"], queryFn: () => api.listShelves() });
  const tasksQ = useQuery({
    queryKey: ["recommendations", statusFilter, shelfFilter],
    queryFn: () => api.listRecommendations(statusFilter, shelfFilter),
  });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const sym = settingsQ.data?.currency_symbol || "₹";

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "pending" | "in_progress" | "completed" }) =>
      api.updateRecommendationStatus(id, status),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      notify("success", "Task updated", `${updated.product_name} marked as ${updated.status.replace("_", " ")}.`);
    },
    onError: (err) => {
      notify("error", "Update failed", err instanceof Error ? err.message : "Unable to update task");
    },
  });

  const handleStatusChange = (id: number, nextStatus: "pending" | "in_progress" | "completed") => {
    if (!isAdmin) {
      openLoginModal();
      return;
    }
    updateMutation.mutate({ id, status: nextStatus });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Restocking Recommendations &amp; Task Queue
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Prioritized store replenishment actions ranked by shortage severity and projected revenue risk.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={shelfFilter}
            onChange={(e) => setShelfFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">All Shelves</option>
            {(shelvesQ.data || []).map((s) => (
              <option key={s.shelf_code} value={s.shelf_code}>
                {s.shelf_code} — {s.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">All Task Statuses</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
          </select>
        </div>
      </div>

      {tasksQ.isLoading ? (
        <SkeletonBlock className="h-64 w-full" />
      ) : (tasksQ.data || []).length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No restocking tasks found"
          description="No replenishment tasks match the selected filter."
        />
      ) : (
        <Card>
          <CardHeader title="Prioritized Action Plan" description="Track pending, in-progress, and completed shelf restocks" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Priority</th>
                  <th className="px-4 py-2.5 font-medium">Shelf</th>
                  <th className="px-4 py-2.5 font-medium">Product</th>
                  <th className="px-4 py-2.5 font-medium">Shortage / Restock</th>
                  <th className="px-4 py-2.5 font-medium">Revenue at Risk</th>
                  <th className="px-4 py-2.5 font-medium">Risk</th>
                  <th className="px-4 py-2.5 font-medium">Recommendation</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Workflow Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(tasksQ.data || []).map((task) => (
                  <tr key={task.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-semibold">#{task.priority_rank}</td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/shelves/${task.shelf_code}`}
                        className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white hover:bg-emerald-600 dark:bg-slate-700"
                      >
                        {task.shelf_code}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {task.product_name}
                    </td>
                    <td className="px-4 py-3">
                      {task.shortage_quantity} short · <strong>+{task.recommended_quantity} units</strong>
                    </td>
                    <td className="px-4 py-3 font-semibold text-red-600 dark:text-red-400">
                      {formatCurrency(task.revenue_at_risk, sym)}
                    </td>
                    <td className="px-4 py-3">
                      <RiskBadge level={task.risk_level} />
                    </td>
                    <td className="max-w-xs px-4 py-3 text-slate-600 dark:text-slate-300">
                      {task.recommendation_message}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium capitalize ${
                          task.status === "completed"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : task.status === "in_progress"
                            ? "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                            : "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                        }`}
                      >
                        {task.status === "completed" && <CheckCircle2 className="h-3 w-3" />}
                        {task.status === "in_progress" && <PlayCircle className="h-3 w-3" />}
                        {task.status === "pending" && <Clock className="h-3 w-3" />}
                        {task.status.replace("_", " ")}
                      </span>
                      {task.completed_at && (
                        <span className="mt-0.5 block text-[10px] text-slate-400">
                          {formatDateTime(task.completed_at)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        {task.status !== "in_progress" && task.status !== "completed" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleStatusChange(task.id, "in_progress")}
                          >
                            Start
                          </Button>
                        )}
                        {task.status !== "completed" && (
                          <Button
                            size="sm"
                            onClick={() => handleStatusChange(task.id, "completed")}
                          >
                            Complete
                          </Button>
                        )}
                        {task.status === "completed" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleStatusChange(task.id, "pending")}
                          >
                            Reopen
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
    </div>
  );
}
