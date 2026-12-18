import React, { useEffect, useState } from 'react';
import {
  ClipboardList,
  KeyRound,
  PackageCheck,
  Plus,
  RefreshCw,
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
import { useOffline } from '../../contexts/OfflineContext';
import type {
  Allocation,
  ItemCategory,
  RequestUrgency,
  ShelterRequest,
  SizeCategory,
  VolunteerTask,
} from '../../types/domain';

export default function ShelterDashboard() {
  const { organisation } = useAuth();
  const { isOnline, saveDraft, markSynced } = useOffline();
  const theme = ROLE_ACCENTS.SHELTER;

  const [section, setSection] = useState('needs');
  const [requests, setRequests] = useState<ShelterRequest[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [tasks, setTasks] = useState<VolunteerTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Create Request State
  const [itemName, setItemName] = useState('Heavy Wool Blankets');
  const [itemCategory, setItemCategory] = useState<ItemCategory>('BLANKETS');
  const [size, setSize] = useState<SizeCategory>('UNIVERSAL');
  const [requiredQuantity, setRequiredQuantity] = useState(30);
  const [urgency, setUrgency] = useState<RequestUrgency>('URGENT');
  const [requiredByDate, setRequiredByDate] = useState(
    new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
  );
  const [notes, setNotes] = useState('');

  // Edit Request Modal
  const [editingReq, setEditingReq] = useState<ShelterRequest | null>(null);
  const [editQty, setEditQty] = useState(0);
  const [editUrgency, setEditUrgency] = useState<RequestUrgency>('URGENT');

  // Issued One-Time Handover Code Modal
  const [issuedCodeInfo, setIssuedCodeInfo] = useState<{
    taskId: string;
    oneTimeCode: string;
    expiresAt: string;
  } | null>(null);

  // Confirm Handover Form Modal
  const [handoverTask, setHandoverTask] = useState<VolunteerTask | null>(null);
  const [handoverCode, setHandoverCode] = useState('');
  const [actualQty, setActualQty] = useState(0);
  const [deliveryNotes, setDeliveryNotes] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [reqRes, allocRes, taskRes] = await Promise.all([
        apiRequest<{ requests: ShelterRequest[] }>('/shelter-requests'),
        apiRequest<{ allocations: Allocation[] }>('/allocations'),
        apiRequest<{ tasks: VolunteerTask[] }>('/volunteer/tasks'),
      ]);
      setRequests(reqRes.requests);
      setAllocations(allocRes.allocations);
      setTasks(taskRes.tasks);
      markSynced();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load shelter data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const payload = {
      itemName,
      itemCategory,
      size,
      requiredQuantity: Number(requiredQuantity),
      urgency,
      requiredByDate,
      notes: notes || undefined,
    };

    if (!isOnline) {
      saveDraft('SHELTER_REQUEST_DRAFT', `${requiredQuantity}x ${itemName}`, payload);
      setSuccessMsg('Offline mode: shelter requirement saved as draft.');
      setSection('needs');
      return;
    }

    try {
      await apiRequest('/shelter-requests', { method: 'POST', body: payload });
      setSuccessMsg('Requirement submitted to the shelter allocation queue.');
      setNotes('');
      setSection('needs');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit shelter requirement.');
    }
  };

  const handleUpdateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReq) return;
    setErrorMsg(null);
    try {
      const res = await apiRequest<{
        request: ShelterRequest;
        redistributionRecommendations: Array<{ recommendationId: string }>;
      }>(`/shelter-requests/${editingReq.requestId}`, {
        method: 'PATCH',
        body: { requiredQuantity: Number(editQty), urgency: editUrgency },
      });
      setEditingReq(null);
      const redCount = res.redistributionRecommendations?.length || 0;
      setSuccessMsg(
        redCount > 0
          ? `Requirement updated. ${redCount} redistribution recommendation(s) created for unused reserved stock.`
          : 'Requirement updated and remaining quantities recalculated.'
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update requirement.');
    }
  };

  const handleCancelRequest = async (requestId: string) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/shelter-requests/${requestId}`, {
        method: 'PATCH',
        body: { status: 'CANCELLED' },
      });
      setSuccessMsg('Request updated / cancelled.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cannot cancel request.');
    }
  };

  const handleIssueHandoverCode = async (taskId: string) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ taskId: string; oneTimeCode: string; expiresAt: string }>(
        `/handovers/issue-code/${taskId}`,
        { method: 'POST' }
      );
      setIssuedCodeInfo(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to issue handover code.');
    }
  };

  const handleVerifyHandover = async (e: React.FormEvent) => {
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
      setSuccessMsg('Delivery handover verified and inventory/request totals reconciled.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Handover verification failed.');
    }
  };

  const activeRequestsCount = requests.filter(
    (r) => r.status !== 'CANCELLED' && r.status !== 'FULFILLED' && r.remainingQuantity > 0
  ).length;
  const allocatedUnits = allocations.reduce((s, a) => s + a.quantity, 0);
  const totalRemaining = requests
    .filter((r) => r.status !== 'CANCELLED')
    .reduce((s, r) => s + r.remainingQuantity, 0);
  const criticalCount = requests.filter(
    (r) =>
      (r.urgency === 'CRITICAL' || r.urgency === 'URGENT') &&
      r.remainingQuantity > 0 &&
      r.status !== 'CANCELLED'
  ).length;
  const incomingDeliveriesCount = tasks.filter((t) =>
    ['AVAILABLE', 'ACCEPTED', 'PICKUP_CONFIRMED', 'IN_TRANSIT'].includes(t.status)
  ).length;
  const completedDeliveriesCount = tasks.filter((t) => t.status === 'DELIVERED').length;

  return (
    <DashboardLayout
      title="Shelter Operations"
      subtitle="Submit winter requirements, track allocated supplies, and confirm delivery handovers."
      navItems={[
        { id: 'needs', label: 'Active Requirements', icon: ClipboardList },
        { id: 'new-request', label: 'Submit Requirement', icon: Plus },
        { id: 'deliveries', label: 'Delivery History & Handovers', icon: Truck },
      ]}
      activeSection={section}
      onSelectSection={setSection}
      primaryAction={
        <button
          type="button"
          onClick={() => setSection('new-request')}
          disabled={organisation?.verificationStatus !== 'VERIFIED'}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-[#173D32] text-[#F1E9DA] hover:bg-[#187B62] disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>New Requirement</span>
        </button>
      }
    >
      {organisation && organisation.verificationStatus !== 'VERIFIED' && (
        <div className="p-4 rounded-xl border border-[#C49A38] bg-[#E9D8AF]/75 text-xs text-[#60483A]">
          <strong>Pending Verification:</strong> Your shelter is marked{' '}
          <span className="font-mono-data font-bold">{organisation.verificationStatus}</span>. Only
          verified shelters receive stock allocations. A Platform Administrator will review your
          profile shortly.
        </div>
      )}

      <ToastBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      <ToastBanner tone="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className="bg-[#F4F7FA] border-[1.5px] border-[#536D91]/40 border-t-2 border-t-[#263A59] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#263A59] mb-1">Active Requirements</p>
          <p className="font-mono-data text-2xl font-bold text-[#263A59]">{activeRequestsCount}</p>
        </div>
        <div className="bg-[#FBF0F0] border-[1.5px] border-[#722F45]/45 border-t-2 border-t-[#722F45] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#54283B] mb-1">Critical Requests</p>
          <p className="font-mono-data text-2xl font-bold text-[#722F45]">{criticalCount}</p>
        </div>
        <div className="bg-[#FBF3DE] border-[1.5px] border-[#C49A38]/55 border-t-2 border-t-[#B95F35] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#60483A] mb-1">Remaining Unmet</p>
          <p className="font-mono-data text-2xl font-bold text-[#B95F35]">{totalRemaining}</p>
        </div>
        <div className="bg-[#EBF4ED] border-[1.5px] border-[#187B62]/40 border-t-2 border-t-[#187B62] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#173D32] mb-1">Approved Allocations</p>
          <p className="font-mono-data text-2xl font-bold text-[#173D32]">{allocatedUnits}</p>
        </div>
        <div className="bg-[#F5F1FA] border-[1.5px] border-[#7856A6]/40 border-t-2 border-t-[#7856A6] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#654A61] mb-1">Incoming Deliveries</p>
          <p className="font-mono-data text-2xl font-bold text-[#654A61]">{incomingDeliveriesCount}</p>
        </div>
        <div className={`${theme.cardSurface} border-[1.5px] ${theme.cardBorder} border-t-2 border-t-[#173D32] rounded-xl p-4 shadow-sm`}>
          <p className="text-[11px] font-semibold text-[#173D32] mb-1">Completed Deliveries</p>
          <p className="font-mono-data text-2xl font-bold text-[#173D32]">{completedDeliveriesCount}</p>
        </div>
      </div>

      {section === 'new-request' ? (
        <form
          onSubmit={handleCreateRequest}
          className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-6 space-y-4 max-w-2xl shadow-sm`}
        >
          <h2 className="text-base font-bold text-[#173D32]">Submit Shelter Requirement</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#173D32]">Item Category</label>
              <select
                value={itemCategory}
                onChange={(e) => setItemCategory(e.target.value as ItemCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#187B62]/25 bg-white"
              >
                <option value="BLANKETS">Blankets</option>
                <option value="JACKETS">Jackets</option>
                <option value="SWEATERS">Sweaters</option>
                <option value="WINTER_CLOTHING">Winter Clothing</option>
                <option value="WINTER_ESSENTIALS">Other Winter Essentials</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#173D32]">Item Description</label>
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#187B62]/25 bg-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#173D32]">Size</label>
              <select
                value={size}
                onChange={(e) => setSize(e.target.value as SizeCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#187B62]/25 bg-white"
              >
                <option value="UNIVERSAL">Universal</option>
                <option value="XS">XS</option>
                <option value="S">S</option>
                <option value="M">M</option>
                <option value="L">L</option>
                <option value="XL">XL</option>
                <option value="KIDS">Kids</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#173D32]">Quantity</label>
              <input
                type="number"
                min={1}
                required
                value={requiredQuantity}
                onChange={(e) => setRequiredQuantity(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-data rounded-lg border border-[#187B62]/25 bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#173D32]">Urgency</label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as RequestUrgency)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#187B62]/25 bg-white"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="URGENT">URGENT</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="NORMAL">NORMAL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#173D32]">Required By</label>
              <input
                type="date"
                required
                value={requiredByDate}
                onChange={(e) => setRequiredByDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#187B62]/25 bg-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5 text-[#173D32]">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#187B62]/25 bg-white"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-bold rounded-lg bg-[#173D32] text-[#F1E9DA] hover:bg-[#187B62] transition-colors"
          >
            {isOnline ? 'Submit Shelter Request' : 'Save Offline Draft'}
          </button>
        </form>
      ) : section === 'deliveries' ? (
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#187B62]/15 bg-[#D6E9DA]/45 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#173D32]">
              Incoming Deliveries &amp; Handover Verification
            </h2>
            <button
              type="button"
              onClick={() => loadData()}
              className="text-xs font-bold text-[#173D32] inline-flex items-center gap-1 hover:underline"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>
          {tasks.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No deliveries scheduled yet"
                description="Once allocations are approved for your shelter requests, volunteer delivery tasks will appear here."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#D6E9DA]/55 text-[#173D32] border-b border-[#187B62]/15">
                  <tr>
                    <th className="py-3 px-4 font-bold">Task ID</th>
                    <th className="py-3 px-4 font-bold">Items</th>
                    <th className="py-3 px-4 font-bold text-right">Expected</th>
                    <th className="py-3 px-4 font-bold">Volunteer</th>
                    <th className="py-3 px-4 font-bold">Status</th>
                    <th className="py-3 px-4 font-bold">Handover Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#187B62]/15">
                  {tasks.map((t) => (
                    <tr key={t.taskId} className="hover:bg-[#D6E9DA]/25">
                      <td className="py-3 px-4 font-mono-data font-bold text-[#173D32]">{t.taskId}</td>
                      <td className="py-3 px-4">
                        <p className="font-bold">{t.itemName}</p>
                        <p className="text-[#526F58]">From {t.sourceLocationLabel}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-data font-bold">{t.expectedQuantity}</td>
                      <td className="py-3 px-4">{t.assignedVolunteerName || 'Awaiting volunteer'}</td>
                      <td className="py-3 px-4">
                        <StatusTag status={t.status} customLabel={t.status === 'ACCEPTED' ? 'Assigned' : undefined} />
                      </td>
                      <td className="py-3 px-4 space-x-2 whitespace-nowrap">
                        {t.status !== 'DELIVERED' && t.status !== 'CANCELLED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleIssueHandoverCode(t.taskId)}
                              className="px-2.5 py-1.5 rounded-lg border border-[#187B62]/40 bg-white text-[#173D32] font-bold hover:bg-[#D6E9DA] inline-flex items-center gap-1"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Issue One-Time Code</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setHandoverTask(t);
                                setActualQty(t.expectedQuantity);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#173D32] text-[#F1E9DA] font-bold inline-flex items-center gap-1 hover:bg-[#187B62]"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              <span>Confirm Receipt</span>
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#187B62]/15 bg-[#D6E9DA]/45 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#173D32]">Shelter Requirements Ledger</h2>
            <span className="font-mono-data text-xs text-[#526F58]">{requests.length} request(s)</span>
          </div>
          {loading ? (
            <div className="p-5">
              <SkeletonRows rows={4} />
            </div>
          ) : requests.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No shelter requirements submitted"
                description="Submit your winter item needs to receive verified stock allocations."
                actionLabel="Submit Requirement"
                onAction={() => setSection('new-request')}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#D6E9DA]/55 text-[#173D32] border-b border-[#187B62]/15">
                  <tr>
                    <th className="py-3 px-4 font-bold">Request ID</th>
                    <th className="py-3 px-4 font-bold">Item &amp; Size</th>
                    <th className="py-3 px-4 font-bold">Urgency</th>
                    <th className="py-3 px-4 font-bold text-right">Required</th>
                    <th className="py-3 px-4 font-bold text-right">Reserved</th>
                    <th className="py-3 px-4 font-bold text-right">Delivered</th>
                    <th className="py-3 px-4 font-bold text-right">Remaining</th>
                    <th className="py-3 px-4 font-bold">Status</th>
                    <th className="py-3 px-4 font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#187B62]/15">
                  {requests.map((r) => (
                    <tr key={r.requestId} className="hover:bg-[#D6E9DA]/25">
                      <td className="py-3 px-4 font-mono-data font-bold text-[#173D32]">{r.requestId}</td>
                      <td className="py-3 px-4">
                        <p className="font-bold">{r.itemName}</p>
                        <p className="text-[#526F58]">
                          {r.itemCategory} · Size {r.size}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag status={r.urgency} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono-data">{r.requiredQuantity}</td>
                      <td className="py-3 px-4 text-right font-mono-data">{r.reservedQuantity}</td>
                      <td className="py-3 px-4 text-right font-mono-data">{r.deliveredQuantity}</td>
                      <td className="py-3 px-4 text-right font-mono-data font-bold text-[#B95F35]">
                        {r.remainingQuantity}
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag status={r.status} />
                      </td>
                      <td className="py-3 px-4 space-x-2 whitespace-nowrap">
                        {r.status !== 'CANCELLED' && r.status !== 'FULFILLED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingReq(r);
                                setEditQty(r.requiredQuantity);
                                setEditUrgency(r.urgency);
                              }}
                              className="text-[#173D32] font-bold hover:underline"
                            >
                              Adjust Need
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCancelRequest(r.requestId)}
                              className="text-[#722F45] font-bold hover:underline"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Adjust Requirement Modal */}
      <Modal
        open={Boolean(editingReq)}
        title={`Adjust Requirement · ${editingReq?.requestId || ''}`}
        onClose={() => setEditingReq(null)}
      >
        <form onSubmit={handleUpdateRequest} className="space-y-4">
          <p className="text-xs text-[#3E4544]">
            Reducing required quantity below reserved stock frees un-dispatched surplus for other
            waiting shelters while protecting deliveries already in transit.
          </p>
          <div>
            <label className="block text-xs font-bold mb-1.5">Updated Required Quantity</label>
            <input
              type="number"
              min={editingReq?.deliveredQuantity || 0}
              required
              value={editQty}
              onChange={(e) => setEditQty(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5">Urgency Tier</label>
            <select
              value={editUrgency}
              onChange={(e) => setEditUrgency(e.target.value as RequestUrgency)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
            >
              <option value="CRITICAL">CRITICAL</option>
              <option value="URGENT">URGENT</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="NORMAL">NORMAL</option>
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-bold rounded-lg bg-[#173D32] text-[#F1E9DA]"
          >
            Save &amp; Evaluate Redistribution
          </button>
        </form>
      </Modal>

      {/* Issued Handover Code Modal */}
      <Modal
        open={Boolean(issuedCodeInfo)}
        title="One-Time Delivery Handover Code"
        onClose={() => setIssuedCodeInfo(null)}
      >
        {issuedCodeInfo && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-[#3E4544]">
              Share this single-use code with the arriving volunteer or enter it upon physical delivery
              to complete handover for task <span className="font-mono-data font-bold">{issuedCodeInfo.taskId}</span>.
            </p>
            <div className="p-5 rounded-xl bg-gradient-to-br from-[#173D32] to-[#187B62] text-[#F1E9DA] text-center shadow-inner">
              <p className="text-xs text-[#E9D8AF] font-bold mb-1">Single-Use Verification Code</p>
              <p className="font-mono-data text-3xl font-bold tracking-widest">
                {issuedCodeInfo.oneTimeCode}
              </p>
              <p className="text-[11px] text-[#D6E9DA] mt-2">
                Expires {new Date(issuedCodeInfo.expiresAt).toLocaleString()} · Invalidated immediately after use
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Handover Modal */}
      <Modal
        open={Boolean(handoverTask)}
        title={`Confirm Delivery Handover · ${handoverTask?.taskId || ''}`}
        onClose={() => setHandoverTask(null)}
      >
        <form onSubmit={handleVerifyHandover} className="space-y-4">
          <div>
            <label className="block text-xs font-bold mb-1.5">One-Time Handover Code</label>
            <input
              type="text"
              required
              value={handoverCode}
              onChange={(e) => setHandoverCode(e.target.value)}
              placeholder="Enter 8-character code"
              className="w-full px-3 py-2 text-sm font-mono-data uppercase rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5">
              Actual Physically Received Quantity (Expected: {handoverTask?.expectedQuantity})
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
            className="px-4 py-2 text-sm font-bold rounded-lg bg-[#173D32] text-[#F1E9DA]"
          >
            Complete Verified Handover
          </button>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
