import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Boxes,
  Building2,
  History,
  Plus,
  Scale,
  Settings,
} from 'lucide-react';
import DashboardLayout from '../../layouts/DashboardLayout';
import {
  EmptyState,
  Modal,
  ROLE_ACCENTS,
  SkeletonRows,
  StatusTag,
  ToastBanner,
  TransferTimeline,
} from '../../components/ui/BrandVisuals';
import { apiRequest, createIdempotencyKey } from '../../services/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type {
  AllocationRecommendation,
  CollectionCentre,
  InterOrganisationTransfer,
  InventoryLot,
  InventoryMovement,
  SharingVisibility,
} from '../../types/domain';

export default function OrganisationAdminDashboard() {
  const { user, organisation, refreshSession } = useAuth();
  const theme = ROLE_ACCENTS.ORGANISATION_ADMIN;

  const [section, setSection] = useState('overview');
  const [centres, setCentres] = useState<CollectionCentre[]>([]);
  const [lots, setLots] = useState<InventoryLot[]>([]);
  const [recommendations, setRecommendations] = useState<AllocationRecommendation[]>([]);
  const [transfers, setTransfers] = useState<InterOrganisationTransfer[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Sharing setting
  const [visibility, setVisibility] = useState<SharingVisibility>(
    organisation?.sharingVisibility || 'ALL_VERIFIED'
  );

  // Add centre modal
  const [showNewCentre, setShowNewCentre] = useState(false);
  const [centreName, setCentreName] = useState('');
  const [centreAddress, setCentreAddress] = useState('');
  const [centreCity, setCentreCity] = useState('Mumbai');
  const [centreRegion, setCentreRegion] = useState('Maharashtra');
  const [centrePhone, setCentrePhone] = useState('');

  // Receive transfer modal
  const [receivingTransfer, setReceivingTransfer] = useState<InterOrganisationTransfer | null>(null);
  const [receivedQty, setReceivedQty] = useState(0);
  const [receiptNotes, setReceiptNotes] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [ctrRes, invRes, recRes, trfRes, movRes] = await Promise.all([
        apiRequest<{ centres: CollectionCentre[] }>('/centres'),
        apiRequest<{ lots: InventoryLot[] }>('/inventory'),
        apiRequest<{ recommendations: AllocationRecommendation[] }>('/allocations/recommendations'),
        apiRequest<{ transfers: InterOrganisationTransfer[] }>('/organisation-transfers'),
        apiRequest<{ movements: InventoryMovement[] }>('/inventory/movements/all'),
      ]);
      setCentres(ctrRes.centres.filter((c) => c.organisationId === user?.organisationId));
      setLots(invRes.lots.filter((l) => l.organisationId === user?.organisationId));
      setRecommendations(
        recRes.recommendations.filter((r) => r.sourceOrganisationId === user?.organisationId)
      );
      setTransfers(trfRes.transfers);
      setMovements(movRes.movements);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load organisation workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    if (organisation) setVisibility(organisation.sharingVisibility);
  }, [organisation?.organisationId]);

  const handleSaveSharing = async () => {
    if (!organisation) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/organisations/${organisation.organisationId}`, {
        method: 'PATCH',
        body: { sharingVisibility: visibility },
      });
      await refreshSession();
      setSuccessMsg(`Inventory sharing visibility updated to ${visibility}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update visibility.');
    }
  };

  const handleCreateCentre = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiRequest('/centres', {
        method: 'POST',
        body: {
          name: centreName,
          address: centreAddress,
          city: centreCity,
          region: centreRegion,
          contactPhone: centrePhone,
          operatingHours: '08:00 - 20:00 Daily',
          capacityUnits: 600,
        },
      });
      setShowNewCentre(false);
      setCentreName('');
      setCentreAddress('');
      setSuccessMsg('Collection centre created.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create centre.');
    }
  };

  const handleApproveAllocation = async (rec: AllocationRecommendation) => {
    setErrorMsg(null);
    try {
      await apiRequest('/allocations', {
        method: 'POST',
        idempotencyKey: createIdempotencyKey('org-alloc'),
        body: {
          requestId: rec.requestId,
          lotId: rec.lotId,
          quantity: rec.recommendedQuantity,
          wasOverride: false,
          createDeliveryTask: true,
        },
      });
      setSuccessMsg(`Reserved ${rec.recommendedQuantity} ${rec.itemName} for ${rec.shelterName}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reservation failed.');
    }
  };

  const handleApproveTransfer = async (t: InterOrganisationTransfer, decision: 'APPROVED' | 'REJECTED') => {
    setErrorMsg(null);
    try {
      await apiRequest(`/organisation-transfers/${t.transferId}/approve`, {
        method: 'POST',
        body: {
          decision,
          approvedQuantity: decision === 'APPROVED' ? t.requestedQuantity : 0,
        },
      });
      setSuccessMsg(
        decision === 'APPROVED'
          ? `Transfer ${t.transferId} approved and stock reserved.`
          : `Transfer ${t.transferId} declined.`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transfer approval failed.');
    }
  };

  const handleDispatchTransfer = async (t: InterOrganisationTransfer) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/organisation-transfers/${t.transferId}/dispatch`, {
        method: 'POST',
        body: { dispatchedQuantity: t.approvedQuantity },
      });
      setSuccessMsg(`Dispatched ${t.approvedQuantity} units for transfer ${t.transferId}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Dispatch failed.');
    }
  };

  const handleReceiveTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingTransfer) return;
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ transfer: InterOrganisationTransfer; discrepancy?: unknown }>(
        `/organisation-transfers/${receivingTransfer.transferId}/receive`,
        {
          method: 'POST',
          body: {
            receivedQuantity: Number(receivedQty),
            condition: 'READY',
            notes: receiptNotes || undefined,
          },
        }
      );
      setReceivingTransfer(null);
      setReceiptNotes('');
      setSuccessMsg(
        res.discrepancy
          ? 'Receipt recorded with quantity discrepancy — transfer flagged RECONCILIATION_REQUIRED.'
          : 'Transfer receipt confirmed and destination inventory updated.'
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Receipt confirmation failed.');
    }
  };

  const outgoingTransfers = transfers.filter((t) => t.sourceOrganisationId === user?.organisationId);
  const incomingTransfers = transfers.filter((t) => t.receivingOrganisationId === user?.organisationId);
  const availUnits = lots.reduce((s, l) => s + l.availableQuantity, 0);
  const reservedUnits = lots.reduce((s, l) => s + l.reservedQuantity, 0);

  return (
    <DashboardLayout
      title="Operations · Organisation Admin"
      subtitle="Manage collection centres, inventory sharing, allocations, and partner transfers."
      navItems={[
        { id: 'overview', label: 'Profile & Centres', icon: Building2 },
        { id: 'inventory', label: 'Inventory', icon: Boxes },
        { id: 'allocations', label: 'Allocations', icon: Scale },
        { id: 'transfers', label: 'Transfer Requests', icon: ArrowLeftRight },
        { id: 'movements', label: 'Recent Stock Movements', icon: History },
      ]}
      activeSection={section}
      onSelectSection={setSection}
      primaryAction={
        <button
          type="button"
          onClick={() => setShowNewCentre(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-[#187B62] text-[#F1E9DA] hover:bg-[#173D32] transition-colors whitespace-nowrap shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Add Collection Centre</span>
        </button>
      }
    >
      <ToastBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      <ToastBanner tone="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#D6E9DA] border border-[#187B62]/35 rounded-xl p-4 shadow-sm">
          <p className="text-xs font-medium text-[#173D32] mb-1">Available Inventory</p>
          <p className="font-mono-data text-2xl font-bold text-[#173D32]">{availUnits} units</p>
        </div>
        <div className="bg-[#E9DFF1]/70 border border-[#7856A6]/35 rounded-xl p-4 shadow-sm">
          <p className="text-xs font-medium text-[#654A61] mb-1">Reserved Inventory</p>
          <p className="font-mono-data text-2xl font-bold text-[#654A61]">{reservedUnits} units</p>
        </div>
        <div className="bg-[#E9D8AF]/70 border border-[#B99145]/45 rounded-xl p-4 shadow-sm">
          <p className="text-xs font-medium text-[#60483A] mb-1">Transfer Requests</p>
          <p className="font-mono-data text-2xl font-bold text-[#B95F35]">{transfers.length}</p>
        </div>
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-4 shadow-sm`}>
          <p className="text-xs font-medium text-[#187B62] mb-1">Collection Centres</p>
          <p className="font-mono-data text-2xl font-bold text-[#187B62]">{centres.length}</p>
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : section === 'overview' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className={`lg:col-span-6 ${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-6 space-y-4 shadow-sm`}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#173D32]">Organisation Profile</h2>
              {organisation && <StatusTag status={organisation.verificationStatus} />}
            </div>
            <div className="text-sm space-y-1.5">
              <p className="font-bold text-[#28312F]">{organisation?.name}</p>
              <p className="text-xs text-[#3E4544]">{organisation?.description}</p>
              <p className="text-xs text-[#526F58]">
                {organisation?.address} · {organisation?.contactEmail}
              </p>
            </div>
            <div className="pt-4 border-t border-[#187B62]/15 space-y-3">
              <label className="text-xs font-bold text-[#173D32] flex items-center gap-1.5">
                <Settings className="w-3.5 h-3.5" />
                <span>Partner Inventory Sharing Visibility</span>
              </label>
              <div className="flex items-center gap-3">
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as SharingVisibility)}
                  className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#187B62]/25 bg-white"
                >
                  <option value="PRIVATE">Private (Internal Only)</option>
                  <option value="APPROVED_PARTNERS">Visible to Approved Partners</option>
                  <option value="ALL_VERIFIED">Visible to All Verified Organisations</option>
                  <option value="ADMIN_ONLY">Platform Administrator Visible Only</option>
                </select>
                <button
                  type="button"
                  onClick={handleSaveSharing}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-[#187B62] text-[#F1E9DA] hover:bg-[#173D32]"
                >
                  Save Policy
                </button>
              </div>
            </div>
          </div>

          <div className={`lg:col-span-6 ${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-6 space-y-4 shadow-sm`}>
            <h2 className="text-base font-bold text-[#173D32]">
              Associated Collection Centres ({centres.length})
            </h2>
            {centres.length === 0 ? (
              <EmptyState
                title="No collection centres registered"
                description="Add a collection centre under your organisation to start receiving physical donations."
                actionLabel="Add Collection Centre"
                onAction={() => setShowNewCentre(true)}
              />
            ) : (
              <div className="divide-y divide-[#187B62]/15 text-xs">
                {centres.map((c) => (
                  <div key={c.centreId} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#28312F]">{c.name}</p>
                      <p className="text-[#3E4544]">
                        {c.address} · {c.operatingHours}
                      </p>
                    </div>
                    <StatusTag status={c.verificationStatus} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : section === 'inventory' ? (
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#187B62]/15 bg-[#D6E9DA]/45">
            <h2 className="text-sm font-bold text-[#173D32]">
              Organisation Verified Inventory ({lots.length} lots)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#D6E9DA]/40 border-b border-[#187B62]/15">
                <tr>
                  <th className="py-3 px-4 font-bold">Lot ID</th>
                  <th className="py-3 px-4 font-bold">Item</th>
                  <th className="py-3 px-4 font-bold text-right">Available</th>
                  <th className="py-3 px-4 font-bold text-right">Reserved</th>
                  <th className="py-3 px-4 font-bold text-right">Dispatched</th>
                  <th className="py-3 px-4 font-bold text-right">Delivered</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#187B62]/15">
                {lots.map((l) => (
                  <tr key={l.lotId} className="hover:bg-[#D6E9DA]/20">
                    <td className="py-3 px-4 font-mono-data font-bold">{l.lotId}</td>
                    <td className="py-3 px-4 font-bold">
                      {l.itemName} ({l.size})
                    </td>
                    <td className="py-3 px-4 text-right font-mono-data font-bold text-[#187B62]">
                      {l.availableQuantity}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-data">{l.reservedQuantity}</td>
                    <td className="py-3 px-4 text-right font-mono-data">{l.dispatchedQuantity}</td>
                    <td className="py-3 px-4 text-right font-mono-data">{l.deliveredQuantity}</td>
                    <td className="py-3 px-4">
                      <StatusTag status={l.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : section === 'allocations' ? (
        <div className="space-y-4">
          <h2 className="text-sm font-bold text-[#173D32]">
            Priority Allocation Recommendations Matching Your Stock
          </h2>
          {recommendations.length === 0 ? (
            <EmptyState
              title="No matching allocation recommendations"
              description="Recommendations appear when verified shelter requests match available READY lots held by your organisation."
            />
          ) : (
            recommendations.map((rec) => (
              <div
                key={rec.recommendationKey}
                className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono-data font-bold text-[#263A59]">Rank #{rec.rank}</span>
                    <StatusTag status={rec.urgency} />
                    <span className="text-[#3E4544]">Waiting {rec.waitingHours}h</span>
                  </div>
                  <p className="text-sm font-bold text-[#173D32]">
                    Allocate {rec.recommendedQuantity} × {rec.itemName} ({rec.size}) →{' '}
                    {rec.shelterName}
                  </p>
                  <p className="text-xs text-[#3E4544]">{rec.explanation}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleApproveAllocation(rec)}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-[#187B62] text-[#F1E9DA] hover:bg-[#173D32] shrink-0"
                >
                  Approve &amp; Reserve Stock
                </button>
              </div>
            ))
          )}
        </div>
      ) : section === 'transfers' ? (
        <div className="space-y-6">
          <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-5 shadow-sm`}>
            <h2 className="text-sm font-bold text-[#173D32] mb-3">
              Outgoing Transfers (Source Approval &amp; Dispatch)
            </h2>
            {outgoingTransfers.length === 0 ? (
              <p className="text-xs text-[#3E4544]">No outgoing transfer requests.</p>
            ) : (
              <div className="space-y-4 text-xs">
                {outgoingTransfers.map((t) => (
                  <div key={t.transferId} className="p-4 rounded-xl bg-white border border-[#187B62]/20 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="font-mono-data font-bold text-[#173D32]">{t.transferId}</span> ·{' '}
                        <strong>{t.requestedQuantity}</strong> {t.itemCategory} ({t.size}) →{' '}
                        <strong>{t.receivingOrganisationName}</strong>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusTag status={t.status} />
                        {t.status === 'REQUESTED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleApproveTransfer(t, 'APPROVED')}
                              className="px-2.5 py-1.5 rounded-lg bg-[#187B62] text-[#F1E9DA] font-bold"
                            >
                              Approve &amp; Reserve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApproveTransfer(t, 'REJECTED')}
                              className="px-2.5 py-1.5 rounded-lg border border-[#722F45]/45 text-[#722F45] font-bold"
                            >
                              Decline
                            </button>
                          </>
                        )}
                        {t.status === 'RESERVED' && (
                          <button
                            type="button"
                            onClick={() => handleDispatchTransfer(t)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#B95F35] text-white font-bold"
                          >
                            Dispatch Stock
                          </button>
                        )}
                      </div>
                    </div>
                    <TransferTimeline status={t.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-5 shadow-sm`}>
            <h2 className="text-sm font-bold text-[#173D32] mb-3">
              Incoming Transfers (Receiving Confirmation)
            </h2>
            {incomingTransfers.length === 0 ? (
              <p className="text-xs text-[#3E4544]">No incoming transfers.</p>
            ) : (
              <div className="space-y-4 text-xs">
                {incomingTransfers.map((t) => (
                  <div key={t.transferId} className="p-4 rounded-xl bg-white border border-[#187B62]/20 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="font-mono-data font-bold text-[#263A59]">{t.transferId}</span> · From{' '}
                        <strong>{t.sourceOrganisationName}</strong> · Dispatched:{' '}
                        <span className="font-mono-data font-bold">{t.dispatchedQuantity || t.requestedQuantity}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusTag status={t.status} />
                        {t.status === 'DISPATCHED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setReceivingTransfer(t);
                              setReceivedQty(t.dispatchedQuantity);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#173D32] text-[#F1E9DA] font-bold"
                          >
                            Confirm Receipt
                          </button>
                        )}
                      </div>
                    </div>
                    <TransferTimeline status={t.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#187B62]/15 bg-[#D6E9DA]/45">
            <h2 className="text-sm font-bold text-[#173D32]">Recent Stock Movements</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#D6E9DA]/40 border-b border-[#187B62]/15">
                <tr>
                  <th className="py-3 px-4 font-bold">Timestamp</th>
                  <th className="py-3 px-4 font-bold">Movement</th>
                  <th className="py-3 px-4 font-bold">Lot / Ref</th>
                  <th className="py-3 px-4 font-bold text-right">Delta</th>
                  <th className="py-3 px-4 font-bold">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#187B62]/15">
                {movements.map((m) => (
                  <tr key={m.movementId} className="hover:bg-[#D6E9DA]/20">
                    <td className="py-3 px-4 font-mono-data">
                      {new Date(m.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-bold">{m.movementType}</td>
                    <td className="py-3 px-4 font-mono-data">
                      {m.lotId} · {m.referenceId}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-data font-bold">
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                    <td className="py-3 px-4 text-[#3E4544]">{m.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={showNewCentre} title="Add Collection Centre" onClose={() => setShowNewCentre(false)}>
        <form onSubmit={handleCreateCentre} className="space-y-4">
          <div>
            <label className="block text-xs font-bold mb-1.5">Centre Name</label>
            <input
              type="text"
              required
              value={centreName}
              onChange={(e) => setCentreName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5">Street Address</label>
            <input
              type="text"
              required
              value={centreAddress}
              onChange={(e) => setCentreAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1.5">City</label>
              <input
                type="text"
                required
                value={centreCity}
                onChange={(e) => setCentreCity(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5">Region</label>
              <input
                type="text"
                required
                value={centreRegion}
                onChange={(e) => setCentreRegion(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5">Contact Phone</label>
            <input
              type="text"
              required
              value={centrePhone}
              onChange={(e) => setCentrePhone(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <button type="submit" className="px-4 py-2 text-sm font-bold rounded-lg bg-[#187B62] text-[#F1E9DA]">
            Create Centre
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(receivingTransfer)}
        title={`Confirm Inter-Org Receipt · ${receivingTransfer?.transferId || ''}`}
        onClose={() => setReceivingTransfer(null)}
      >
        <form onSubmit={handleReceiveTransferSubmit} className="space-y-4">
          <p className="text-xs text-[#3E4544]">
            Source dispatched <strong className="font-mono-data">{receivingTransfer?.dispatchedQuantity}</strong>{' '}
            units. If fewer arrive, a discrepancy case is automatically opened without losing the
            dispatched record.
          </p>
          <div>
            <label className="block text-xs font-bold mb-1.5">Actual Received Quantity</label>
            <input
              type="number"
              min={0}
              required
              value={receivedQty}
              onChange={(e) => setReceivedQty(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5">Receipt Notes</label>
            <input
              type="text"
              value={receiptNotes}
              onChange={(e) => setReceiptNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <button type="submit" className="px-4 py-2 text-sm font-bold rounded-lg bg-[#173D32] text-[#F1E9DA]">
            Confirm Receipt
          </button>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
