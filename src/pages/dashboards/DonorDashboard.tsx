import React, { useEffect, useState } from 'react';
import {
  Clock,
  HeartHandshake,
  History,
  ImagePlus,
  Plus,
  WifiOff,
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
import { useOffline } from '../../contexts/OfflineContext';
import type {
  CollectionCentre,
  DonationBatch,
  ItemCategory,
  SizeCategory,
} from '../../types/domain';

export default function DonorDashboard() {
  const { isOnline, drafts, saveDraft, removeDraft, markSynced, cacheReadSnapshot, getCachedSnapshot } =
    useOffline();
  const theme = ROLE_ACCENTS.DONOR;

  const [section, setSection] = useState('overview');
  const [donations, setDonations] = useState<DonationBatch[]>([]);
  const [centres, setCentres] = useState<CollectionCentre[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDonation, setSelectedDonation] = useState<DonationBatch | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // New donation form state
  const [targetCentreId, setTargetCentreId] = useState('');
  const [itemName, setItemName] = useState('Thermal Wool Blankets');
  const [itemCategory, setItemCategory] = useState<ItemCategory>('BLANKETS');
  const [size, setSize] = useState<SizeCategory>('UNIVERSAL');
  const [quantity, setQuantity] = useState(10);
  const [fulfillmentMode, setFulfillmentMode] = useState<'DROP_OFF' | 'PICKUP'>('DROP_OFF');
  const [collectionZoneLabel, setCollectionZoneLabel] = useState('Bandra West / Mumbai Central');
  const [privatePickupAddress, setPrivatePickupAddress] = useState('');
  const [preferredDate, setPreferredDate] = useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  );
  const [conditionNote, setConditionNote] = useState('Clean & Gently Used');
  const [notes, setNotes] = useState('');
  const [photoKeys, setPhotoKeys] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [donRes, ctrRes] = await Promise.all([
        apiRequest<{ donations: DonationBatch[] }>('/donations'),
        apiRequest<{ centres: CollectionCentre[] }>('/public/centres'),
      ]);
      setDonations(donRes.donations);
      setCentres(ctrRes.centres);
      if (!targetCentreId && ctrRes.centres.length > 0) {
        setTargetCentreId(ctrRes.centres[0].centreId);
      }
      cacheReadSnapshot('donor_donations', donRes.donations);
      markSynced();
    } catch (err) {
      const cached = getCachedSnapshot<DonationBatch[]>('donor_donations');
      if (cached) {
        setDonations(cached);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load donations.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handlePhotoAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const contentType = (file.type || 'image/jpeg').toLowerCase();
    if (!allowedTypes.includes(contentType)) {
      setErrorMsg('Only JPEG, PNG, or WEBP photographs may be attached.');
      return;
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      setErrorMsg('Donation photograph must be smaller than 5 MB.');
      return;
    }

    try {
      const descriptor = await apiRequest<{
        mode: 'AWS_S3' | 'LOCAL_DEV_ADAPTER';
        objectKey: string;
        uploadUrl?: string;
      }>('/uploads/prepare', {
        method: 'POST',
        body: {
          contentType,
          fileSizeBytes: file.size,
        },
      });

      if (descriptor.mode === 'AWS_S3' && descriptor.uploadUrl) {
        const putRes = await fetch(descriptor.uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': contentType === 'image/jpg' ? 'image/jpeg' : contentType,
          },
          body: file,
        });
        if (!putRes.ok) {
          throw new Error('Direct S3 upload failed.');
        }
      }

      setPhotoKeys((prev) => [...prev, descriptor.objectKey]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload photograph.');
    }
  };

  const handleCreateDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const payload = {
      targetCentreId,
      itemName,
      itemCategory,
      size,
      quantity: Number(quantity),
      fulfillmentMode,
      collectionZoneLabel,
      privatePickupAddress: fulfillmentMode === 'PICKUP' ? privatePickupAddress : undefined,
      preferredDate,
      photoKeys,
      conditionNote: conditionNote || undefined,
      notes: notes || undefined,
    };

    if (!isOnline) {
      saveDraft('DONATION_DRAFT', `${quantity}x ${itemName}`, payload);
      setSuccessMsg('Offline mode: donation saved as a draft and will sync when you reconnect.');
      setSection('overview');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ donation: DonationBatch }>('/donations', {
        method: 'POST',
        body: payload,
      });
      setSuccessMsg(
        `Donation ${res.donation.donationId} pledged. Note: pledged items enter inventory only after physical receipt and inspection.`
      );
      setNotes('');
      setPhotoKeys([]);
      setSection('overview');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit donation.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPledged = donations.reduce((s, d) => s + d.pledgedQuantity, 0);
  const totalReceived = donations.reduce((s, d) => s + d.receivedQuantity, 0);
  const pendingPickups = donations.filter(
    (d) =>
      d.fulfillmentMode === 'PICKUP' &&
      ['PLEDGED', 'SCHEDULED'].includes(d.status)
  ).length;
  const acceptedUnits = donations.reduce((s, d) => s + d.acceptedQuantity, 0);
  const rejectedUnits = donations.reduce((s, d) => s + d.rejectedQuantity, 0);

  return (
    <DashboardLayout
      title="Donor Dashboard"
      subtitle="Donate winter essentials and track inspection, allocation, and verified delivery."
      navItems={[
        { id: 'overview', label: 'Overview', icon: HeartHandshake },
        { id: 'new-donation', label: 'New Donation', icon: Plus },
        { id: 'history', label: 'Donation History', icon: History },
      ]}
      activeSection={section}
      onSelectSection={setSection}
      primaryAction={
        <button
          type="button"
          onClick={() => setSection('new-donation')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-[#C87858] text-[#FAF5EE] hover:bg-[#B95F35] transition-colors whitespace-nowrap shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Pledge Winter Items</span>
        </button>
      }
    >
      <ToastBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      <ToastBanner tone="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className={`${theme.cardSurface} border-[1.5px] ${theme.cardBorder} border-t-2 border-t-[#60483A] rounded-xl p-4 shadow-sm`}>
          <p className="text-[11px] font-semibold text-[#60483A] mb-1">Total Donations</p>
          <p className="font-mono-data text-2xl font-bold text-[#60483A]">{donations.length}</p>
        </div>
        <div className="bg-[#FAF5EE] border-[1.5px] border-[#C87858]/45 border-t-2 border-t-[#C87858] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#80604C] mb-1">Units Pledged</p>
          <p className="font-mono-data text-2xl font-bold text-[#B95F35]">{totalPledged}</p>
        </div>
        <div className="bg-[#F4F7FA] border-[1.5px] border-[#536D91]/40 border-t-2 border-t-[#263A59] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#263A59] mb-1">Physically Received</p>
          <p className="font-mono-data text-2xl font-bold text-[#263A59]">{totalReceived}</p>
        </div>
        <div className="bg-[#EBF4ED] border-[1.5px] border-[#187B62]/40 border-t-2 border-t-[#187B62] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#173D32] mb-1">Accepted Units</p>
          <p className="font-mono-data text-2xl font-bold text-[#173D32]">{acceptedUnits}</p>
        </div>
        <div className="bg-[#FBF3DE] border-[1.5px] border-[#C49A38]/55 border-t-2 border-t-[#C49A38] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#60483A] mb-1">Pending Pickups</p>
          <p className="font-mono-data text-2xl font-bold text-[#B95F35]">{pendingPickups}</p>
        </div>
        <div className="bg-[#F9EBEB] border-[1.5px] border-[#722F45]/35 border-t-2 border-t-[#722F45] rounded-xl p-4 shadow-sm">
          <p className="text-[11px] font-semibold text-[#54283B] mb-1">Rejected Units</p>
          <p className="font-mono-data text-2xl font-bold text-[#722F45]">{rejectedUnits}</p>
        </div>
      </div>

      {/* Offline Saved Drafts */}
      {drafts.filter((d) => d.kind === 'DONATION_DRAFT').length > 0 && (
        <div className="bg-[#E9D8AF]/75 border border-[#C49A38] rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#60483A] mb-2">
            <WifiOff className="w-4 h-4 text-[#B95F35]" />
            <span>Saved Offline Donation Drafts</span>
          </div>
          <div className="space-y-2">
            {drafts
              .filter((d) => d.kind === 'DONATION_DRAFT')
              .map((d) => (
                <div
                  key={d.draftId}
                  className="flex items-center justify-between bg-[#FAF5EE] px-3 py-2 rounded-lg border border-[#C87858]/25 text-xs"
                >
                  <span>
                    <strong>{d.title}</strong> · Saved {new Date(d.savedAt).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeDraft(d.draftId)}
                    className="text-[#722F45] font-semibold hover:underline"
                  >
                    Discard
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {section === 'new-donation' ? (
        <form
          onSubmit={handleCreateDonation}
          className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl p-6 space-y-5 max-w-3xl shadow-sm`}
        >
          <div className="pb-3 border-b border-[#C87858]/20">
            <h2 className="text-base font-bold text-[#60483A]">Submit Winter Donation Pledge</h2>
            <p className="text-xs text-[#80604C] mt-0.5">
              Pledged items are checked physically at the selected collection centre before entering allocatable stock.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">Collection Centre</label>
              <select
                required
                value={targetCentreId}
                onChange={(e) => setTargetCentreId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C87858]/30 bg-white"
              >
                {centres.length === 0 && <option value="">No verified collection centres yet</option>}
                {centres.map((c) => (
                  <option key={c.centreId} value={c.centreId}>
                    {c.name} ({c.location.city})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">Item Category</label>
              <select
                value={itemCategory}
                onChange={(e) => setItemCategory(e.target.value as ItemCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C87858]/30 bg-white"
              >
                <option value="BLANKETS">Blankets</option>
                <option value="JACKETS">Jackets</option>
                <option value="SWEATERS">Sweaters</option>
                <option value="WINTER_CLOTHING">Winter Clothing</option>
                <option value="WINTER_ESSENTIALS">Other Winter Essentials</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">Item Description</label>
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C87858]/30 bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">Size Category</label>
              <select
                value={size}
                onChange={(e) => setSize(e.target.value as SizeCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C87858]/30 bg-white"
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
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">Pledged Quantity</label>
              <input
                type="number"
                min={1}
                max={5000}
                required
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-data rounded-lg border border-[#C87858]/30 bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">Hand-in Method</label>
              <select
                value={fulfillmentMode}
                onChange={(e) => setFulfillmentMode(e.target.value as 'DROP_OFF' | 'PICKUP')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C87858]/30 bg-white"
              >
                <option value="DROP_OFF">Self Drop-Off at Centre</option>
                <option value="PICKUP">Volunteer Pickup</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">Collection Zone / Neighbourhood</label>
              <input
                type="text"
                required
                value={collectionZoneLabel}
                onChange={(e) => setCollectionZoneLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C87858]/30 bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">Preferred Date</label>
              <input
                type="date"
                required
                value={preferredDate}
                onChange={(e) => setPreferredDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C87858]/30 bg-white"
              />
            </div>
          </div>

          {fulfillmentMode === 'PICKUP' && (
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">
                Private Pickup Street Address (visible only to assigned collection staff)
              </label>
              <input
                type="text"
                required
                value={privatePickupAddress}
                onChange={(e) => setPrivatePickupAddress(e.target.value)}
                placeholder="House/Flat No., Street, Landmark"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C87858]/30 bg-white"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">Declared Condition</label>
              <select
                value={conditionNote}
                onChange={(e) => setConditionNote(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C87858]/35 bg-white"
              >
                <option value="Clean & Gently Used">Clean &amp; Gently Used</option>
                <option value="New Unused Stock">New Unused Stock</option>
                <option value="Laundered & Folded">Laundered &amp; Folded</option>
                <option value="Requires Sorting on Arrival">Requires Sorting on Arrival</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#60483A]">Additional Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Cleanliness, packaging details, or access notes..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C87858]/35 bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold mb-1.5 text-[#60483A]">
              Attach Item Photographs (optional · inspected physically on arrival)
            </label>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-dashed border-[#C87858]/50 bg-white text-xs font-semibold text-[#B95F35] cursor-pointer hover:bg-[#E7B49B]/15">
              <ImagePlus className="w-4 h-4" />
              <span>Attach Photo</span>
              <input type="file" accept="image/*" className="hidden" onChange={handlePhotoAttach} />
            </label>
            {photoKeys.length > 0 && (
              <p className="mt-2 font-mono-data text-xs text-[#187B62]">
                Attached: {photoKeys.join(', ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting || !targetCentreId}
              className="px-5 py-2.5 text-sm font-bold rounded-lg bg-[#B95F35] text-[#FAF5EE] hover:bg-[#60483A] disabled:opacity-50 transition-colors"
            >
              {isOnline ? (submitting ? 'Submitting...' : 'Submit Donation Pledge') : 'Save Offline Draft'}
            </button>
            <button
              type="button"
              onClick={() => setSection('overview')}
              className="px-4 py-2.5 text-sm font-semibold text-[#60483A]"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className={`${theme.cardSurface} border ${theme.cardBorder} rounded-xl overflow-hidden shadow-sm`}>
          <div className="px-5 py-4 border-b border-[#C87858]/20 bg-[#E7B49B]/20 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#60483A]">
              {section === 'history' ? 'Complete Donation History' : 'Active & Recent Donations'}
            </h2>
            <span className="font-mono-data text-xs text-[#80604C]">
              {donations.length} record(s)
            </span>
          </div>

          {loading ? (
            <div className="p-5">
              <SkeletonRows rows={4} />
            </div>
          ) : donations.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No donations submitted yet"
                description="Submit your first winter donation pledge to schedule a drop-off or pickup at a verified collection centre."
                actionLabel="Pledge Winter Items"
                onAction={() => setSection('new-donation')}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#E7B49B]/30 text-[#60483A] border-b border-[#C87858]/30">
                  <tr>
                    <th className="py-3 px-4 font-bold">Donation ID</th>
                    <th className="py-3 px-4 font-bold">Item &amp; Size</th>
                    <th className="py-3 px-4 font-bold text-right">Pledged</th>
                    <th className="py-3 px-4 font-bold text-right">Received</th>
                    <th className="py-3 px-4 font-bold text-right">Accepted</th>
                    <th className="py-3 px-4 font-bold text-right">Rejected</th>
                    <th className="py-3 px-4 font-bold">Status</th>
                    <th className="py-3 px-4 font-bold">Tracking</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C87858]/20">
                  {donations.map((d) => (
                    <tr key={d.donationId} className="hover:bg-[#E7B49B]/18 transition-colors">
                      <td className="py-3 px-4 font-mono-data font-semibold text-[#B95F35]">
                        {d.donationId}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-[#28312F]">{d.itemName}</p>
                        <p className="text-[#80604C]">
                          {d.itemCategory} · Size {d.size} · {d.fulfillmentMode}
                          {d.conditionNote ? ` · ${d.conditionNote}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-data">{d.pledgedQuantity}</td>
                      <td className="py-3 px-4 text-right font-mono-data">{d.receivedQuantity}</td>
                      <td className="py-3 px-4 text-right font-mono-data font-bold text-[#187B62]">
                        {d.acceptedQuantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-data text-[#722F45]">
                        {d.rejectedQuantity}
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag status={d.status} />
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setSelectedDonation(d)}
                          className="text-[#B95F35] font-bold hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Inspect Status</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal
        open={Boolean(selectedDonation)}
        title={`Donation Lifecycle · ${selectedDonation?.donationId || ''}`}
        onClose={() => setSelectedDonation(null)}
      >
        {selectedDonation && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#60483A]">{selectedDonation.itemName}</span>
              <StatusTag status={selectedDonation.status} />
            </div>
            <p className="p-3.5 rounded-lg bg-[#E7B49B]/30 border border-[#C87858]/30 text-xs text-[#28312F]">
              {selectedDonation.statusExplanation}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-data text-xs bg-[#FAF5EE] border border-[#C87858]/25 rounded-lg p-3">
              <div>
                <span className="text-[#80604C] block">Pledged</span>
                <span className="font-bold">{selectedDonation.pledgedQuantity}</span>
              </div>
              <div>
                <span className="text-[#80604C] block">Received</span>
                <span className="font-bold">{selectedDonation.receivedQuantity}</span>
              </div>
              <div>
                <span className="text-[#80604C] block">Accepted</span>
                <span className="font-bold text-[#187B62]">{selectedDonation.acceptedQuantity}</span>
              </div>
              <div>
                <span className="text-[#80604C] block">Rejected</span>
                <span className="font-bold text-[#722F45]">{selectedDonation.rejectedQuantity}</span>
              </div>
            </div>
            {selectedDonation.discrepancyNote && (
              <p className="text-xs text-[#54283B] bg-[#F0D8D9] p-3 rounded-lg">
                Quantity Note: {selectedDonation.discrepancyNote}
              </p>
            )}
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
