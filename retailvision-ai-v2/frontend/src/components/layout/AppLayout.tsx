import React, { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Boxes,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Cpu,
  FileSpreadsheet,
  History,
  Info,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Package,
  Presentation,
  RotateCcw,
  ScanLine,
  Settings,
  ShieldCheck,
  Sun,
  TrendingDown,
  X,
} from "lucide-react";
import { api } from "../../services/api";
import { useAuth } from "../../hooks/useAuth";
import { useTheme } from "../../hooks/useTheme";
import { useToast } from "../../hooks/useToast";
import { cn } from "../../utils/format";
import { Button, Modal } from "../ui/Primitives";

const NAV_SECTIONS = [
  {
    label: "Overview",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard },
      { to: "/store", label: "Store Overview", icon: LayoutGrid },
    ],
  },
  {
    label: "Shelf Management",
    items: [
      { to: "/shelves", label: "All Shelves", icon: Layers },
      { to: "/scanner", label: "Shelf Scanner", icon: ScanLine },
      { to: "/products", label: "Product Catalogue", icon: Package },
      { to: "/stock", label: "Stock Availability", icon: Boxes },
    ],
  },
  {
    label: "Business Intelligence",
    items: [
      { to: "/revenue", label: "Revenue Analytics", icon: TrendingDown },
      { to: "/recommendations", label: "Restocking Recommendations", icon: ClipboardList },
      { to: "/history", label: "Inspection History", icon: History },
      { to: "/reports", label: "Reports", icon: FileSpreadsheet },
    ],
  },
  {
    label: "Administration",
    items: [
      { to: "/models", label: "Model Management", icon: Cpu },
      { to: "/settings", label: "Settings", icon: Settings },
      { to: "/about", label: "About System", icon: Info },
    ],
  },
];

export function AppLayout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [presentationMode, setPresentationMode] = useState<boolean>(
    () => localStorage.getItem("rv_presentation_mode") === "true"
  );
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  const { user, isAdmin, loginModalOpen, openLoginModal, closeLoginModal, login, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notify } = useToast();

  const togglePresentationMode = () => {
    setPresentationMode((prev) => {
      const next = !prev;
      localStorage.setItem("rv_presentation_mode", String(next));
      return next;
    });
  };

  const resetDemoMutation = useMutation({
    mutationFn: () => api.resetDemo(),
    onSuccess: (res) => {
      queryClient.invalidateQueries();
      notify("success", "Demo state reset", res.message);
    },
    onError: (err) => {
      notify("error", "Reset failed", err instanceof Error ? err.message : "Admin login required to reset demo data.");
    },
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    try {
      const logged = await login(username, password);
      notify("success", "Signed in", `Authenticated as ${logged.full_name} (${logged.role}).`);
      setPassword("");
    } catch (err) {
      notify("error", "Sign-in failed", err instanceof Error ? err.message : "Invalid credentials");
    } finally {
      setSigningIn(false);
    }
  };

  const SidebarContent = ({ isMobile = false }: { isMobile?: boolean }) => (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      {/* Brand Header */}
      <div className="flex h-14 items-center justify-between border-b border-slate-800/80 px-4">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-white">
            <Activity className="h-4 w-4" />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight text-white">RetailVision AI</p>
              <p className="truncate text-[11px] text-slate-400">Shelf &amp; Revenue Intel</p>
            </div>
          )}
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Primary Navigation">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label}>
            {(!collapsed || isMobile) && (
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {section.label}
              </p>
            )}
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    onClick={() => isMobile && setMobileOpen(false)}
                    title={collapsed && !isMobile ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors",
                        isActive
                          ? "bg-slate-800 text-white"
                          : "text-slate-400 hover:bg-slate-900 hover:text-slate-100",
                        collapsed && !isMobile && "justify-center px-2"
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Status */}
      <div className="border-t border-slate-800/80 p-3">
        <div
          className={cn(
            "flex items-center gap-2 rounded-md bg-slate-900 px-2.5 py-2 text-xs",
            collapsed && !isMobile && "justify-center px-1"
          )}
        >
          <BarChart3 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          {(!collapsed || isMobile) && (
            <span className="truncate text-slate-300">YOLOv8 + Revenue Engine</span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-slate-800 transition-all duration-200 lg:block",
          collapsed ? "w-16" : "w-64"
        )}
      >
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64">
            <SidebarContent isMobile />
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                ITA 0506 Retail Shelf Intelligence Platform
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePresentationMode}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                presentationMode
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              )}
            >
              <Presentation className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{presentationMode ? "Demo Mode: ON" : "Demo Mode"}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {isAdmin && user ? (
              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20 sm:inline-flex dark:bg-emerald-950/60 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin: {user.username}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    logout();
                    notify("info", "Signed out", "Switched to read-only viewer session.");
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </Button>
              </div>
            ) : (
              <Button variant="secondary" size="sm" onClick={openLoginModal}>
                <LogIn className="h-3.5 w-3.5" />
                Admin Sign In
              </Button>
            )}
          </div>
        </header>

        {presentationMode && (
          <div className="border-b border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-100">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                  Capstone Demo Mode
                </span>
                <span className="text-emerald-900 dark:text-emerald-200">
                  Flow:{" "}
                  <button type="button" onClick={() => navigate("/store")} className="font-semibold underline">
                    1. Store Overview
                  </button>{" "}
                  →{" "}
                  <button type="button" onClick={() => navigate("/shelves/A3")} className="font-semibold underline">
                    2. Select A3 (or A1–A10)
                  </button>{" "}
                  →{" "}
                  <button type="button" onClick={() => navigate("/scanner?shelf=A3")} className="font-semibold underline">
                    3. Sample Gallery &amp; Analysis
                  </button>{" "}
                  →{" "}
                  <button type="button" onClick={() => navigate("/")} className="font-semibold underline">
                    4. Updated Store Dashboard
                  </button>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={resetDemoMutation.isPending}
                  onClick={() => {
                    if (!isAdmin) {
                      openLoginModal();
                      return;
                    }
                    resetDemoMutation.mutate();
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Demo Inspections
                </Button>
                <button
                  type="button"
                  onClick={togglePresentationMode}
                  aria-label="Hide demo banner"
                  className="rounded p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/40"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      {/* Admin Login Modal */}
      <Modal open={loginModalOpen} onClose={closeLoginModal} title="Administrator Authentication">
        <form onSubmit={handleLogin} className="space-y-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sign in with administrator credentials to add/modify catalog products, import sales records,
            update restocking task statuses, delete inspection logs, or save system settings.
          </p>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter admin password"
              required
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <p className="rounded-md bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            Default local admin credentials configured in <code>.env</code>: <code>admin</code> /{" "}
            <code>RetailVision@2026</code>
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={closeLoginModal}>
              Cancel
            </Button>
            <Button type="submit" loading={signingIn}>
              Sign In
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
