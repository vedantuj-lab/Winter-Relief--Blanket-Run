import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Bell,
  Building2,
  CheckCheck,
  CloudOff,
  LogOut,
  MapPin,
  Menu,
  RefreshCw,
  ShieldCheck,
  Wifi,
  X,
} from 'lucide-react';
import { ROLE_ACCENTS, StatusTag, WinterReliefLogo } from '../components/ui/BrandVisuals';
import { PWAInstallButton } from '../components/ui/PWAInstallButton';
import { getDashboardPathForRole, useAuth } from '../contexts/AuthContext';
import { useOffline } from '../contexts/OfflineContext';
import { apiRequest } from '../services/apiClient';
import type { NotificationItem } from '../types/domain';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export default function DashboardLayout({
  title,
  subtitle,
  navItems,
  activeSection,
  onSelectSection,
  primaryAction,
  children,
}: {
  title: string;
  subtitle: string;
  navItems: NavItem[];
  activeSection: string;
  onSelectSection: (id: string) => void;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, organisation, logout } = useAuth();
  const { isOnline, lastSyncedAt, drafts, syncAllDrafts } = useOffline();
  const navigate = useNavigate();
  const location = useLocation();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);

  const loadNotifications = () => {
    apiRequest<{ notifications: NotificationItem[] }>('/notifications')
      .then((res) => setNotifications(res.notifications))
      .catch(() => undefined);
  };

  useEffect(() => {
    if (user) loadNotifications();
  }, [user, location.pathname]);

  useEffect(() => {
    apiRequest<{ demoMode?: boolean }>('/system/aws-status')
      .then((res) => setDemoMode(Boolean(res.demoMode)))
      .catch(() => setDemoMode(false));
  }, []);

  if (!user) return null;

  const roleTheme = ROLE_ACCENTS[user.role];
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkRead = async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.notificationId === id ? { ...n, isRead: true } : n))
    );
  };

  const handleSyncDrafts = async () => {
    const res = await syncAllDrafts();
    setSyncMessage(`Synced ${res.synced} draft(s)${res.failed ? `, ${res.failed} failed` : ''}.`);
    setTimeout(() => setSyncMessage(null), 4000);
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className={`min-h-screen ${roleTheme.pageBg} text-[#28312F] flex`}>
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#28312F]/60 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Role-Themed Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-68 shrink-0 bg-gradient-to-b ${roleTheme.headerGrad} text-[#F1E9DA] flex flex-col justify-between transition-transform duration-200 shadow-lg lg:shadow-none ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="px-5 py-5 border-b border-[#F1E9DA]/15 flex items-center justify-between gap-2">
            <Link to="/" className="min-w-0">
              <WinterReliefLogo tone="dark" size="compact" showSubtitle={true} primary="#187B62" />
            </Link>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1 rounded hover:bg-[#F1E9DA]/15"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-5 py-4 border-b border-[#F1E9DA]/12 bg-black/10">
            <p className="text-[11px] font-semibold tracking-wide text-[#E9D8AF]">
              {roleTheme.label}
            </p>
            <p className="text-sm font-bold text-[#F1E9DA] truncate mt-0.5">{user.fullName}</p>
            {organisation && (
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#F1E9DA]/90">
                <span className="truncate">{organisation.name}</span>
                <span className="font-mono-data text-[10px] px-1.5 py-0.5 rounded bg-[#F1E9DA]/15 border border-[#F1E9DA]/20 shrink-0">
                  {organisation.verificationStatus}
                </span>
              </div>
            )}
          </div>

          <nav className="p-3 space-y-1" aria-label="Workspace navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectSection(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    active
                      ? 'bg-[#F1E9DA] text-[#28312F] shadow-sm'
                      : 'text-[#F1E9DA]/85 hover:bg-[#F1E9DA]/12'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}

            <div className="pt-3 mt-3 border-t border-[#F1E9DA]/15 space-y-1">
              <Link
                to="/map"
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  location.pathname === '/map'
                    ? 'bg-[#F1E9DA] text-[#28312F]'
                    : 'text-[#F1E9DA]/85 hover:bg-[#F1E9DA]/12'
                }`}
              >
                <MapPin className="w-4 h-4 shrink-0" />
                <span>Operations Map</span>
              </Link>
              {user.role !== 'DONOR' && (
                <Link
                  to="/analytics"
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    location.pathname === '/analytics'
                      ? 'bg-[#F1E9DA] text-[#28312F]'
                      : 'text-[#F1E9DA]/85 hover:bg-[#F1E9DA]/12'
                  }`}
                >
                  <BarChart3 className="w-4 h-4 shrink-0" />
                  <span>Analytics &amp; Reports</span>
                </Link>
              )}
              {(user.role === 'ORGANISATION_ADMIN' ||
                user.role === 'NGO_ADMIN' ||
                user.role === 'PLATFORM_ADMIN' ||
                user.role === 'SHELTER' ||
                user.role === 'COLLECTION_MANAGER') && (
                <Link
                  to="/network"
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    location.pathname === '/network'
                      ? 'bg-[#F1E9DA] text-[#28312F]'
                      : 'text-[#F1E9DA]/85 hover:bg-[#F1E9DA]/12'
                  }`}
                >
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>Partner Network</span>
                </Link>
              )}
            </div>
          </nav>
        </div>

        <div className="p-4 border-t border-[#F1E9DA]/15 space-y-3 bg-black/10">
          <div className="text-[11px] text-[#F1E9DA]/85 space-y-1">
            <div className="flex items-center gap-1.5">
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-[#E9D8AF]" />
              ) : (
                <CloudOff className="w-3.5 h-3.5 text-[#DE786A]" />
              )}
              <span>{isOnline ? 'Connected' : 'Offline Mode · Drafts Saved Locally'}</span>
            </div>
            {lastSyncedAt && (
              <p className="font-mono-data text-[10px] text-[#F1E9DA]/65">
                Last sync: {new Date(lastSyncedAt).toLocaleTimeString()}
              </p>
            )}
            {drafts.length > 0 && isOnline && (
              <button
                type="button"
                onClick={handleSyncDrafts}
                className="inline-flex items-center gap-1 text-[#E9D8AF] hover:underline font-medium"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Sync {drafts.length} saved draft(s)</span>
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <PWAInstallButton tone="dark" />
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#F1E9DA]/12 hover:bg-[#F1E9DA]/20 border border-[#F1E9DA]/15 text-xs font-semibold transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header
          className={`sticky top-0 z-20 ${roleTheme.topBarBg} backdrop-blur-md border-b border-[#28312F]/12 px-5 sm:px-6 py-3.5 flex items-center justify-between gap-4`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-md border border-[#28312F]/15 bg-white text-[#28312F]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-[#3E4544]/75 flex items-center gap-1.5">
                <Link
                  to={getDashboardPathForRole(user.role)}
                  className={`font-medium hover:underline ${roleTheme.accentText}`}
                >
                  {roleTheme.label}
                </Link>
                <span aria-hidden="true">/</span>
                <span className="truncate">{title}</span>
              </div>
              <h1 className="text-lg sm:text-xl font-bold text-[#28312F] truncate">{title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {demoMode && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#C49A38]/60 bg-[#E9D8AF]/75 text-[#60483A] text-[11px] font-semibold whitespace-nowrap">
                Demo Environment
              </span>
            )}
            {organisation && organisation.verificationStatus !== 'VERIFIED' && (
              <StatusTag status={organisation.verificationStatus} customLabel="Pending Verification" />
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  loadNotifications();
                }}
                aria-label="Notifications inbox"
                className="relative p-2 rounded-lg border border-[#28312F]/15 bg-white hover:border-[#28312F]/40 transition-colors"
              >
                <Bell className="w-4 h-4 text-[#28312F]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B95F35] text-white text-[10px] font-mono-data font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    className="absolute right-0 mt-2 w-80 sm:w-96 bg-[#FAF7F2] border border-[#28312F]/15 rounded-xl shadow-xl z-40 max-h-[70vh] overflow-y-auto"
                  >
                    <div className="px-4 py-3 border-b border-[#28312F]/10 flex items-center justify-between bg-[#E9ECE5]/40">
                      <span className="text-xs font-bold text-[#173D32]">Notifications Inbox</span>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-[#3E4544] hover:text-[#28312F]"
                      >
                        Close
                      </button>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-[#3E4544]">No notifications recorded yet.</p>
                    ) : (
                      <div className="divide-y divide-[#28312F]/10">
                        {notifications.slice(0, 12).map((n) => (
                          <div
                            key={n.notificationId}
                            className={`p-3.5 text-xs ${n.isRead ? 'bg-transparent' : 'bg-[#D6E9DA]/35'}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold text-[#28312F]">{n.title}</p>
                              {!n.isRead && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkRead(n.notificationId)}
                                  className="text-[11px] text-[#187B62] hover:underline inline-flex items-center gap-1 shrink-0 font-semibold"
                                >
                                  <CheckCheck className="w-3 h-3" />
                                  <span>Mark read</span>
                                </button>
                              )}
                            </div>
                            <p className="text-[#3E4544] mt-1">{n.message}</p>
                            <p className="font-mono-data text-[10px] text-[#3E4544]/70 mt-1.5">
                              {new Date(n.createdAt).toLocaleString()}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {primaryAction}
          </div>
        </header>

        {!isOnline && (
          <div className="bg-[#E9D8AF] border-b border-[#C49A38]/60 px-6 py-2 text-xs text-[#60483A] flex items-center justify-between gap-3">
            <span className="font-medium">
              Offline mode active: read-only cached records and draft creation are available. Stock reservations, approvals, dispatches, and handovers require a live connection.
            </span>
          </div>
        )}
        {syncMessage && (
          <div className="bg-[#D6E9DA] border-b border-[#187B62]/40 px-6 py-2 text-xs font-medium text-[#173D32]">
            {syncMessage}
          </div>
        )}

        <main className="flex-1 p-5 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-1 border-b border-[#28312F]/8">
            <p className="text-sm text-[#3E4544]">{subtitle}</p>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#187B62]">
              <ShieldCheck className="w-4 h-4" />
              <span>Verified Account</span>
            </div>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
