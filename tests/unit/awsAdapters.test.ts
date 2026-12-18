import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDatabaseState } from '../../backend/src/repositories/store.ts';
import { buildTransactOperationsFromDiff } from '../../backend/src/repositories/dynamoRepository.ts';
import {
  buildSafeDonationObjectKey,
  createAuthorizedPhotoViewUrl,
  MAX_UPLOAD_SIZE_BYTES,
} from '../../backend/src/services/awsClients.ts';
import { redactSensitiveFields } from '../../backend/src/utils/logger.ts';
import { isOrgAdminRole } from '../../backend/src/policies/accessPolicies.ts';
import { ConflictError, ValidationError } from '../../backend/src/utils/errors.ts';

test('DynamoDB TransactWriteItems diff builder enforces optimistic locking, non-negative stock, and idempotency TTL', () => {
  const prev = createEmptyDatabaseState();
  prev.inventoryLots['lot-1'] = {
    lotId: 'lot-1',
    itemName: 'Thermal Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    centreId: 'ctr-1',
    organisationId: 'org-1',
    sourceDonationId: 'don-1',
    condition: 'READY',
    receivedQuantity: 20,
    acceptedQuantity: 20,
    rejectedQuantity: 0,
    availableQuantity: 20,
    reservedQuantity: 0,
    dispatchedQuantity: 0,
    deliveredQuantity: 0,
    status: 'AVAILABLE',
    version: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const next = structuredClone(prev);
  next.inventoryLots['lot-1'].availableQuantity = 15;
  next.inventoryLots['lot-1'].reservedQuantity = 5;
  next.inventoryLots['lot-1'].version = 2;
  next.idempotency['alloc:key-1'] = {
    idempotencyKey: 'alloc:key-1',
    operation: 'POST:/allocations',
    statusCode: 201,
    responseBody: { ok: true },
    createdAt: '2026-12-01T00:00:00.000Z',
    expiresAt: '2026-12-02T00:00:00.000Z',
  };

  const ops = buildTransactOperationsFromDiff(prev, next, 'winter-relief-prod');
  assert.equal(ops.length, 2);

  const lotPut = ops.find((o) => 'Put' in o && o.Put.TableName === 'winter-relief-prod-inventory-lots');
  assert.ok(lotPut && 'Put' in lotPut);
  assert.equal(lotPut.Put.ConditionExpression, '#ver = :expectedVersion AND #avail = :expectedPrevAvail');
  assert.equal(lotPut.Put.ExpressionAttributeValues?.[':expectedVersion'], 1);
  assert.equal(lotPut.Put.ExpressionAttributeValues?.[':expectedPrevAvail'], 20);

  const idemPut = ops.find((o) => 'Put' in o && o.Put.TableName === 'winter-relief-prod-idempotency');
  assert.ok(idemPut && 'Put' in idemPut);
  assert.equal(idemPut.Put.ConditionExpression, 'attribute_not_exists(idempotencyKey)');
  assert.equal(typeof idemPut.Put.Item.expiresAtEpoch, 'number');

  // Negative stock must throw ConflictError
  const invalidNext = structuredClone(prev);
  invalidNext.inventoryLots['lot-1'].availableQuantity = -1;
  assert.throws(
    () => buildTransactOperationsFromDiff(prev, invalidNext, 'winter-relief-prod'),
    ConflictError
  );
});

test('S3 upload helper enforces MIME allowlist, 5MB limit, non-PII keys, and safe key validation', async () => {
  const valid = buildSafeDonationObjectKey('image/png', 1024 * 500);
  assert.match(valid.objectKey, /^donations\/\d{4}\/\d{2}\/[0-9a-f-]+\.png$/);
  assert.equal(valid.normalizedContentType, 'image/png');

  assert.throws(() => buildSafeDonationObjectKey('application/pdf', 1024), ValidationError);
  assert.throws(() => buildSafeDonationObjectKey('image/jpeg', MAX_UPLOAD_SIZE_BYTES + 1), ValidationError);
  assert.throws(() => buildSafeDonationObjectKey('image/jpeg', 0), ValidationError);

  await assert.rejects(() => createAuthorizedPhotoViewUrl('../../etc/passwd'), ValidationError);
});

test('CloudWatch structured logger redacts PII, credentials, tokens, and OTP codes', () => {
  const sanitized = redactSensitiveFields({
    actorEmail: 'donor@example.org',
    password: 'SecretPassword@2026',
    refreshToken: 'jwt.refresh.secret',
    oneTimeCode: '482910',
    privatePickupAddress: '221B Baker St',
    nested: {
      authorization: 'Bearer abcdef',
      safeCount: 12,
    },
  }) as Record<string, unknown>;

  assert.equal(sanitized.password, '[REDACTED]');
  assert.equal(sanitized.refreshToken, '[REDACTED]');
  assert.equal(sanitized.oneTimeCode, '[REDACTED]');
  assert.equal(sanitized.privatePickupAddress, '[REDACTED]');
  assert.equal((sanitized.nested as Record<string, unknown>).authorization, '[REDACTED]');
  assert.equal((sanitized.nested as Record<string, unknown>).safeCount, 12);
});

test('Role helpers treat NGO_ADMIN and ORGANISATION_ADMIN equivalently', () => {
  assert.equal(isOrgAdminRole('NGO_ADMIN'), true);
  assert.equal(isOrgAdminRole('ORGANISATION_ADMIN'), true);
  assert.equal(isOrgAdminRole('DONOR'), false);
});
