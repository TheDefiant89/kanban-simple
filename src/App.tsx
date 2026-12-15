import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/query-client";
import { AuthProvider } from "@/features/auth/auth-context";
import { AuthLayout } from "@/layouts/AuthLayout";
import { AppLayout } from "@/layouts/AppLayout";
import { ProtectedRoute, PublicOnlyRoute } from "@/layouts/ProtectedRoute";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BrandMark } from "@/components/shared/brand-mark";

const Login = lazy(() => import("@/pages/Login"));
const Register = lazy(() => import("@/pages/Register"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Board = lazy(() => import("@/pages/Board"));
const Settings = lazy(() => import("@/pages/Settings"));
const Calendar = lazy(() => import("@/pages/Calendar"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const Help = lazy(() => import("@/pages/Help"));

function PageFallback() {
  return (
    <div className="flex flex-1 items-center justify-center py-24">
      <BrandMark size={32} className="animate-pulse" />
    </div>
  );
}

const basename = import.meta.env.BASE_URL.replace(/\/$/, "");

// Warm the heaviest route chunks (Board pulls in dnd-kit) while the browser
// is idle, so dashboard → board navigation doesn't pay a chunk download.
function useIdleRoutePrefetch() {
  useEffect(() => {
    const prefetch = () => {
      void import("@/pages/Board");
      void import("@/pages/Dashboard");
    };
    // Safari still lacks requestIdleCallback; fall back to a timeout.
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(prefetch, { timeout: 5000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(prefetch, 2000);
    return () => window.clearTimeout(id);
  }, []);
}

export default function App() {
  useIdleRoutePrefetch();
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={basename}>
        <AuthProvider>
          <TooltipProvider delayDuration={200}>
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route element={<PublicOnlyRoute />}>
                  <Route element={<AuthLayout />}>
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />
                    <Route path="/forgot-password" element={<ForgotPassword />} />
                  </Route>
                </Route>

                <Route path="/reset-password" element={<AuthLayout />}>
                  <Route index element={<ResetPassword />} />
                </Route>

                <Route element={<ProtectedRoute />}>
                  <Route element={<AppLayout />}>
                    <Route path="/dashboard" element={<Dashboard />} />
                    <Route path="/board/:slug" element={<Board />} />
                    <Route path="/calendar" element={<Calendar />} />
                    <Route path="/settings" element={<Settings />} />
                  </Route>
                </Route>

                <Route path="/help" element={<Help />} />

                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
            <Toaster />
          </TooltipProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
