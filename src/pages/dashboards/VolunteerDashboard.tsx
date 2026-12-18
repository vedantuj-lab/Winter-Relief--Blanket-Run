import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  History,
  KeyRound,
  Truck,
} from 'lucide-react';
import DashboardLayout from '../../layouts/DashboardLayout';
import {
  EmptyState,
  Modal,
  ROLE_ACCENTS,
  SkeletonRows,
  StatusTag,
  ToastBanner,
} from '../../components/ui/BrandVisuals';
import { apiRequest } from '../../services/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type { VolunteerTask } from '../../types/domain';

export default function VolunteerDashboard() {
  const { user, refreshSession } = useAuth();
  const theme = ROLE_ACCENTS.VOLUNTEER;

  const [section, setSection] = useState('available');
  const [tasks, setTasks] = useState<VolunteerTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [declineTask, setDeclineTask] = useState<VolunteerTask | null>(null);
  const [declineReason, setDeclineReason] = useState('');

  const [handoverTask, setHandoverTask] = useState<VolunteerTask | null>(null);
  const [handoverCode, setHandoverCode] = useState('');
  const [actualQty, setActualQty] = useState(0);
  const [deliveryNotes, setDeliveryNotes] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ tasks: VolunteerTask[] }>('/volunteer/tasks');
      setTasks(res.tasks);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load volunteer tasks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleToggleAvailability = async () => {
    if (!user) return;
    setErrorMsg(null);
    try {
      await apiRequest('/users/me', {
        method: 'PATCH',
        body: { volunteerAvailable: !user.volunteerAvailable },
      });
      await refreshSession();
      setSuccessMsg(
        !user.volunteerAvailable
          ? 'Availability enabled. You may now accept matched delivery runs.'
          : 'Availability turned OFF. New tasks will not be assigned to you.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update availability.');
    }
  };

  const handleAccept = async (taskId: string) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/volunteer/tasks/${taskId}/accept`, { method: 'POST' });
      setSuccessMsg(`Accepted delivery task ${taskId}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to accept task.');
    }
  };

  const handleDeclineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!declineTask) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/volunteer/tasks/${declineTask.taskId}/decline`, {
        method: 'POST',
        body: { reason: declineReason },
      });
      setDeclineTask(null);
      setDeclineReason('');
      setSuccessMsg('Task declined and reopened to available volunteers. Assignment history preserved.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to decline task.');
    }
  };

  const handleStage = async (taskId: string, stage: 'pickup' | 'transit') => {
    setErrorMsg(null);
    try {
      await apiRequest(`/volunteer/tasks/${taskId}/${stage}`, { method: 'POST' });
      setSuccessMsg(
        stage === 'pickup' ? 'Pickup confirmed at collection centre.' : 'Delivery marked IN TRANSIT.'
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to advance task.');
    }
  };

  const handleCompleteHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverTask) return;
    setErrorMsg(null);
    try {
      await apiRequest('/handovers/verify', {
        method: 'POST',
        body: {
          taskId: handoverTask.taskId,
          oneTimeCode: handoverCode,
          actualQuantity: Number(actualQty),
          deliveryNotes: deliveryNotes || undefined,
        },
      });
      setHandoverTask(null);
      setHandoverCode('');
      setDeliveryNotes('');
      setSuccessMsg('Handover verified and delivery completed.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Handover verification failed.');
    }
  };

  const availableTasks = tasks.filter((t) => t.status === 'AVAILABLE');
  const acceptedTasks = tasks.filter(
    (t) => t.assignedVolunteerId === user?.userId && t.status === 'ACCEPTED'
  );
  const activeDeliveries = tasks.filter(
    (t) =>
      t.assignedVolunteerId === user?.userId &&
      ['PICKUP_CONFIRMED', 'IN_TRANSIT'].includes(t.status)
  );
  const activeTasks = [...acceptedTasks, ...activeDeliveries];
  const completedTasks = tasks.filter(
    (t) => t.assignedVolunteerId === user?.userId && t.status === 'DELIVERED'
  );
  const declinedByMe = tasks.filter((t) =>
    t.assignmentHistory.some(
      (h) => h.volunteerUserId === user?.userId && h.action === 'DECLINED'
    )
  );

  return (
    <DashboardLayout
      title="Volunteer Dashboard"
      subtitle="Manage availability, accept pickup and delivery tasks, and complete shelter handovers."
      navItems={[
        { id: 'available', label: 'Available Tasks', icon: ClipboardList },
        { id: 'active', label: 'Active Deliveries', icon: Truck },
        { id: 'history', label: 'Completed Tasks', icon: History },
      ]}
      activeSection={section}
      onSelectSection={setSection}
      primaryAction={
        <button
          type="button"
          onClick={handleToggleAvailability}
          className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shadow-sm ${
            user?.volunteerAvailable
              ? 'bg-[#7856A6] text-[#F1E9DA] hover:bg-[#654A61]'
              : 'bg-[#E9DFF1] text-[#54283B] border border-[#7856A6]/35'
          }`}
        >
          {user?.volunteerAvailable ? 'Availability: ON' : 'Availability: OFF'}
        </button>
      }
    >
      <ToastBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      <ToastBanner tone="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-[#F5F1FA] border-[1.5px] border-[#7856A6]/40 border-t-2 border-t-[#7856A6] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#654A61] mb-1">Availability</p>
          <p className="text-base font-bold text-[#54283B]">
            {user?.volunteerAvailable ? 'Available' : 'Paused'}
          </p>
          <p className="text-[11px] text-[#654A61] mt-0.5 truncate">{user?.serviceArea || 'Regional'}</p>
        </div>
        <div className="bg-[#F9EBEB] border-[1.5px] border-[#DE786A]/50 border-t-2 border-t-[#B95F35] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#54283B] mb-1">Available Tasks</p>
          <p className="font-mono-data text-2xl font-bold text-[#722F45]">{availableTasks.length}</p>
        </div>
        <div className={`${theme.cardSurface} border-[1.5px] ${theme.cardBorder} border-t-2 border-t-[#654A61] rounded-xl p-4 shadow-sm`}>
          <p className="text-[11px] font-semibold text-[#654A61] mb-1">Assigned Tasks</p>
          <p className="font-mono-data text-2xl font-bold text-[#7856A6]">{acceptedTasks.length}</p>
        </div>
        <div className="bg-[#F4F7FA] border-[1.5px] border-[#536D91]/40 border-t-2 border-t-[#263A59] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#263A59] mb-1">Active Deliveries</p>
          <p className="font-mono-data text-2xl font-bold text-[#263A59]">{activeDeliveries.length}</p>
        </div>
        <div className="bg-[#EBF4ED] border-[1.5px] border-[#187B62]/40 border-t-2 border-t-[#187B62] rounded-xl p-4 shadow-sm col-span-2 lg:col-span-1">
          <p className="text-[11px] font-semibold text-[#173D32] mb-1">Completed Tasks</p>
          <p className="font-mono-data text-2xl font-bold text-[#173D32]">{completedTasks.length}</p>
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : section === 'available' ? (
        <div className="space-y-3">
          {availableTasks.length === 0 ? (
            <EmptyState
              title="No open delivery tasks right now"
              description="Available tasks appear here when allocations are approved and scheduled for pickup."
            />
          ) : (
            availableTasks.map((t) => (
              <div
                key={t.taskId}
                className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm`}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono-data font-bold text-[#7856A6]">{t.taskId}</span>
                    <StatusTag status={t.status} />
                    <span className="text-[#654A61]">Due {t.scheduledDate}</span>
                  </div>
                  <p className="text-base font-bold text-[#28312F]">
                    {t.expectedQuantity} × {t.itemName} (Size {t.size})
                  </p>
                  <p className="text-xs text-[#3E4544]">
                    Route: <strong>{t.sourceLocationLabel}</strong> →{' '}
                    <strong>{t.destinationLocationLabel}</strong> · Vehicle: {t.requiredCapability}
                  </p>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAccept(t.taskId)}
                    className="px-4 py-2 text-xs font-bold rounded-lg bg-[#654A61] text-[#F1E9DA] hover:bg-[#7856A6] transition-colors"
                  >
                    Accept Assignment
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeclineTask(t)}
                    className="px-3.5 py-2 text-xs font-bold rounded-lg border border-[#722F45]/35 text-[#722F45] hover:bg-[#F0D8D9]/50"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : section === 'active' ? (
        <div className="space-y-3">
          {activeTasks.length === 0 ? (
            <EmptyState
              title="No active deliveries assigned"
              description="Accept an available delivery run from the Available Tasks queue."
              actionLabel="Browse Available Tasks"
              onAction={() => setSection('available')}
            />
          ) : (
            activeTasks.map((t) => (
              <div
                key={t.taskId}
                className={`${theme.cardSurface} border border-[#7856A6]/40 rounded-xl p-5 space-y-3 shadow-sm`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="font-mono-data text-xs font-bold text-[#7856A6]">
                      {t.taskId}
                    </span>
                    <h3 className="text-base font-bold text-[#28312F]">
                      {t.expectedQuantity} × {t.itemName}
                    </h3>
                    <p className="text-xs text-[#3E4544]">
                      {t.sourceLocationLabel} → {t.destinationLocationLabel}
                    </p>
                  </div>
                  <StatusTag status={t.status} customLabel={t.status === 'ACCEPTED' ? 'Assigned' : undefined} />
                </div>
                {t.deliveryInstructions && (
                  <p className="text-xs bg-[#E9DFF1]/65 p-3 rounded-lg text-[#54283B]">
                    {t.deliveryInstructions}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2.5">
                  {t.status === 'ACCEPTED' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleStage(t.taskId, 'pickup')}
                        className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#187B62] text-[#F1E9DA] hover:bg-[#173D32]"
                      >
                        Confirm Pickup at Centre
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeclineTask(t)}
                        className="px-3.5 py-2 text-xs font-bold rounded-lg border border-[#722F45]/45 text-[#722F45]"
                      >
                        Release / Decline Task
                      </button>
                    </>
                  )}
                  {t.status === 'PICKUP_CONFIRMED' && (
                    <button
                      type="button"
                      onClick={() => handleStage(t.taskId, 'transit')}
                      className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#263A59] text-[#F1E9DA] hover:bg-[#317C7B]"
                    >
                      Mark In Transit
                    </button>
                  )}
                  {(t.status === 'PICKUP_CONFIRMED' || t.status === 'IN_TRANSIT') && (
                    <button
                      type="button"
                      onClick={() => {
                        setHandoverTask(t);
                        setActualQty(t.expectedQuantity);
                      }}
                      className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#654A61] text-[#F1E9DA] hover:bg-[#7856A6] inline-flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Verify Handover Code</span>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-5 shadow-sm`}>
            <h2 className="text-sm font-bold text-[#173D32] mb-3 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#187B62]" />
              <span>Completed Deliveries ({completedTasks.length})</span>
            </h2>
            {completedTasks.length === 0 ? (
              <p className="text-xs text-[#654A61]">No completed deliveries recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#7856A6]/15 text-xs">
                {completedTasks.map((t) => (
                  <div key={t.taskId} className="py-3 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <span className="font-mono-data font-bold text-[#654A61]">{t.taskId}</span> ·{' '}
                      <span className="font-semibold text-[#28312F]">
                        {t.expectedQuantity} × {t.itemName}
                      </span>
                      <p className="text-[#3E4544] mt-0.5">
                        {t.sourceLocationLabel} → {t.destinationLocationLabel} ({t.scheduledDate})
                      </p>
                    </div>
                    <StatusTag status={t.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-5 shadow-sm`}>
            <h2 className="text-sm font-bold text-[#54283B] mb-3">
              Declined Assignment History ({declinedByMe.length})
            </h2>
            {declinedByMe.length === 0 ? (
              <p className="text-xs text-[#654A61]">No declined assignments.</p>
            ) : (
              <div className="divide-y divide-[#7856A6]/15 text-xs">
                {declinedByMe.map((t) => (
                  <div key={t.taskId} className="py-2.5 flex items-center justify-between">
                    <span>
                      <strong className="font-mono-data">{t.taskId}</strong> · {t.itemName} (Reopened:{' '}
                      {t.status})
                    </span>
                    <span className="text-[#654A61]">
                      {t.assignmentHistory.find((h) => h.action === 'DECLINED')?.reason}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <Modal
        open={Boolean(declineTask)}
        title={`Decline Task · ${declineTask?.taskId || ''}`}
        onClose={() => setDeclineTask(null)}
      >
        <form onSubmit={handleDeclineSubmit} className="space-y-4">
          <p className="text-xs text-[#3E4544]">
            Declining reopens the task cleanly to other available volunteers while preserving this
            assignment record.
          </p>
          <div>
            <label className="block text-xs font-bold mb-1.5">Reason for Declining</label>
            <input
              type="text"
              required
              minLength={3}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="Vehicle unavailable, outside service area, etc."
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-bold rounded-lg bg-[#722F45] text-[#F1E9DA]"
          >
            Confirm Decline &amp; Reopen Task
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(handoverTask)}
        title={`Handover Verification · ${handoverTask?.taskId || ''}`}
        onClose={() => setHandoverTask(null)}
      >
        <form onSubmit={handleCompleteHandover} className="space-y-4">
          <div>
            <label className="block text-xs font-bold mb-1.5">
              One-Time Handover Code (from Shelter Recipient)
            </label>
            <input
              type="text"
              required
              value={handoverCode}
              onChange={(e) => setHandoverCode(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-data uppercase rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5">
              Actual Delivered Quantity (Expected: {handoverTask?.expectedQuantity})
            </label>
            <input
              type="number"
              min={0}
              required
              value={actualQty}
              onChange={(e) => setActualQty(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5">Delivery Notes</label>
            <textarea
              rows={2}
              value={deliveryNotes}
              onChange={(e) => setDeliveryNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-bold rounded-lg bg-[#654A61] text-[#F1E9DA]"
          >
            Verify &amp; Complete Delivery
          </button>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
