import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./hooks/useAuth";
import { ThemeProvider } from "./hooks/useTheme";
import { ToastProvider } from "./hooks/useToast";
import { AppLayout } from "./components/layout/AppLayout";
import { StoreOverviewPage } from "./pages/StoreOverviewPage";
import { AllShelvesPage } from "./pages/AllShelvesPage";
import { ShelfDetailPage } from "./pages/ShelfDetailPage";
import { ModelManagementPage } from "./pages/ModelManagementPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ShelfScannerPage } from "./pages/ShelfScannerPage";
import { ProductManagementPage } from "./pages/ProductManagementPage";
import { StockAvailabilityPage } from "./pages/StockAvailabilityPage";
import { RevenueAnalyticsPage } from "./pages/RevenueAnalyticsPage";
import { RestockingRecommendationsPage } from "./pages/RestockingRecommendationsPage";
import { InspectionHistoryPage } from "./pages/InspectionHistoryPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { AboutSystemPage } from "./pages/AboutSystemPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route element={<AppLayout />}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/store" element={<StoreOverviewPage />} />
                  <Route path="/shelves" element={<AllShelvesPage />} />
                  <Route path="/shelves/:shelfCode" element={<ShelfDetailPage />} />
                  <Route path="/scanner" element={<ShelfScannerPage />} />
                  <Route path="/products" element={<ProductManagementPage />} />
                  <Route path="/stock" element={<StockAvailabilityPage />} />
                  <Route path="/history" element={<InspectionHistoryPage />} />
                  <Route path="/revenue" element={<RevenueAnalyticsPage />} />
                  <Route path="/recommendations" element={<RestockingRecommendationsPage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/models" element={<ModelManagementPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/about" element={<AboutSystemPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
