import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/app/providers/AuthContext';
import { NotificationProvider } from '@/app/providers/NotificationContext';
import { QueryProvider } from '@/app/providers/QueryProvider';
import { Toaster } from '@/shared/components/ui/sonner';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { LandingPage } from '@/features/landing/LandingPage';
import { DispatcherDashboard } from '@/features/dashboards/DispatcherDashboard';
import { CourierDashboard } from '@/features/dashboards/CourierDashboard';
import { RoleHome } from '@/features/dashboards/RoleHome';
import type { Role } from '@/shared/types/auth';
import { BookingPage } from '@/features/customer-merchant/portal/BookingPage';
import { MerchantApplication, MerchantPage } from '@/features/customer-merchant/portal/MerchantPage';
import { MerchantDocs } from '@/features/customer-merchant/portal/MerchantDocs';
import { MerchantCreateOrderPage } from '@/features/merchant/MerchantCreateOrderPage';
import { MerchantImportPage } from '@/features/merchant/MerchantImportPage';
import { TrackingPage } from '@/features/customer-merchant/portal/TrackingPage';
import { AssistantChat } from '@/features/customer-merchant/portal/AssistantChat';
import { DesignSystemPage } from '@/features/design-system/DesignSystemPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { SwiftDropLoader } from '@/shared/components/vectors/SwiftDropLoader';
// TEMP-M7-OPS-ROUTES (import): ops workspace for ADMIN and DISPATCHER. Remove with the line below.
import { opsRoutes } from '@/features/dispatcher-admin/ops/opsRoutes';

function CustomerBookingAlias() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/portal/book', search }} replace />;
}

function PublicTrackingRedirect() {
  const { trackingNumber } = useParams<{ trackingNumber?: string }>();
  return <Navigate to={trackingNumber ? `/track/${encodeURIComponent(trackingNumber)}` : '/track'} replace />;
}

// Protected Route Guard
function SignedInHome() {
  const { user } = useAuth();
  switch (user?.role) {
    // TEMP-M7-OPS-ROUTES: ADMIN and DISPATCHER start in the ops workspace (was /admin/dashboard and /dispatcher/dashboard).
    case 'ADMIN': return <Navigate to="/ops" replace />;
    case 'DISPATCHER': return <Navigate to="/ops" replace />;
    case 'COURIER': return <Navigate to="/courier/dashboard" replace />;
    default: return <RoleHome />;
  }
}

function MerchantSessionGate({ children }: { children: React.ReactNode }) {
  const { user, refreshSession } = useAuth();
  const [attempted, setAttempted] = React.useState(false);

  React.useEffect(() => {
    if (user?.role !== 'CUSTOMER') return;
    let active = true;
    void refreshSession().finally(() => { if (active) setAttempted(true); });
    return () => { active = false; };
  }, [user?.id, user?.role, refreshSession]);

  if (user?.role === 'MERCHANT') return <>{children}</>;
  if (user?.role === 'CUSTOMER' && !attempted) return <SwiftDropLoader label="Opening merchant console…" />;
  if (user?.role === 'CUSTOMER') return <p className="p-5">If your application was approved, <Link to="/auth/login" className="underline">sign in again to open your merchant dashboard</Link>.</p>;
  return <Navigate to="/dashboard" replace />;
}

const ProtectedRoute: React.FC<{ children: React.ReactNode; role?: Role }> = ({ children, role }) => {
  const { isAuthenticated, isRestoringSession, user } = useAuth();
  if (isRestoringSession) return <SwiftDropLoader label="Restoring your session…" />;
  if (!isAuthenticated) {
    return <Navigate to="/auth/login" replace />;
  }
  if (role === 'MERCHANT') return <MerchantSessionGate>{children}</MerchantSessionGate>;
  if (role && user?.role !== role && !(role === 'CUSTOMER' && user?.role === 'MERCHANT')) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
};

export const AppRoutes: React.FC = () => {
  return (
    <Routes>
      <Route path="/auth/login" element={<LoginPage />} />
      <Route path="/auth/register" element={<RegisterPage />} />
      <Route path="/register" element={<Navigate to="/auth/register" replace />} />
      <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/forgot-password" element={<Navigate to="/auth/forgot-password" replace />} />
      <Route path="/portal/register" element={<Navigate to="/auth/register" replace />} />
      <Route path="/track" element={<TrackingPage />} />
      <Route path="/track/:trackingNumber" element={<TrackingPage />} />
      <Route path="/tracking" element={<Navigate to="/track" replace />} />
      <Route path="/tracking/:trackingNumber" element={<PublicTrackingRedirect />} />
      <Route path="/portal/tracking/:trackingNumber?" element={<ProtectedRoute><TrackingPage key="private" privateView /></ProtectedRoute>} />
      <Route path="/portal/book" element={<ProtectedRoute role="CUSTOMER"><BookingPage /></ProtectedRoute>} />
      <Route path="/customer/book" element={<CustomerBookingAlias />} />
      <Route path="/portal/merchants/apply" element={<ProtectedRoute role="CUSTOMER"><MerchantApplication /></ProtectedRoute>} />
      <Route path="/portal/merchants/orders" element={<ProtectedRoute role="MERCHANT"><MerchantPage key="orders" section="orders" /></ProtectedRoute>} />
      <Route path="/portal/merchants/new" element={<ProtectedRoute role="MERCHANT"><MerchantCreateOrderPage /></ProtectedRoute>} />
      <Route path="/portal/merchants/import" element={<ProtectedRoute role="MERCHANT"><MerchantImportPage /></ProtectedRoute>} />
      <Route path="/portal/merchants/api-keys" element={<ProtectedRoute role="MERCHANT"><MerchantPage key="api-keys" section="api-keys" /></ProtectedRoute>} />
      <Route path="/portal/merchants/webhooks" element={<ProtectedRoute role="MERCHANT"><MerchantPage key="webhooks" section="webhooks" /></ProtectedRoute>} />
      <Route path="/portal/merchants/docs" element={<ProtectedRoute role="MERCHANT"><MerchantDocs /></ProtectedRoute>} />

      {/* Dev-Only Design System Parity Studio (Gated out of production) */}
      {import.meta.env.DEV && (
        <Route path="/design-system" element={<DesignSystemPage />} />
      )}

      {/* Operations workspaces */}
      <Route
        path="/admin/dashboard"
        element={
          <ProtectedRoute role="ADMIN">
            <Navigate to="/ops" replace />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dispatcher/dashboard"
        element={
          <ProtectedRoute role="DISPATCHER">
            <DispatcherDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/courier/dashboard"
        element={
          <ProtectedRoute role="COURIER">
            <CourierDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/merchant/dashboard"
        element={
          <ProtectedRoute role="MERCHANT">
            <Navigate to="/dashboard" replace />
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer/dashboard"
        element={
          <ProtectedRoute role="CUSTOMER">
            <Navigate to="/dashboard" replace />
          </ProtectedRoute>
        }
      />

      {/* TEMP-M7-OPS-ROUTES: /ops/* workspace (role-filtered side menu). Delete this line and the import to roll back. */}
      {opsRoutes}

      {/* Aliases mapping to role consoles */}
      <Route
        path="/notifications"
        element={
          <ProtectedRoute>
            <NotificationsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <SignedInHome />
          </ProtectedRoute>
        }
      />
      <Route
        path="/ops/dashboard"
        element={
          <ProtectedRoute>
            <Navigate to="/dashboard" replace />
          </ProtectedRoute>
        }
      />
      <Route
        path="/portal/dashboard"
        element={
          <ProtectedRoute>
            <Navigate to="/dashboard" replace />
          </ProtectedRoute>
        }
      />

      {/* Public Landing & Default Fallback */}
      <Route path="/" element={<LandingPage />} />
      <Route path="*" element={<Navigate to="/auth/login" replace />} />
    </Routes>
  );
};

function RouteTransitionSplash() {
  const { pathname } = useLocation();
  const [visible, setVisible] = React.useState(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    return true;
  });
  const isFirstMount = React.useRef(true);

  React.useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisible(false);
      return;
    }
    const duration = isFirstMount.current ? 550 : 280;
    isFirstMount.current = false;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), duration);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  return <SwiftDropLoader overlay visible={visible} label="Loading page…" />;
}

const ASSISTANT_HIDDEN_PREFIXES = [
  '/auth',
  '/register',
  '/forgot-password',
  '/portal/register',
  '/ops',
  '/admin',
  '/dispatcher',
  '/courier',
  '/design-system',
];

function GlobalAssistant() {
  const { pathname } = useLocation();
  const { accessToken, user, isRestoringSession } = useAuth();
  const prevUserIdRef = React.useRef<string | null>(null);
  const [sessionResetKey, setSessionResetKey] = React.useState(0);

  React.useEffect(() => {
    if (isRestoringSession) return;
    const currentUserId = user?.id ?? null;
    const prevUserId = prevUserIdRef.current;

    // Keep Anonymous -> Sign-up/Sign-in continuity; clear on Logout or switching to a different user.id.
    if (prevUserId !== null && prevUserId !== currentUserId) {
      setSessionResetKey(k => k + 1);
    }
    prevUserIdRef.current = currentUserId;
  }, [user?.id, isRestoringSession]);

  const isStaffRole = user?.role === 'ADMIN' || user?.role === 'DISPATCHER' || user?.role === 'COURIER';
  const isHiddenRoute = ASSISTANT_HIDDEN_PREFIXES.some(
    prefix => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  return (
    <AssistantChat
      token={accessToken}
      role={user?.role ?? 'PUBLIC'}
      hidden={isStaffRole || isHiddenRoute}
      resetKey={sessionResetKey}
    />
  );
}

export const App: React.FC = () => {
  return (
    <QueryProvider>
      <AuthProvider>
        <NotificationProvider>
          <BrowserRouter>
            <RouteTransitionSplash />
            <AppRoutes />
            <GlobalAssistant />
            <Toaster position="top-right" offset="84px" visibleToasts={2} closeButton duration={4500} />
          </BrowserRouter>
        </NotificationProvider>
      </AuthProvider>
    </QueryProvider>
  );
};

export default App;
