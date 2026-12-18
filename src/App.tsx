/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, getDashboardPathForRole, useAuth } from './contexts/AuthContext';
import { OfflineProvider } from './contexts/OfflineContext';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import VerifyEmailPage from './pages/VerifyEmailPage';
import MapPage from './pages/MapPage';
import NetworkPage from './pages/NetworkPage';
import AnalyticsPage from './pages/AnalyticsPage';
import DonorDashboard from './pages/dashboards/DonorDashboard';
import ShelterDashboard from './pages/dashboards/ShelterDashboard';
import CollectionCentreDashboard from './pages/dashboards/CollectionCentreDashboard';
import VolunteerDashboard from './pages/dashboards/VolunteerDashboard';
import OrganisationAdminDashboard from './pages/dashboards/OrganisationAdminDashboard';
import PlatformAdminDashboard from './pages/dashboards/PlatformAdminDashboard';
import { FullScreenBrandLoader } from './components/ui/BrandVisuals';
import type { UserRole } from './types/domain';

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return <FullScreenBrandLoader message="Verifying your workspace session..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getDashboardPathForRole(user.role)} replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <OfflineProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/map" element={<MapPage />} />

            <Route
              path="/network"
              element={
                <ProtectedRoute
                  allowedRoles={[
                    'SHELTER',
                    'COLLECTION_MANAGER',
                    'ORGANISATION_ADMIN',
                    'NGO_ADMIN',
                    'PLATFORM_ADMIN',
                  ]}
                >
                  <NetworkPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/analytics"
              element={
                <ProtectedRoute
                  allowedRoles={[
                    'SHELTER',
                    'COLLECTION_MANAGER',
                    'VOLUNTEER',
                    'ORGANISATION_ADMIN',
                    'NGO_ADMIN',
                    'PLATFORM_ADMIN',
                  ]}
                >
                  <AnalyticsPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/dashboard/donor"
              element={
                <ProtectedRoute allowedRoles={['DONOR']}>
                  <DonorDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/shelter"
              element={
                <ProtectedRoute allowedRoles={['SHELTER']}>
                  <ShelterDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/collection-centre"
              element={
                <ProtectedRoute allowedRoles={['COLLECTION_MANAGER']}>
                  <CollectionCentreDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/volunteer"
              element={
                <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                  <VolunteerDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/organisation"
              element={
                <ProtectedRoute allowedRoles={['ORGANISATION_ADMIN', 'NGO_ADMIN']}>
                  <OrganisationAdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/admin"
              element={
                <ProtectedRoute allowedRoles={['PLATFORM_ADMIN']}>
                  <PlatformAdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </OfflineProvider>
    </AuthProvider>
  );
}
