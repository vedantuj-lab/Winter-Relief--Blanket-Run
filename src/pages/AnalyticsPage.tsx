import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BarChart3 } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { getDashboardPathForRole, useAuth } from '../contexts/AuthContext';
import { EmptyState, SkeletonRows, WinterReliefMark } from '../components/ui/BrandVisuals';
import type { CollectionCentre, Organisation } from '../types/domain';

interface AnalyticsOverview {
  hasDemoData: boolean;
  totals: {
    pledgedQuantity: number;
    receivedQuantity: number;
    acceptedQuantity: number;
    rejectedQuantity: number;
    availableInventory: number;
    reservedInventory: number;
    dispatchedQuantity: number;
    deliveredQuantity: number;
    outstandingShelterNeeds: number;
    fulfilmentPercentage: number;
    avgWaitingHours: number;
    transferSuccessRate: number;
    transferDiscrepancyRate: number;
    completedTasks: number;
    activeTasks: number;
    redistributionCount: number;
  };
  categoryBreakdown: Array<{
    category: string;
    available: number;
    reserved: number;
    delivered: number;
    unmetNeed: number;
  }>;
}

export default function AnalyticsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [centres, setCentres] = useState<CollectionCentre[]>([]);
  const [orgFilter, setOrgFilter] = useState('');
  const [centreFilter, setCentreFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAnalytics = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      if (orgFilter) qs.set('organisationId', orgFilter);
      if (centreFilter) qs.set('centreId', centreFilter);
      if (catFilter) qs.set('category', catFilter);
      const [ov, orgRes, ctrRes] = await Promise.all([
        apiRequest<AnalyticsOverview>(`/analytics/overview?${qs.toString()}`),
        apiRequest<{ organisations: Organisation[] }>('/organisations'),
        apiRequest<{ centres: CollectionCentre[] }>('/centres'),
      ]);
      setData(ov);
      setOrgs(orgRes.organisations);
      setCentres(ctrRes.centres);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load operational analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, [orgFilter, centreFilter, catFilter]);

  const maxBar = data
    ? Math.max(
        1,
        ...data.categoryBreakdown.map((c) => Math.max(c.available + c.reserved + c.delivered, c.unmetNeed))
      )
    : 1;

  return (
    <div className="min-h-screen bg-[#E9F0EC] text-[#28312F]">
      <header className="bg-gradient-to-r from-[#173D32] via-[#187B62] to-[#263A59] text-[#F1E9DA] border-b border-[#D6E9DA]/20 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            to={user ? getDashboardPathForRole(user.role) : '/'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F1E9DA]/15 text-xs font-semibold text-[#E9D8AF] hover:bg-[#F1E9DA]/25"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Workspace</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <WinterReliefMark className="w-8 h-8 shrink-0" primary="#173D32" />
            <h1 className="font-serif-display text-2xl text-[#F1E9DA]">
              Analytics &amp; Operational Reporting
            </h1>
          </div>
        </div>
        {data?.hasDemoData && (
          <span className="text-xs font-medium px-3 py-1 rounded-lg bg-[#E9D8AF] text-[#60483A]">
            Sample relief data active
          </span>
        )}
      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {/* Filters */}
        <div className="bg-[#FAF7F2] border-[1.5px] border-[#187B62]/35 rounded-xl p-4 flex flex-wrap items-center gap-3 shadow-sm">
          <select
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-[#187B62]/25 bg-white"
          >
            <option value="">All Organisations</option>
            {orgs.map((o) => (
              <option key={o.organisationId} value={o.organisationId}>
                {o.name}
              </option>
            ))}
          </select>
          <select
            value={centreFilter}
            onChange={(e) => setCentreFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-[#187B62]/25 bg-white"
          >
            <option value="">All Collection Centres</option>
            {centres.map((c) => (
              <option key={c.centreId} value={c.centreId}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-[#187B62]/25 bg-white"
          >
            <option value="">All Item Categories</option>
            <option value="BLANKETS">Blankets</option>
            <option value="JACKETS">Jackets</option>
            <option value="SWEATERS">Sweaters</option>
            <option value="WINTER_CLOTHING">Winter Clothing</option>
            <option value="WINTER_ESSENTIALS">Winter Essentials</option>
          </select>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-[#722F45]/40 bg-[#F0D8D9] px-4 py-3 text-xs font-semibold text-[#54283B] flex items-center justify-between gap-3"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => void loadAnalytics()}
              className="px-3 py-1 rounded bg-[#722F45] text-[#F1E9DA] font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <SkeletonRows rows={5} />
        ) : !data ? (
          <EmptyState
            title="Analytics unavailable"
            description={errorMsg || 'Sign in or retry to view operational analytics.'}
          />
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
              {[
                { label: 'Pledged', val: data.totals.pledgedQuantity, tone: 'bg-[#FAF5EE] border-[#C87858]/30 text-[#B95F35]' },
                { label: 'Physically Received', val: data.totals.receivedQuantity, tone: 'bg-[#E9D8AF]/55 border-[#C49A38]/40 text-[#60483A]' },
                { label: 'Accepted READY', val: data.totals.acceptedQuantity, tone: 'bg-[#D6E9DA] border-[#187B62]/35 text-[#173D32]' },
                { label: 'Rejected', val: data.totals.rejectedQuantity, tone: 'bg-[#F0D8D9]/70 border-[#722F45]/30 text-[#722F45]' },
                { label: 'Available Pool', val: data.totals.availableInventory, tone: 'bg-[#D6E9DA] border-[#187B62]/35 text-[#187B62]' },
                { label: 'Reserved Stock', val: data.totals.reservedInventory, tone: 'bg-[#E9DFF1]/75 border-[#7856A6]/35 text-[#654A61]' },
                { label: 'Dispatched', val: data.totals.dispatchedQuantity, tone: 'bg-[#D7E5EF]/75 border-[#536D91]/35 text-[#263A59]' },
                { label: 'Delivered', val: data.totals.deliveredQuantity, tone: 'bg-[#D6E9DA] border-[#187B62]/35 text-[#173D32]' },
                { label: 'Outstanding Need', val: data.totals.outstandingShelterNeeds, tone: 'bg-[#E7B49B]/45 border-[#B95F35]/35 text-[#B95F35]' },
                { label: 'Fulfilment Rate', val: `${data.totals.fulfilmentPercentage}%`, tone: 'bg-[#D6E9DA] border-[#187B62]/35 text-[#187B62]' },
                { label: 'Avg Wait Time', val: `${data.totals.avgWaitingHours}h`, tone: 'bg-[#D7E5EF]/75 border-[#263A59]/30 text-[#263A59]' },
                { label: 'Transfer Success', val: `${data.totals.transferSuccessRate}%`, tone: 'bg-[#E9DFF1]/75 border-[#7856A6]/35 text-[#654A61]' },
              ].map((m) => (
                <div key={m.label} className={`border rounded-xl p-4 shadow-sm ${m.tone}`}>
                  <p className="text-xs font-medium opacity-85 mb-1">{m.label}</p>
                  <p className="font-mono-data text-xl font-bold">{m.val}</p>
                </div>
              ))}
            </div>

            {/* Category Comparison Chart + Backing Table */}
            <div className="bg-[#FAF7F2] border border-[#187B62]/25 rounded-xl p-6 space-y-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-[#173D32] flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#187B62]" />
                  <span>Supply vs. Unmet Shelter Demand by Category</span>
                </h2>
                <div className="flex items-center gap-4 text-xs font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-[#187B62] inline-block" /> Available
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-[#7856A6] inline-block" /> Reserved / Delivered
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-[#B95F35] inline-block" /> Unmet Need
                  </span>
                </div>
              </div>

              {data.categoryBreakdown.every(
                (c) => c.available + c.reserved + c.delivered + c.unmetNeed === 0
              ) ? (
                <EmptyState
                  title="No matching records for selected filters"
                  description="Analytics charts render strictly from recorded donations, inventory lots, and shelter requests."
                />
              ) : (
                <>
                  <div className="space-y-3.5">
                    {data.categoryBreakdown.map((c) => (
                      <div key={c.category} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#263A59]">{c.category.replace(/_/g, ' ')}</span>
                          <span className="font-mono-data text-[#3E4544]">
                            Avail {c.available} · Resv {c.reserved} · Deliv {c.delivered} · Need {c.unmetNeed}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="h-5 bg-[#E9ECE5] rounded-md overflow-hidden flex">
                            <div
                              style={{ width: `${(c.available / maxBar) * 100}%` }}
                              className="bg-[#187B62] transition-all"
                              title={`Available: ${c.available}`}
                            />
                            <div
                              style={{ width: `${((c.reserved + c.delivered) / maxBar) * 100}%` }}
                              className="bg-[#7856A6] transition-all"
                              title={`Reserved + Delivered: ${c.reserved + c.delivered}`}
                            />
                          </div>
                          <div className="h-5 bg-[#E9ECE5] rounded-md overflow-hidden">
                            <div
                              style={{ width: `${(c.unmetNeed / maxBar) * 100}%` }}
                              className="h-full bg-[#B95F35] transition-all"
                              title={`Unmet Need: ${c.unmetNeed}`}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Tabular backing data */}
                  <div className="overflow-x-auto pt-3 border-t border-[#187B62]/15">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="text-[#263A59] border-b border-[#187B62]/15">
                          <th className="py-2 pr-4 font-bold">Category</th>
                          <th className="py-2 px-4 font-bold text-right">Available</th>
                          <th className="py-2 px-4 font-bold text-right">Reserved</th>
                          <th className="py-2 px-4 font-bold text-right">Delivered</th>
                          <th className="py-2 pl-4 font-bold text-right">Unmet Shelter Need</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#187B62]/12 font-mono-data">
                        {data.categoryBreakdown.map((c) => (
                          <tr key={c.category}>
                            <td className="py-2 pr-4 font-sans font-bold text-[#28312F]">{c.category}</td>
                            <td className="py-2 px-4 text-right text-[#187B62] font-bold">{c.available}</td>
                            <td className="py-2 px-4 text-right">{c.reserved}</td>
                            <td className="py-2 px-4 text-right">{c.delivered}</td>
                            <td className="py-2 pl-4 text-right text-[#B95F35] font-bold">{c.unmetNeed}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
