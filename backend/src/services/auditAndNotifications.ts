import type { DatabaseState } from '../repositories/store.ts';
import type { UserRole } from '../models/types.ts';
import { generateId, nowIso } from '../utils/errors.ts';
import { publishSnsNotification } from './awsClients.ts';

export function appendAuditEvent(
  state: DatabaseState,
  params: {
    actorUserId: string;
    actorRole: UserRole | 'SYSTEM';
    organisationId?: string;
    action: string;
    entityType: string;
    entityId: string;
    previousState?: Record<string, unknown>;
    newState?: Record<string, unknown>;
    reason?: string;
    isDemoData?: boolean;
  }
): string {
  const auditId = generateId('AUD');
  state.auditEvents[auditId] = {
    auditId,
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    organisationId: params.organisationId,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    previousState: params.previousState,
    newState: params.newState,
    reason: params.reason,
    timestamp: nowIso(),
    isDemoData: params.isDemoData,
  };
  return auditId;
}

export function appendNotification(
  state: DatabaseState,
  params: {
    recipientUserId?: string;
    recipientRole?: UserRole;
    organisationId?: string;
    eventType: string;
    title: string;
    message: string;
    entityType?: string;
    entityId?: string;
    isDemoData?: boolean;
  }
): string {
  const notificationId = generateId('NTF');
  state.notifications[notificationId] = {
    notificationId,
    recipientUserId: params.recipientUserId,
    recipientRole: params.recipientRole,
    organisationId: params.organisationId,
    eventType: params.eventType,
    title: params.title,
    message: params.message,
    entityType: params.entityType,
    entityId: params.entityId,
    readByUserIds: [],
    createdAt: nowIso(),
    isDemoData: params.isDemoData,
  };

  // Fire-and-forget SNS notification when configured (never blocks transaction, never logs sensitive PII)
  void publishSnsNotification(params.title, params.message).catch(() => undefined);
  return notificationId;
}
