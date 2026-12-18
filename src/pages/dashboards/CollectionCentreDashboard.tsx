import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Boxes,
  ClipboardCheck,
  History,
  PackageOpen,
  Search,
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
import { apiRequest } from '../../services/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type {
  DonationBatch,
  InspectionResult,
  InterOrganisationTransfer,
  InventoryLot,
  InventoryMovement,
} from '../../types/domain';

export default function CollectionCentreDashboard() {
  const { user } = useAuth();
  const theme = ROLE_ACCENTS.COLLECTION_MANAGER;
  const [section, setSection] = useState('receiving');
  const [donations, setDonations] = useState<DonationBatch[]>([]);
  const [lots, setLots] = useState<InventoryLot[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [transfers, setTransfers] = useState<InterOrganisationTransfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters for inventory
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');

  // Receiving modal
  const [receivingDonation, setReceivingDonation] = useState<DonationBatch | null>(null);
  const [receivedQty, setReceivedQty] = useState(0);
  const [discrepancyNote, setDiscrepancyNote] = useState('');

  // Inspection modal
  const [inspectingDonation, setInspectingDonation] = useState<DonationBatch | null>(null);
  const [acceptedQty, setAcceptedQty] = useState(0);
  const [conditionalQty, setConditionalQty] = useState(0);
  const [rejectedQty, setRejectedQty] = useState(0);
  const [conditionResult, setConditionResult] = useState<InspectionResult>('READY');
  const [inspectionReason, setInspectionReason] = useState('Passed physical hygiene and thermal check');
  const [inspectionNotes, setInspectionNotes] = useState('');
  const [cleanliness, setCleanliness] = useState(true);
  const [dryness, setDryness] = useState(true);
  const [noStructuralDamage, setNoStructuralDamage] = useState(true);
  const [noTearsOrHoles, setNoTearsOrHoles] = useState(true);
  const [noVisibleContamination, setNoVisibleContamination] = useState(true);
  const [zipperCondition, setZipperCondition] = useState<'INTACT' | 'DAMAGED' | 'N/A'>('INTACT');
  const [buttonCondition, setButtonCondition] = useState<'INTACT' | 'MISSING' | 'N/A'>('INTACT');
  const [sizeVerified, setSizeVerified] = useState(true);
  const [generalUsability, setGeneralUsability] = useState(true);

  // Inter-org transfer receipt modal
  const [receivingTransfer, setReceivingTransfer] = useState<InterOrganisationTransfer | null>(null);
  const [trfReceivedQty, setTrfReceivedQty] = useState(0);
  const [trfReceiptNotes, setTrfReceiptNotes] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [donRes, invRes, movRes, trfRes] = await Promise.all([
        apiRequest<{ donations: DonationBatch[] }>('/donations'),
        apiRequest<{ lots: InventoryLot[] }>('/inventory?includeQuarantine=true'),
        apiRequest<{ movements: InventoryMovement[] }>('/inventory/movements/all'),
        apiRequest<{ transfers: InterOrganisationTransfer[] }>('/organisation-transfers'),
      ]);
      setDonations(donRes.donations);
      setLots(invRes.lots);
      setMovements(movRes.movements);
      setTransfers(trfRes.transfers);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load centre operations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleConfirmReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingDonation) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/donations/${receivingDonation.donationId}/receive`, {
        method: 'POST',
        body: {
          receivedQuantity: Number(receivedQty),
          discrepancyNote: discrepancyNote || undefined,
        },
      });
      setReceivingDonation(null);
      setDiscrepancyNote('');
      setSuccessMsg('Physical receipt recorded. Donation moved to mandatory Quality Inspection queue.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Receipt failed.');
    }
  };

  const handleConfirmInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectingDonation) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/donations/${inspectingDonation.donationId}/inspect`, {
        method: 'POST',
        body: {
          acceptedQuantity: Number(acceptedQty),
          conditionalQuantity: Number(conditionalQty),
          rejectedQuantity: Number(rejectedQty),
          condition: conditionResult,
          reason: inspectionReason,
          notes: inspectionNotes || undefined,
          checklist: {
            cleanliness,
            dryness,
            noStructuralDamage,
            noTearsOrHoles,
            noVisibleContamination,
            zipperCondition: inspectingDonation.itemCategory === 'JACKETS' ? zipperCondition : 'N/A',
            buttonCondition:
              inspectingDonation.itemCategory === 'JACKETS' ||
              inspectingDonation.itemCategory === 'SWEATERS'
                ? buttonCondition
                : 'N/A',
            sizeVerified,
            generalUsability,
          },
        },
      });
      setInspectingDonation(null);
      setSuccessMsg('Quality inspection recorded. Only accepted READY items entered available inventory.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Inspection submission failed.');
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
          ? `Transfer ${t.transferId} approved and ${t.requestedQuantity} units reserved.`
          : `Transfer ${t.transferId} declined.`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transfer decision failed.');
    }
  };

  const handleDispatchTransfer = async (t: InterOrganisationTransfer) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/organisation-transfers/${t.transferId}/dispatch`, {
        method: 'POST',
        body: { dispatchedQuantity: t.approvedQuantity || t.requestedQuantity },
      });
      setSuccessMsg(`Dispatched ${t.approvedQuantity || t.requestedQuantity} units for ${t.transferId}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transfer dispatch failed.');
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
            receivedQuantity: Number(trfReceivedQty),
            condition: 'READY',
            notes: trfReceiptNotes || undefined,
          },
        }
      );
      setReceivingTransfer(null);
      setTrfReceiptNotes('');
      setSuccessMsg(
        res.discrepancy
          ? 'Receipt logged with discrepancy — case opened for reconciliation.'
          : 'Transfer receipt confirmed and stock credited.'
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transfer receipt failed.');
    }
  };

  const incomingQueue = donations.filter((d) => d.status === 'PLEDGED' || d.status === 'SCHEDULED');
  const inspectionQueue = donations.filter(
    (d) => d.status === 'RECEIVED' || d.status === 'UNDER_INSPECTION'
  );

  const filteredLots = lots.filter((l) => {
    if (catFilter && l.itemCategory !== catFilter) return false;
    if (sizeFilter && l.size !== sizeFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!l.itemName.toLowerCase().includes(q) && !l.lotId.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const pledgedTotal = donations.reduce((s, d) => s + d.pledgedQuantity, 0);
  const receivedTotal = donations.reduce((s, d) => s + d.receivedQuantity, 0);
  const acceptedTotal = donations.reduce((s, d) => s + d.acceptedQuantity, 0);
  const rejectedTotal = donations.reduce((s, d) => s + d.rejectedQuantity, 0);
  const availTotal = lots.filter((l) => l.condition === 'READY').reduce((s, l) => s + l.availableQuantity, 0);
  const reservedTotal = lots.reduce((s, l) => s + l.reservedQuantity, 0);
  const dispatchedDeliveredTotal = lots.reduce(
    (s, l) => s + l.dispatchedQuantity + l.deliveredQuantity,
    0
  );

  return (
    <DashboardLayout
      title="Operations · Collection Centre"
      subtitle="Receive donations, inspect items, manage inventory, and track stock movements."
      navItems={[
        { id: 'receiving', label: 'Incoming Donations', icon: PackageOpen },
        { id: 'inspection', label: 'Pending Inspections', icon: ClipboardCheck },
        { id: 'inventory', label: 'Inventory', icon: Boxes },
        { id: 'transfers', label: 'Transfer Requests', icon: ArrowLeftRight },
        { id: 'movements', label: 'Recent Stock Movements', icon: History },
      ]}
      activeSection={section}
      onSelectSection={setSection}
    >
      <ToastBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      <ToastBanner tone="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="bg-[#FAF5EE] border-[1.5px] border-[#B95F35]/40 border-t-2 border-t-[#B95F35] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#60483A] mb-1">Pledged Units</p>
          <p className="font-mono-data text-2xl font-bold text-[#B95F35]">{pledgedTotal}</p>
        </div>
        <div className="bg-[#F4F7FA] border-[1.5px] border-[#536D91]/40 border-t-2 border-t-[#263A59] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#263A59] mb-1">Physically Received</p>
          <p className="font-mono-data text-2xl font-bold text-[#263A59]">{receivedTotal}</p>
        </div>
        <div className="bg-[#FBF3DE] border-[1.5px] border-[#C49A38]/55 border-t-2 border-t-[#C49A38] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#60483A] mb-1">Awaiting Inspection</p>
          <p className="font-mono-data text-2xl font-bold text-[#60483A]">{inspectionQueue.length}</p>
        </div>
        <div className="bg-[#EBF4ED] border-[1.5px] border-[#187B62]/40 border-t-2 border-t-[#187B62] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#173D32] mb-1">Accepted Units</p>
          <p className="font-mono-data text-2xl font-bold text-[#173D32]">{acceptedTotal}</p>
        </div>
        <div className="bg-[#F9EBEB] border-[1.5px] border-[#722F45]/35 border-t-2 border-t-[#722F45] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#54283B] mb-1">Rejected Units</p>
          <p className="font-mono-data text-2xl font-bold text-[#722F45]">{rejectedTotal}</p>
        </div>
        <div className="bg-[#D6E9DA]/80 border-[1.5px] border-[#187B62]/45 border-t-2 border-t-[#173D32] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#173D32] mb-1">Available Inventory</p>
          <p className="font-mono-data text-2xl font-bold text-[#173D32]">{availTotal}</p>
        </div>
        <div className="bg-[#F5F1FA] border-[1.5px] border-[#7856A6]/40 border-t-2 border-t-[#7856A6] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#654A61] mb-1">Reserved Inventory</p>
          <p className="font-mono-data text-2xl font-bold text-[#654A61]">{reservedTotal}</p>
        </div>
        <div className="bg-[#E7F0F4] border-[1.5px] border-[#317C7B]/40 border-t-2 border-t-[#317C7B] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#263A59] mb-1">Dispatched / Delivered</p>
          <p className="font-mono-data text-2xl font-bold text-[#263A59]">{dispatchedDeliveredTotal}</p>
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={5} />
      ) : section === 'receiving' ? (
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#92905D]/20 bg-[#E9D8AF]/35 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#28312F]">
              Incoming Pledged Donations (Awaiting Physical Receipt)
            </h2>
          </div>
          {incomingQueue.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="Receiving queue is clear"
                description="All pledged donations directed to your collection centre have been physically received."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E9D8AF]/30 text-[#28312F] border-b border-[#92905D]/20">
                  <tr>
                    <th className="py-3 px-4 font-bold">Donation ID</th>
                    <th className="py-3 px-4 font-bold">Donor &amp; Zone</th>
                    <th className="py-3 px-4 font-bold">Item</th>
                    <th className="py-3 px-4 font-bold text-right">Pledged Qty</th>
                    <th className="py-3 px-4 font-bold">Status</th>
                    <th className="py-3 px-4 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#92905D]/15">
                  {incomingQueue.map((d) => (
                    <tr key={d.donationId} className="hover:bg-[#E9D8AF]/20">
                      <td className="py-3 px-4 font-mono-data font-bold text-[#28312F]">{d.donationId}</td>
                      <td className="py-3 px-4">
                        <p className="font-bold">{d.donorDisplayName}</p>
                        <p className="text-[#3E4544]">{d.collectionZoneLabel}</p>
                      </td>
                      <td className="py-3 px-4">
                        {d.itemName} ({d.itemCategory} · {d.size})
                      </td>
                      <td className="py-3 px-4 text-right font-mono-data font-bold">{d.pledgedQuantity}</td>
                      <td className="py-3 px-4">
                        <StatusTag status={d.status} />
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            setReceivingDonation(d);
                            setReceivedQty(d.pledgedQuantity);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#28312F] text-[#E9D8AF] hover:bg-[#526F58] hover:text-white font-bold whitespace-nowrap transition-colors"
                        >
                          Confirm Physical Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : section === 'inspection' ? (
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#92905D]/20 bg-[#E9D8AF]/40">
            <h2 className="text-sm font-bold text-[#28312F]">Quality Inspection Queue</h2>
          </div>
          {inspectionQueue.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No batches pending inspection"
                description="Confirm physical receipt on incoming pledges first before conducting quality inspection."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E9D8AF]/30 border-b border-[#92905D]/20">
                  <tr>
                    <th className="py-3 px-4 font-bold">Donation ID</th>
                    <th className="py-3 px-4 font-bold">Item &amp; Category</th>
                    <th className="py-3 px-4 font-bold text-right">Pledged</th>
                    <th className="py-3 px-4 font-bold text-right">Actual Received</th>
                    <th className="py-3 px-4 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#92905D]/15">
                  {inspectionQueue.map((d) => (
                    <tr key={d.donationId} className="hover:bg-[#E9D8AF]/20">
                      <td className="py-3 px-4 font-mono-data font-bold">{d.donationId}</td>
                      <td className="py-3 px-4">
                        <p className="font-bold">{d.itemName}</p>
                        <p className="text-[#3E4544]">
                          {d.itemCategory} · Size {d.size}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-data">{d.pledgedQuantity}</td>
                      <td className="py-3 px-4 text-right font-mono-data font-bold">
                        {d.receivedQuantity}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            setInspectingDonation(d);
                            setAcceptedQty(d.receivedQuantity);
                            setConditionalQty(0);
                            setRejectedQty(0);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#C49A38] text-[#28312F] hover:bg-[#B95F35] hover:text-white font-bold whitespace-nowrap transition-colors"
                        >
                          Run Quality Checklist
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : section === 'inventory' ? (
        <div className="space-y-4">
          <div className={`flex flex-wrap items-center gap-3 ${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-4 shadow-sm`}>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#3E4544]/60" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search lot ID or item..."
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-[#92905D]/35 bg-white"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-1.5 text-sm rounded-lg border border-[#92905D]/35 bg-white"
            >
              <option value="">All Categories</option>
              <option value="BLANKETS">Blankets</option>
              <option value="JACKETS">Jackets</option>
              <option value="SWEATERS">Sweaters</option>
              <option value="WINTER_CLOTHING">Winter Clothing</option>
              <option value="WINTER_ESSENTIALS">Winter Essentials</option>
            </select>
            <select
              value={sizeFilter}
              onChange={(e) => setSizeFilter(e.target.value)}
              className="px-3 py-1.5 text-sm rounded-lg border border-[#92905D]/35 bg-white"
            >
              <option value="">All Sizes</option>
              <option value="UNIVERSAL">Universal</option>
              <option value="S">S</option>
              <option value="M">M</option>
              <option value="L">L</option>
              <option value="XL">XL</option>
            </select>
          </div>

          <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E9D8AF]/30 border-b border-[#92905D]/20">
                  <tr>
                    <th className="py-3 px-4 font-bold">Lot ID</th>
                    <th className="py-3 px-4 font-bold">Item &amp; Size</th>
                    <th className="py-3 px-4 font-bold">Condition</th>
                    <th className="py-3 px-4 font-bold text-right">Available</th>
                    <th className="py-3 px-4 font-bold text-right">Reserved</th>
                    <th className="py-3 px-4 font-bold text-right">Dispatched</th>
                    <th className="py-3 px-4 font-bold text-right">Delivered</th>
                    <th className="py-3 px-4 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#92905D]/15">
                  {filteredLots.map((l) => (
                    <tr key={l.lotId} className="hover:bg-[#E9D8AF]/15">
                      <td className="py-3 px-4 font-mono-data font-bold">{l.lotId}</td>
                      <td className="py-3 px-4">
                        <p className="font-bold">{l.itemName}</p>
                        <p className="text-[#3E4544]">
                          {l.itemCategory} · Size {l.size}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag status={l.condition} />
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
        </div>
      ) : section === 'transfers' ? (
        <div className={`${theme.cardSurface} border-[1.5px] ${theme.cardBorder} rounded-xl p-5 shadow-sm`}>
          <h2 className="text-sm font-bold text-[#28312F] mb-4">
            Inter-Organisation Transfer Requests ({transfers.length})
          </h2>
          {transfers.length === 0 ? (
            <EmptyState
              title="No transfer requests"
              description="Partner transfer requests involving your organisation appear here."
            />
          ) : (
            <div className="space-y-4 text-xs">
              {transfers.map((t) => {
                const isSource = t.sourceOrganisationId === user?.organisationId;
                const isReceiver = t.receivingOrganisationId === user?.organisationId;
                return (
                  <div
                    key={t.transferId}
                    className="p-4 rounded-xl bg-white border-[1.5px] border-[#92905D]/35 space-y-2.5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="font-mono-data font-bold text-[#28312F]">{t.transferId}</span> ·{' '}
                        <strong>{t.sourceOrganisationName}</strong> →{' '}
                        <strong>{t.receivingOrganisationName}</strong> ·{' '}
                        <span className="font-mono-data">
                          {t.requestedQuantity} {t.itemCategory} ({t.size})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusTag status={t.status} />
                        {isSource && t.status === 'REQUESTED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleApproveTransfer(t, 'APPROVED')}
                              className="px-2.5 py-1.5 rounded-lg bg-[#187B62] text-[#F1E9DA] font-bold hover:bg-[#173D32]"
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
                        {isSource && t.status === 'RESERVED' && (
                          <button
                            type="button"
                            onClick={() => handleDispatchTransfer(t)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#B95F35] text-white font-bold hover:bg-[#60483A]"
                          >
                            Dispatch Transfer
                          </button>
                        )}
                        {isReceiver && t.status === 'DISPATCHED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setReceivingTransfer(t);
                              setTrfReceivedQty(t.dispatchedQuantity || t.requestedQuantity);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#263A59] text-[#F1E9DA] font-bold hover:bg-[#173D32]"
                          >
                            Confirm Receipt
                          </button>
                        )}
                      </div>
                    </div>
                    <TransferTimeline status={t.status} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#92905D]/20 bg-[#E9D8AF]/35">
            <h2 className="text-sm font-bold text-[#28312F]">Recent Stock Movements</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E9D8AF]/25 border-b border-[#92905D]/20">
                <tr>
                  <th className="py-3 px-4 font-bold">Timestamp</th>
                  <th className="py-3 px-4 font-bold">Movement</th>
                  <th className="py-3 px-4 font-bold">Lot / Ref</th>
                  <th className="py-3 px-4 font-bold text-right">Delta</th>
                  <th className="py-3 px-4 font-bold">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#92905D]/15">
                {movements.map((m) => (
                  <tr key={m.movementId} className="hover:bg-[#E9D8AF]/15">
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

      {/* Receive Modal */}
      <Modal
        open={Boolean(receivingDonation)}
        title={`Confirm Physical Receipt · ${receivingDonation?.donationId || ''}`}
        onClose={() => setReceivingDonation(null)}
      >
        {receivingDonation && (
          <form onSubmit={handleConfirmReceive} className="space-y-4">
            <p className="text-xs text-[#3E4544]">
              Pledged Quantity:{' '}
              <strong className="font-mono-data">{receivingDonation.pledgedQuantity}</strong>{' '}
              {receivingDonation.itemName}. Enter the exact count physically delivered.
            </p>
            <div>
              <label className="block text-xs font-bold mb-1.5">Actual Received Quantity</label>
              <input
                type="number"
                min={1}
                required
                value={receivedQty}
                onChange={(e) => setReceivedQty(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5">
                Quantity Discrepancy / Receiving Note
              </label>
              <input
                type="text"
                value={discrepancyNote}
                onChange={(e) => setDiscrepancyNote(e.target.value)}
                placeholder="Note any missing or damaged cartons"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-bold rounded-lg bg-[#28312F] text-[#E9D8AF]"
            >
              Confirm Physical Receipt
            </button>
          </form>
        )}
      </Modal>

      {/* Inspection Checklist Modal */}
      <Modal
        open={Boolean(inspectingDonation)}
        title={`Mandatory Quality Inspection · ${inspectingDonation?.donationId || ''}`}
        onClose={() => setInspectingDonation(null)}
      >
        {inspectingDonation && (
          <form onSubmit={handleConfirmInspect} className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-[#E9D8AF]/75 text-[#60483A]">
              Received Quantity:{' '}
              <strong className="font-mono-data">{inspectingDonation.receivedQuantity}</strong>{' '}
              {inspectingDonation.itemName} ({inspectingDonation.itemCategory}). Accepted +
              Conditional + Rejected must equal {inspectingDonation.receivedQuantity}.
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-bold mb-1 text-[#173D32]">Accepted (READY)</label>
                <input
                  type="number"
                  min={0}
                  max={inspectingDonation.receivedQuantity}
                  value={acceptedQty}
                  onChange={(e) => setAcceptedQty(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <div>
                <label className="block font-bold mb-1 text-[#60483A]">Conditional</label>
                <input
                  type="number"
                  min={0}
                  max={inspectingDonation.receivedQuantity}
                  value={conditionalQty}
                  onChange={(e) => setConditionalQty(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <div>
                <label className="block font-bold mb-1 text-[#54283B]">Rejected</label>
                <input
                  type="number"
                  min={0}
                  max={inspectingDonation.receivedQuantity}
                  value={rejectedQty}
                  onChange={(e) => setRejectedQty(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 p-3 rounded-lg border border-[#28312F]/12 bg-white">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={cleanliness} onChange={(e) => setCleanliness(e.target.checked)} />
                <span>Cleanliness verified</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={dryness} onChange={(e) => setDryness(e.target.checked)} />
                <span>Dryness (no dampness)</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={noStructuralDamage} onChange={(e) => setNoStructuralDamage(e.target.checked)} />
                <span>No structural damage</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={noTearsOrHoles} onChange={(e) => setNoTearsOrHoles(e.target.checked)} />
                <span>No tears or holes</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={noVisibleContamination} onChange={(e) => setNoVisibleContamination(e.target.checked)} />
                <span>No visible contamination</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={sizeVerified} onChange={(e) => setSizeVerified(e.target.checked)} />
                <span>Size category verified</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={generalUsability} onChange={(e) => setGeneralUsability(e.target.checked)} />
                <span>General winter usability</span>
              </label>
            </div>

            {inspectingDonation.itemCategory === 'JACKETS' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Zipper Condition</label>
                  <select
                    value={zipperCondition}
                    onChange={(e) => setZipperCondition(e.target.value as 'INTACT' | 'DAMAGED' | 'N/A')}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#28312F]/20 bg-white"
                  >
                    <option value="INTACT">Intact</option>
                    <option value="DAMAGED">Damaged</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Button Condition</label>
                  <select
                    value={buttonCondition}
                    onChange={(e) => setButtonCondition(e.target.value as 'INTACT' | 'MISSING' | 'N/A')}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#28312F]/20 bg-white"
                  >
                    <option value="INTACT">Intact</option>
                    <option value="MISSING">Missing</option>
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Overall Outcome</label>
                <select
                  value={conditionResult}
                  onChange={(e) => setConditionResult(e.target.value as InspectionResult)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#28312F]/20 bg-white"
                >
                  <option value="READY">READY (Enters Inventory)</option>
                  <option value="CONDITIONAL">CONDITIONAL (Coordinator Review)</option>
                  <option value="REJECTED">REJECTED (Quarantined)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Reason / Summary</label>
                <input
                  type="text"
                  required
                  value={inspectionReason}
                  onChange={(e) => setInspectionReason(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1">Inspector Notes</label>
              <textarea
                rows={2}
                value={inspectionNotes}
                onChange={(e) => setInspectionNotes(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#28312F]/20 bg-white"
              />
            </div>

            <button
              type="submit"
              className="px-4 py-2 text-sm font-bold rounded-lg bg-[#187B62] text-[#F1E9DA]"
            >
              Finalize Physical Inspection
            </button>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(receivingTransfer)}
        title={`Confirm Inter-Org Receipt · ${receivingTransfer?.transferId || ''}`}
        onClose={() => setReceivingTransfer(null)}
      >
        <form onSubmit={handleReceiveTransferSubmit} className="space-y-4">
          <p className="text-xs text-[#3E4544]">
            Dispatched quantity:{' '}
            <strong className="font-mono-data">
              {receivingTransfer?.dispatchedQuantity || receivingTransfer?.requestedQuantity}
            </strong>{' '}
            units. If fewer items arrive, a discrepancy case is created without modifying original records.
          </p>
          <div>
            <label className="block text-xs font-bold mb-1.5">Actual Received Quantity</label>
            <input
              type="number"
              min={0}
              required
              value={trfReceivedQty}
              onChange={(e) => setTrfReceivedQty(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5">Receipt Notes</label>
            <input
              type="text"
              value={trfReceiptNotes}
              onChange={(e) => setTrfReceiptNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-bold rounded-lg bg-[#263A59] text-[#F1E9DA]"
          >
            Confirm Transfer Receipt
          </button>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
