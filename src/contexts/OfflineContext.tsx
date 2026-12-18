import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../services/apiClient';

export interface OfflineDraft {
  draftId: string;
  kind: 'DONATION_DRAFT' | 'SHELTER_REQUEST_DRAFT';
  title: string;
  payload: Record<string, unknown>;
  savedAt: string;
}

interface OfflineContextValue {
  isOnline: boolean;
  lastSyncedAt: string | null;
  drafts: OfflineDraft[];
  markSynced: () => void;
  saveDraft: (kind: OfflineDraft['kind'], title: string, payload: Record<string, unknown>) => void;
  removeDraft: (draftId: string) => void;
  syncAllDrafts: () => Promise<{ synced: number; failed: number }>;
  cacheReadSnapshot: (key: string, value: unknown) => void;
  getCachedSnapshot: <T>(key: string) => T | null;
}

const DRAFTS_STORAGE_KEY = 'wr_offline_drafts_v1';
const CACHE_STORAGE_KEY = 'wr_readonly_cache_v1';

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<OfflineDraft[]>(() => {
    try {
      const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as OfflineDraft[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const persistDrafts = useCallback((next: OfflineDraft[]) => {
    setDrafts(next);
    try {
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors cleanly
    }
  }, []);

  const markSynced = useCallback(() => {
    setLastSyncedAt(new Date().toISOString());
  }, []);

  const saveDraft = useCallback(
    (kind: OfflineDraft['kind'], title: string, payload: Record<string, unknown>) => {
      const draft: OfflineDraft = {
        draftId: `DRF-${Date.now()}`,
        kind,
        title,
        payload,
        savedAt: new Date().toISOString(),
      };
      persistDrafts([draft, ...drafts]);
    },
    [drafts, persistDrafts]
  );

  const removeDraft = useCallback(
    (draftId: string) => {
      persistDrafts(drafts.filter((d) => d.draftId !== draftId));
    },
    [drafts, persistDrafts]
  );

  const syncAllDrafts = useCallback(async () => {
    if (!isOnline || drafts.length === 0) return { synced: 0, failed: 0 };
    let synced = 0;
    let failed = 0;
    const remaining: OfflineDraft[] = [];

    for (const draft of drafts) {
      try {
        if (draft.kind === 'DONATION_DRAFT') {
          await apiRequest('/donations', { method: 'POST', body: draft.payload });
        } else if (draft.kind === 'SHELTER_REQUEST_DRAFT') {
          await apiRequest('/shelter-requests', { method: 'POST', body: draft.payload });
        }
        synced += 1;
      } catch {
        failed += 1;
        remaining.push(draft);
      }
    }
    persistDrafts(remaining);
    if (synced > 0) {
      markSynced();
    }
    return { synced, failed };
  }, [drafts, isOnline, markSynced, persistDrafts]);

  const cacheReadSnapshot = useCallback((key: string, value: unknown) => {
    try {
      const raw = localStorage.getItem(CACHE_STORAGE_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      map[key] = { value, cachedAt: new Date().toISOString() };
      localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const getCachedSnapshot = useCallback(<T,>(key: string): T | null => {
    try {
      const raw = localStorage.getItem(CACHE_STORAGE_KEY);
      if (!raw) return null;
      const map = JSON.parse(raw) as Record<string, { value: T }>;
      return map[key]?.value ?? null;
    } catch {
      return null;
    }
  }, []);

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        lastSyncedAt,
        drafts,
        markSynced,
        saveDraft,
        removeDraft,
        syncAllDrafts,
        cacheReadSnapshot,
        getCachedSnapshot,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  const ctx = useContext(OfflineContext);
  if (!ctx) throw new Error('useOffline must be used inside OfflineProvider');
  return ctx;
}
