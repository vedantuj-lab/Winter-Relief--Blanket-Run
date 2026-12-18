import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Database,
  FileSearch,
  RefreshCw,
  Scale,
  ShieldCheck,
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
import { apiRequest, createIdempotencyKey } from '../../services/apiClient';
import type {
  AllocationRecommendation,
  AuditEvent,
  AwsServiceStatus,
  InterOrganisationTransfer,
  Organisation,
  RedistributionRecommendation,
  ShelterRequest,
  TransferDiscrepancy,
} from '../../types/domain';

interface OverviewResponse {
  hasDemoData: boolean;
  totals: {
    registeredUsers: number;
    totalOrganisations?: number;
    verifiedOrganisations: number;
    pendingOrganisations: number;
    activeShelters?: number;
    collectionCentresCount?: number;
    pendingAllocationsCount?: number;
    pendingTransfersCount?: number;
    acceptedQuantity: number;
    availableInventory: number;
    reservedInventory: number;
    deliveredQuantity: number;
    outstandingShelterNeeds: number;
    openDiscrepancies: number;
    activeTasks: number;
    completedTasks: number;
  };
}

export default function PlatformAdminDashboard() {
  const theme = ROLE_ACCENTS.PLATFORM_ADMIN;
  const [section, setSection] = useState('governance');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [requests, setRequests] = useState<ShelterRequest[]>([]);
  const [recommendations, setRecommendations] = useState<AllocationRecommendation[]>([]);
  const [redistributions, setRedistributions] = useState<RedistributionRecommendation[]>([]);
  const [transfers, setTransfers] = useState<InterOrganisationTransfer[]>([]);
  const [discrepancies, setDiscrepancies] = useState<TransferDiscrepancy[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [awsStatus, setAwsStatus] = useState<AwsServiceStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [demoModeEnabled, setDemoModeEnabled] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');

  // Override modal
  const [overrideRec, setOverrideRec] = useState<AllocationRecommendation | null>(null);
  const [overrideQty, setOverrideQty] = useState(0);
  const [overrideReason, setOverrideReason] = useState('');

  // Reconcile discrepancy modal
  const [reconcileItem, setReconcileItem] = useState<TransferDiscrepancy | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [ovRes, orgRes, reqRes, recRes, redRes, trfRes, audRes, sysRes] = await Promise.all([
        apiRequest<OverviewResponse>('/analytics/overview'),
        apiRequest<{ organisations: Organisation[] }>('/organisations'),
        apiRequest<{ requests: ShelterRequest[] }>('/shelter-requests'),
        apiRequest<{ recommendations: AllocationRecommendation[] }>('/allocations/recommendations'),
        apiRequest<{ recommendations: RedistributionRecommendation[] }>('/redistributions/recommendations'),
        apiRequest<{ transfers: InterOrganisationTransfer[]; discrepancies: TransferDiscrepancy[] }>(
          '/organisation-transfers'
        ),
        apiRequest<{ events: AuditEvent[] }>('/audit-events'),
        apiRequest<{ integrations: AwsServiceStatus[]; demoMode?: boolean }>('/system/aws-status'),
      ]);
      setOverview(ovRes);
      setOrgs(orgRes.organisations);
      setRequests(reqRes.requests);
      setRecommendations(recRes.recommendations);
      setRedistributions(redRes.recommendations);
      setTransfers(trfRes.transfers);
      setDiscrepancies(trfRes.discrepancies);
      setAuditEvents(audRes.events);
      setAwsStatus(sysRes.integrations);
      setDemoModeEnabled(Boolean(sysRes.demoMode));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load platform administration.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleVerifyOrg = async (orgId: string, status: 'VERIFIED' | 'REJECTED') => {
    setErrorMsg(null);
    try {
      await apiRequest(`/organisations/${orgId}/verify`, {
        method: 'PATCH',
        body: { status, reason: `Platform Admin review: ${status}` },
      });
      setSuccessMsg(`Organisation ${orgId} marked ${status}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification update failed.');
    }
  };

  const handleApproveAllocation = async (rec: AllocationRecommendation) => {
    setErrorMsg(null);
    try {
      await apiRequest('/allocations', {
        method: 'POST',
        idempotencyKey: createIdempotencyKey('adm-alloc'),
        body: {
          requestId: rec.requestId,
          lotId: rec.lotId,
          quantity: rec.recommendedQuantity,
          wasOverride: false,
          createDeliveryTask: true,
        },
      });
      setSuccessMsg(`Reserved ${rec.recommendedQuantity} units for ${rec.shelterName}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Allocation reservation failed.');
    }
  };

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideRec) return;
    setErrorMsg(null);
    try {
      await apiRequest('/allocations', {
        method: 'POST',
        idempotencyKey: createIdempotencyKey('adm-ovr'),
        body: {
          requestId: overrideRec.requestId,
          lotId: overrideRec.lotId,
          quantity: Number(overrideQty),
          wasOverride: true,
          overrideReason,
          createDeliveryTask: true,
        },
      });
      setOverrideRec(null);
      setOverrideReason('');
      setSuccessMsg('Override allocation executed and mandatory reason logged to Audit Trail.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Override failed.');
    }
  };

  const handleRedistributionDecision = async (
    recId: string,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/redistributions/${recId}/approve`, {
        method: 'POST',
        body: {
          decision,
          reviewNote: `Platform Admin ${decision.toLowerCase()} change-aware redistribution.`,
        },
      });
      setSuccessMsg(`Redistribution ${recId} ${decision.toLowerCase()}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Redistribution decision failed.');
    }
  };

  const handleReconcileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileItem?.transferId) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/organisation-transfers/${reconcileItem.transferId}/reconcile`, {
        method: 'POST',
        body: { resolutionNotes },
      });
      setReconcileItem(null);
      setResolutionNotes('');
      setSuccessMsg('Discrepancy investigated and reconciled while preserving original records.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reconciliation failed.');
    }
  };

  const handleSeedDemo = async () => {
    setErrorMsg(null);
    try {
      await apiRequest('/admin/demo-seed', { method: 'POST' });
      setSuccessMsg('Sample relief dataset loaded.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load sample dataset.');
    }
  };

  const handleClearDemo = async () => {
    setErrorMsg(null);
    try {
      await apiRequest('/admin/demo-seed', { method: 'DELETE' });
      setSuccessMsg('Sample relief dataset cleared.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to clear sample dataset.');
    }
  };

  const activeShelterRequests = requests.filter(
    (r) => r.status !== 'CANCELLED' && r.status !== 'FULFILLED' && r.remainingQuantity > 0
  ).length;
  const pendingTransfers = transfers.filter((t) =>
    ['REQUESTED', 'APPROVED', 'RESERVED', 'DISPATCHED'].includes(t.status)
  ).length;

  return (
    <DashboardLayout
      title="Platform Administration"
      subtitle="Verify organisations, review allocation recommendations, monitor transfers, and resolve discrepancies."
      navItems={[
        { id: 'governance', label: 'Verification & Overview', icon: ShieldCheck },
        { id: 'equity', label: 'Fair Allocation', icon: Scale },
        { id: 'redistribution', label: 'Redistribution Queue', icon: RefreshCw },
        { id: 'discrepancies', label: 'Discrepancies', icon: AlertTriangle },
        { id: 'audit', label: 'Audit History', icon: FileSearch },
        { id: 'aws', label: 'System & Sample Data', icon: Database },
      ]}
      activeSection={section}
      onSelectSection={setSection}
    >
      <ToastBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      <ToastBanner tone="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

      {overview && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <div className={`${theme.cardSurface} border-[1.5px] ${theme.cardBorder} border-t-2 border-t-[#263A59] rounded-xl p-4 shadow-sm`}>
            <p className="text-[11px] font-semibold text-[#263A59] mb-1">Total Organisations</p>
            <p className="font-mono-data text-2xl font-bold text-[#263A59]">
              {overview.totals.totalOrganisations ?? orgs.length}
            </p>
          </div>
          <div className="bg-[#FBF3DE] border-[1.5px] border-[#C49A38]/60 border-t-2 border-t-[#B95F35] rounded-xl p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-[#60483A] mb-1">Pending Verifications</p>
            <p className="font-mono-data text-2xl font-bold text-[#B95F35]">
              {overview.totals.pendingOrganisations}
            </p>
          </div>
          <div className="bg-[#EBF4ED] border-[1.5px] border-[#187B62]/40 border-t-2 border-t-[#187B62] rounded-xl p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-[#173D32] mb-1">Active Shelters</p>
            <p className="font-mono-data text-2xl font-bold text-[#173D32]">
              {overview.totals.activeShelters ?? 0}
            </p>
          </div>
          <div className="bg-[#F7F6F0] border-[1.5px] border-[#92905D]/45 border-t-2 border-t-[#526F58] rounded-xl p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-[#28312F] mb-1">Collection Centres</p>
            <p className="font-mono-data text-2xl font-bold text-[#28312F]">
              {overview.totals.collectionCentresCount ?? 0}
            </p>
          </div>
          <div className="bg-[#D6E9DA]/80 border-[1.5px] border-[#187B62]/45 border-t-2 border-t-[#173D32] rounded-xl p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-[#173D32] mb-1">Accepted Inventory</p>
            <p className="font-mono-data text-2xl font-bold text-[#173D32]">
              {overview.totals.acceptedQuantity}
            </p>
          </div>
          <div className="bg-[#FAF5EE] border-[1.5px] border-[#C87858]/45 border-t-2 border-t-[#C87858] rounded-xl p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-[#60483A] mb-1">Active Requests</p>
            <p className="font-mono-data text-2xl font-bold text-[#B95F35]">
              {activeShelterRequests}
            </p>
          </div>
          <div className="bg-[#F5F1FA] border-[1.5px] border-[#7856A6]/40 border-t-2 border-t-[#7856A6] rounded-xl p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-[#654A61] mb-1">Pending Allocations</p>
            <p className="font-mono-data text-2xl font-bold text-[#654A61]">
              {recommendations.length}
            </p>
          </div>
          <div className="bg-[#E7F0F4] border-[1.5px] border-[#317C7B]/40 border-t-2 border-t-[#317C7B] rounded-xl p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-[#263A59] mb-1">Pending Transfers</p>
            <p className="font-mono-data text-2xl font-bold text-[#317C7B]">{pendingTransfers}</p>
          </div>
          <div className="bg-[#F9EBEB] border-[1.5px] border-[#722F45]/40 border-t-2 border-t-[#722F45] rounded-xl p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-[#54283B] mb-1">Discrepancies</p>
            <p className="font-mono-data text-2xl font-bold text-[#722F45]">
              {overview.totals.openDiscrepancies}
            </p>
          </div>
          <div className="bg-[#F4F7FA] border-[1.5px] border-[#536D91]/40 border-t-2 border-t-[#536D91] rounded-xl p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-[#263A59] mb-1">Audit Events</p>
            <p className="font-mono-data text-2xl font-bold text-[#263A59]">
              {auditEvents.length}
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : section === 'governance' ? (
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#536D91]/20 bg-[#D7E5EF]/50 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#263A59] flex items-center gap-2">
              <Building2 className="w-4 h-4" />
              <span>Organisation &amp; Shelter Verification Directory</span>
            </h2>
          </div>
          {orgs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No organisations registered yet"
                description="Newly registered shelters, NGOs, and collection centres appear here for verification review."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#D7E5EF]/45 text-[#263A59] border-b border-[#536D91]/20">
                  <tr>
                    <th className="py-3 px-4 font-bold">Organisation</th>
                    <th className="py-3 px-4 font-bold">Type</th>
                    <th className="py-3 px-4 font-bold">City</th>
                    <th className="py-3 px-4 font-bold">Status</th>
                    <th className="py-3 px-4 font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#536D91]/15">
                  {orgs.map((o) => (
                    <tr key={o.organisationId} className="hover:bg-[#D7E5EF]/25">
                      <td className="py-3 px-4">
                        <p className="font-bold text-[#263A59]">{o.name}</p>
                        <p className="font-mono-data text-[#536D91]">{o.organisationId}</p>
                      </td>
                      <td className="py-3 px-4">{o.type}</td>
                      <td className="py-3 px-4">{o.location.city}</td>
                      <td className="py-3 px-4">
                        <StatusTag status={o.verificationStatus} />
                      </td>
                      <td className="py-3 px-4 space-x-2 whitespace-nowrap">
                        {o.verificationStatus !== 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyOrg(o.organisationId, 'VERIFIED')}
                            className="px-2.5 py-1.5 rounded-lg bg-[#187B62] text-[#F1E9DA] font-bold hover:bg-[#173D32]"
                          >
                            Verify
                          </button>
                        )}
                        {o.verificationStatus === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyOrg(o.organisationId, 'REJECTED')}
                            className="px-2.5 py-1.5 rounded-lg border border-[#722F45]/45 text-[#722F45] font-bold"
                          >
                            Reject
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : section === 'equity' ? (
        <div className="space-y-4">
          <div className="bg-[#D6E9DA]/80 border border-[#187B62]/35 rounded-xl p-4 text-xs text-[#173D32]">
            <strong>Explainable Rule-Based Ranking:</strong> Verified shelters ranked strictly by
            Urgency (CRITICAL / URGENT → HIGH → MEDIUM / NORMAL), longer waiting duration, and
            remaining unmet demand. Priority overrides require a mandatory written reason recorded in
            the audit log.
          </div>

          {recommendations.length === 0 ? (
            <EmptyState
              title="No active allocation recommendations"
              description="Recommendations appear when open verified shelter requests match available READY inventory lots."
            />
          ) : (
            recommendations.map((rec) => (
              <div
                key={rec.recommendationKey}
                className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm`}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono-data font-bold text-[#263A59]">#{rec.rank}</span>
                    <StatusTag status={rec.urgency} />
                    <span className="text-[#3E4544]">
                      Waiting {rec.waitingHours}h · Remaining {rec.remainingRequirement} units
                    </span>
                  </div>
                  <p className="text-sm font-bold text-[#173D32]">
                    {rec.recommendedQuantity} × {rec.itemName} ({rec.size}) from{' '}
                    {rec.sourceCentreName} → {rec.shelterName}
                  </p>
                  <p className="text-xs text-[#3E4544]">{rec.explanation}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleApproveAllocation(rec)}
                    className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#187B62] text-[#F1E9DA] hover:bg-[#173D32]"
                  >
                    Approve &amp; Reserve
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOverrideRec(rec);
                      setOverrideQty(rec.recommendedQuantity);
                    }}
                    className="px-3.5 py-2 text-xs font-bold rounded-lg border border-[#B99145] text-[#60483A] bg-[#E9D8AF]/40"
                  >
                    Override Priority
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : section === 'redistribution' ? (
        <div className="space-y-4">
          {redistributions.length === 0 ? (
            <EmptyState
              title="No redistribution recommendations"
              description="When a shelter reduces its requirement below reserved stock, eligible un-dispatched surplus appears here."
            />
          ) : (
            redistributions.map((r) => (
              <div
                key={r.recommendationId}
                className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono-data font-bold text-[#263A59]">{r.recommendationId}</span>
                    <StatusTag status={r.status} />
                    <span className="font-mono-data text-[#3E4544]">
                      Protected in-transit: {r.protectedInTransitQuantity}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-[#173D32]">
                    Reassign {r.recommendedQuantity} {r.itemCategory} ({r.size}):{' '}
                    {r.sourceShelterName} → {r.targetShelterName}
                  </p>
                  <p className="text-xs text-[#3E4544]">{r.reasoning}</p>
                </div>
                {r.status === 'RECOMMENDED' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRedistributionDecision(r.recommendationId, 'APPROVED')}
                      className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#187B62] text-[#F1E9DA]"
                    >
                      Approve Redistribution
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRedistributionDecision(r.recommendationId, 'REJECTED')}
                      className="px-3.5 py-2 text-xs font-bold rounded-lg border border-[#722F45]/45 text-[#722F45]"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : section === 'discrepancies' ? (
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#536D91]/20 bg-[#F0D8D9]/55">
            <h2 className="text-sm font-bold text-[#54283B]">
              Transfer &amp; Handover Discrepancy Cases
            </h2>
          </div>
          {discrepancies.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No discrepancies reported"
                description="All completed transfers and handovers matched expected quantities."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#536D91]/15 text-xs">
              {discrepancies.map((d) => (
                <div key={d.discrepancyId} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-bold text-[#263A59]">
                      <span className="font-mono-data">{d.discrepancyId}</span> · Reference:{' '}
                      <span className="font-mono-data">{d.transferId || d.handoverId}</span>
                    </p>
                    <p className="text-[#3E4544]">
                      Expected: <strong className="font-mono-data">{d.expectedQuantity}</strong> ·
                      Actual: <strong className="font-mono-data">{d.actualQuantity}</strong> ·
                      Difference: <strong className="font-mono-data text-[#722F45]">{d.discrepancyQuantity}</strong>
                    </p>
                    {d.resolutionNotes && (
                      <p className="text-[#187B62] font-medium mt-1">Resolution: {d.resolutionNotes}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusTag status={d.status === 'RESOLVED' ? 'COMPLETED' : 'DISCREPANCY'} customLabel={d.status} />
                    {d.status !== 'RESOLVED' && d.transferId && (
                      <button
                        type="button"
                        onClick={() => setReconcileItem(d)}
                        className="px-3 py-1.5 rounded-lg bg-[#263A59] text-[#F1E9DA] font-bold"
                      >
                        Investigate &amp; Reconcile
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : section === 'audit' ? (
        <div className={`${theme.cardSurface} border-[1.5px] ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#536D91]/25 bg-[#D7E5EF]/50 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-[#263A59]">
              Immutable Operational Audit Trail ({auditEvents.length} events)
            </h2>
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter action, actor, or entity ID..."
              className="px-3 py-1.5 text-xs rounded-lg border border-[#536D91]/35 bg-white min-w-[220px]"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#D7E5EF]/45 border-b border-[#536D91]/25 text-[#263A59]">
                <tr>
                  <th className="py-3 px-4 font-bold">Timestamp</th>
                  <th className="py-3 px-4 font-bold">Action</th>
                  <th className="py-3 px-4 font-bold">Actor</th>
                  <th className="py-3 px-4 font-bold">Entity</th>
                  <th className="py-3 px-4 font-bold">Reason / Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#536D91]/20">
                {auditEvents
                  .filter((e) => {
                    if (!auditSearch.trim()) return true;
                    const q = auditSearch.toLowerCase();
                    return (
                      e.action.toLowerCase().includes(q) ||
                      e.entityId.toLowerCase().includes(q) ||
                      e.actorRole.toLowerCase().includes(q) ||
                      (e.reason || '').toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 80)
                  .map((e) => (
                    <tr key={e.auditId} className="hover:bg-[#D7E5EF]/25 transition-colors">
                      <td className="py-2.5 px-4 font-mono-data whitespace-nowrap">
                        {new Date(e.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-[#263A59]">{e.action}</td>
                      <td className="py-2.5 px-4 font-mono-data">
                        {e.actorRole} ({e.actorUserId})
                      </td>
                      <td className="py-2.5 px-4 font-mono-data">
                        {e.entityType} · {e.entityId}
                      </td>
                      <td className="py-2.5 px-4 text-[#3E4544]">
                        {e.reason || (e.newState ? JSON.stringify(e.newState).slice(0, 90) : '—')}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className={`lg:col-span-7 ${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-6 space-y-4 shadow-sm`}>
            <h2 className="text-base font-bold text-[#263A59]">Connected Cloud Services</h2>
            <p className="text-xs text-[#3E4544]">
              Current connection status for storage, database, and authentication services.
            </p>
            <div className="divide-y divide-[#536D91]/15 text-xs">
              {awsStatus.map((s) => (
                <div key={s.service} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-bold text-[#263A59]">{s.service}</p>
                    <p className="text-[#3E4544]">{s.details}</p>
                  </div>
                  <StatusTag
                    status={s.configured ? 'VERIFIED' : 'PENDING'}
                    customLabel={s.configured ? 'Connected' : 'Local Mode'}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className={`lg:col-span-5 ${theme.cardSurface} border-[1.5px] ${theme.cardBorder} rounded-xl p-6 space-y-4 shadow-sm`}>
            <h2 className="text-base font-bold text-[#263A59]">Sample Relief Dataset</h2>
            <p className="text-xs text-[#3E4544] leading-relaxed">
              Load or clear sample NGOs, shelters, collection centres, inventory, and transfer
              records for demonstration walkthroughs.
            </p>
            {demoModeEnabled ? (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSeedDemo}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-[#263A59] text-[#F1E9DA] hover:bg-[#173D32]"
                >
                  Reset / Reload Demo Data
                </button>
                <button
                  type="button"
                  onClick={handleClearDemo}
                  className="px-4 py-2 text-xs font-bold rounded-lg border border-[#722F45]/45 text-[#722F45]"
                >
                  Clear Sample Data
                </button>
              </div>
            ) : (
              <p className="text-xs font-semibold text-[#722F45]">
                Demo dataset controls are disabled in production mode.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Override Modal */}
      <Modal
        open={Boolean(overrideRec)}
        title={`Override Allocation Priority · ${overrideRec?.requestId || ''}`}
        onClose={() => setOverrideRec(null)}
      >
        <form onSubmit={handleOverrideSubmit} className="space-y-4">
          <p className="text-xs text-[#3E4544]">
            Overriding standard priority ranking requires a written justification saved to the audit
            history.
          </p>
          <div>
            <label className="block text-xs font-bold mb-1.5">Reserve Quantity</label>
            <input
              type="number"
              min={1}
              max={overrideRec?.availableInventory || 1}
              required
              value={overrideQty}
              onChange={(e) => setOverrideQty(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5">Mandatory Override Reason</label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Explain operational emergency or transport constraint..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <button type="submit" className="px-4 py-2 text-sm font-bold rounded-lg bg-[#B95F35] text-white">
            Execute Override &amp; Log Audit
          </button>
        </form>
      </Modal>

      {/* Reconcile Modal */}
      <Modal
        open={Boolean(reconcileItem)}
        title={`Reconcile Discrepancy · ${reconcileItem?.discrepancyId || ''}`}
        onClose={() => setReconcileItem(null)}
      >
        <form onSubmit={handleReconcileSubmit} className="space-y-4">
          <p className="text-xs text-[#3E4544]">
            Original dispatched (<strong className="font-mono-data">{reconcileItem?.expectedQuantity}</strong>) and
            received (<strong className="font-mono-data">{reconcileItem?.actualQuantity}</strong>) counts remain
            preserved in the audit ledger.
          </p>
          <div>
            <label className="block text-xs font-bold mb-1.5">Investigation Resolution Notes</label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <button type="submit" className="px-4 py-2 text-sm font-bold rounded-lg bg-[#263A59] text-[#F1E9DA]">
            Mark Reconciled
          </button>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
