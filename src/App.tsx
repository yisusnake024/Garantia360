import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.tsx';
import { LandingPage } from './features/landing/LandingPage.tsx';
import { LoginPage } from './features/auth/LoginPage.tsx';
import { RegisterPage } from './features/auth/RegisterPage.tsx';
import { OnboardingPage } from './features/auth/OnboardingPage.tsx';
import { ProfilePage } from './features/auth/ProfilePage.tsx';
import { OnboardingGuard, ProtectedRoute } from './features/auth/RouteGuards.tsx';
import { DashboardPage } from './features/dashboard/DashboardPage.tsx';
import { AdminPage } from './features/admin/AdminPage.tsx';
import { ProductsPage } from './features/products/ProductsPage.tsx';
import { ProductDetailPage } from './features/products/ProductDetailPage.tsx';
import { StoresAndAuthorizationsPage } from './features/companies/StoresAndAuthorizationsPage.tsx';
import { DocumentsPage } from './features/documents/DocumentsPage.tsx';
import { WarrantiesPage } from './features/warranties/WarrantiesPage.tsx';
import { MaintenancesPage } from './features/maintenances/MaintenancesPage.tsx';
import { ServiceRequestsPage } from './features/service-requests/ServiceRequestsPage.tsx';
import { ServiceRequestDetailPage } from './features/service-requests/ServiceRequestDetailPage.tsx';
import { NotificationsPage } from './features/notifications/NotificationsPage.tsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/registro" element={<RegisterPage />} />
            <Route
              path="/completar-perfil"
              element={
                <OnboardingGuard>
                  <OnboardingPage />
                </OnboardingGuard>
              }
            />
            <Route
              path="/app"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/productos"
              element={
                <ProtectedRoute>
                  <ProductsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/productos/:id"
              element={
                <ProtectedRoute>
                  <ProductDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/garantias"
              element={
                <ProtectedRoute>
                  <WarrantiesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/mantenimientos"
              element={
                <ProtectedRoute>
                  <MaintenancesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/documentos"
              element={
                <ProtectedRoute>
                  <DocumentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/solicitudes"
              element={
                <ProtectedRoute>
                  <ServiceRequestsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/solicitudes/:id"
              element={
                <ProtectedRoute>
                  <ServiceRequestDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/notificaciones"
              element={
                <ProtectedRoute>
                  <NotificationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/autorizaciones"
              element={
                <ProtectedRoute>
                  <StoresAndAuthorizationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/perfil"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/admin"
              element={
                <ProtectedRoute>
                  <AdminPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/*"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
