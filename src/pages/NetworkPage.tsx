import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, Building2, Package, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../services/apiClient';
import { getDashboardPathForRole, useAuth } from '../contexts/AuthContext';
import {
  EmptyState,
  Modal,
  SkeletonRows,
  StatusTag,
  ToastBanner,
  TransferTimeline,
  WinterReliefMark,
} from '../components/ui/BrandVisuals';
import type {
  CollectionCentre,
  InterOrganisationTransfer,
  InventoryLot,
  Organisation,
  ShelterRequest,
} from '../types/domain';

export default function NetworkPage() {
  const { user } = useAuth();
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [sharedInventory, setSharedInventory] = useState<InventoryLot[]>([]);
  const [centres, setCentres] = useState<CollectionCentre[]>([]);
  const [openNeeds, setOpenNeeds] = useState<ShelterRequest[]>([]);
  const [transfers, setTransfers] = useState<InterOrganisationTransfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [requestLot, setRequestLot] = useState<InventoryLot | null>(null);
  const [destCentreId, setDestCentreId] = useState('');
  const [requestQty, setRequestQty] = useState(1);

  const loadData = async () => {
    setLoading(true);
    try {
      const [netRes, trfRes] = await Promise.all([
        apiRequest<{
          organisations: Organisation[];
          sharedInventory: InventoryLot[];
          centres: CollectionCentre[];
          openNetworkNeeds: ShelterRequest[];
        }>('/organisation-network'),
        apiRequest<{ transfers: InterOrganisationTransfer[] }>('/organisation-transfers'),
      ]);
      setOrgs(netRes.organisations);
      setSharedInventory(netRes.sharedInventory);
      setCentres(netRes.centres);
      setOpenNeeds(netRes.openNetworkNeeds);
      setTransfers(trfRes.transfers);

      const myCentres = netRes.centres.filter((c) => c.organisationId === user?.organisationId);
      if (myCentres.length > 0 && !destCentreId) {
        setDestCentreId(myCentres[0].centreId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load partner network.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleRequestTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestLot) return;
    setErrorMsg(null);
    try {
      await apiRequest('/organisation-transfers', {
        method: 'POST',
        body: {
          sourceOrganisationId: requestLot.organisationId,
          sourceLotId: requestLot.lotId,
          destinationCentreId: destCentreId,
          requestedQuantity: Number(requestQty),
        },
      });
      setRequestLot(null);
      setSuccessMsg('Inter-organisation transfer request submitted. Awaiting source organisation approval.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transfer request failed.');
    }
  };

  const myCentres = centres.filter((c) => c.organisationId === user?.organisationId);

  return (
    <div className="min-h-screen bg-[#F1EBF4] text-[#28312F]">
      <header className="bg-gradient-to-r from-[#54283B] via-[#654A61] to-[#7856A6] text-[#F1E9DA] border-b border-[#C9B8E5]/25 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            to={user ? getDashboardPathForRole(user.role) : '/'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F1E9DA]/15 text-xs font-semibold text-[#E9D8AF] hover:bg-[#F1E9DA]/25"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Workspace</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <WinterReliefMark className="w-8 h-8 shrink-0" primary="#654A61" accent="#E9D8AF" />
            <h1 className="font-serif-display text-2xl text-[#F1E9DA]">
              Inter-Organisation Partner Network
            </h1>
          </div>
        </div>
        <span className="font-mono-data text-xs px-3 py-1 rounded-lg bg-[#28312F]/35 border border-[#C9B8E5]/30 text-[#E9DFF1]">
          {orgs.length} Verified Partners · {transfers.length} Transfers
        </span>
      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-8">
        <ToastBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
        <ToastBanner tone="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

        {loading ? (
          <SkeletonRows rows={5} />
        ) : (
          <>
            {/* Shared Partner Inventory */}
            <section className="bg-[#FAF7FC] border-[1.5px] border-[#7856A6]/35 rounded-xl overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b border-[#7856A6]/20 bg-[#E9DFF1]/65 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#654A61] flex items-center gap-2">
                  <Package className="w-4 h-4" />
                  <span>Shared Eligible Partner Inventory ({sharedInventory.length} lots)</span>
                </h2>
                <span className="text-xs text-[#654A61]/80 font-medium">
                  Private donor pickup details remain hidden
                </span>
              </div>
              {sharedInventory.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No shared partner lots visible"
                    description="Verified partner organisations appear here when they share READY stock."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#E9DFF1]/45 text-[#654A61] border-b border-[#7856A6]/15">
                      <tr>
                        <th className="py-3 px-4 font-bold">Holding Organisation</th>
                        <th className="py-3 px-4 font-bold">Item &amp; Size</th>
                        <th className="py-3 px-4 font-bold text-right">Available Units</th>
                        <th className="py-3 px-4 font-bold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#7856A6]/15">
                      {sharedInventory.map((lot) => {
                        const holder = orgs.find((o) => o.organisationId === lot.organisationId);
                        const isOwn = lot.organisationId === user?.organisationId;
                        return (
                          <tr key={lot.lotId} className="hover:bg-[#E9DFF1]/25">
                            <td className="py-3 px-4 font-bold text-[#54283B]">
                              {holder?.name || lot.organisationId}
                            </td>
                            <td className="py-3 px-4">
                              {lot.itemName} ({lot.itemCategory} · {lot.size})
                            </td>
                            <td className="py-3 px-4 text-right font-mono-data font-bold text-[#187B62]">
                              {lot.availableQuantity}
                            </td>
                            <td className="py-3 px-4">
                              {isOwn ? (
                                <span className="text-[#654A61]/70">Held by your organisation</span>
                              ) : myCentres.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRequestLot(lot);
                                    setRequestQty(Math.min(10, lot.availableQuantity));
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-[#7856A6] text-[#F1E9DA] hover:bg-[#654A61] font-bold inline-flex items-center gap-1"
                                >
                                  <ArrowLeftRight className="w-3.5 h-3.5" />
                                  <span>Request Transfer</span>
                                </button>
                              ) : (
                                <span className="text-[#654A61]/65">
                                  Create a centre to receive transfers
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Open Network Shelter Requirements + Verified Partners */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-6 bg-[#FAF7FC] border border-[#7856A6]/25 rounded-xl p-5 shadow-sm">
                <h2 className="text-sm font-bold text-[#654A61] mb-3 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#187B62]" />
                  <span>Verified Participating Organisations ({orgs.length})</span>
                </h2>
                <div className="divide-y divide-[#7856A6]/15 text-xs">
                  {orgs.map((o) => (
                    <div key={o.organisationId} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#28312F]">{o.name}</p>
                        <p className="text-[#654A61]">
                          {o.type} · {o.location.city} · Visibility: {o.sharingVisibility}
                        </p>
                      </div>
                      <StatusTag status={o.verificationStatus} />
                    </div>
                  ))}
                </div>
              </section>

              <section className="lg:col-span-6 bg-[#FAF7FC] border border-[#7856A6]/25 rounded-xl p-5 shadow-sm">
                <h2 className="text-sm font-bold text-[#654A61] mb-3 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#B95F35]" />
                  <span>Unmet Shelter Needs Across Network ({openNeeds.length})</span>
                </h2>
                <div className="divide-y divide-[#7856A6]/15 text-xs">
                  {openNeeds.map((n) => (
                    <div key={n.requestId} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#28312F]">{n.shelterName}</p>
                        <p className="text-[#654A61]">
                          Needs <strong className="font-mono-data text-[#B95F35]">{n.remainingQuantity}</strong> ×{' '}
                          {n.itemName} ({n.size})
                        </p>
                      </div>
                      <StatusTag status={n.urgency} />
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Active Network Transfers Timeline */}
            <section className="bg-[#FAF7FC] border border-[#7856A6]/25 rounded-xl p-5 shadow-sm">
              <h2 className="text-sm font-bold text-[#654A61] mb-4">
                Cross-Organisation Transfer Ledger ({transfers.length})
              </h2>
              {transfers.length === 0 ? (
                <p className="text-xs text-[#654A61]">No transfers recorded yet.</p>
              ) : (
                <div className="space-y-4 text-xs">
                  {transfers.map((t) => (
                    <div
                      key={t.transferId}
                      className="p-4 rounded-xl bg-white border border-[#7856A6]/20 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <span className="font-mono-data font-bold text-[#7856A6]">{t.transferId}</span> ·{' '}
                          <strong>{t.sourceOrganisationName}</strong> →{' '}
                          <strong>{t.receivingOrganisationName}</strong> ·{' '}
                          <span className="font-mono-data text-[#3E4544]">
                            Req {t.requestedQuantity} / Disp {t.dispatchedQuantity} / Recv {t.receivedQuantity}
                          </span>
                        </div>
                        <StatusTag status={t.status} />
                      </div>
                      <TransferTimeline status={t.status} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <Modal
        open={Boolean(requestLot)}
        title={`Request Inter-Organisation Transfer · ${requestLot?.lotId || ''}`}
        onClose={() => setRequestLot(null)}
      >
        {requestLot && (
          <form onSubmit={handleRequestTransfer} className="space-y-4">
            <p className="text-xs text-[#3E4544]">
              Requesting {requestLot.itemName} ({requestLot.size}). Available at source:{' '}
              <strong className="font-mono-data">{requestLot.availableQuantity}</strong>. Source
              organisation approval is mandatory before stock is reserved.
            </p>
            <div>
              <label className="block text-xs font-bold mb-1.5">Destination Centre</label>
              <select
                required
                value={destCentreId}
                onChange={(e) => setDestCentreId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
              >
                {myCentres.map((c) => (
                  <option key={c.centreId} value={c.centreId}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5">Requested Quantity</label>
              <input
                type="number"
                min={1}
                max={requestLot.availableQuantity}
                required
                value={requestQty}
                onChange={(e) => setRequestQty(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
              />
            </div>
            <button type="submit" className="px-4 py-2 text-sm font-bold rounded-lg bg-[#7856A6] text-[#F1E9DA]">
              Submit Transfer Request
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
