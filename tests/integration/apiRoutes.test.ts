import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { TransactionalStore } from '../../backend/src/repositories/store.ts';
import { createApiRouter } from '../../backend/src/routes/apiRouter.ts';

async function startTestServer() {
  const store = new TransactionalStore({ persistPath: null });
  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter(store));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Failed to bind test port');
  const baseUrl = `http://127.0.0.1:${address.port}/api`;
  return { server, baseUrl };
}

async function apiJson(
  baseUrl: string,
  path: string,
  options: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : {} };
}

test('HTTP Integration: Auth guards, role mismatch rejection, and end-to-end donation-to-handover pipeline', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const health = await apiJson(baseUrl, '/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    // Public user cannot register directly as PLATFORM_ADMIN
    const invalidReg = await apiJson(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        email: 'hacker@test.org',
        password: 'Password#1234',
        fullName: 'Hacker',
        role: 'PLATFORM_ADMIN',
      },
    });
    assert.equal(invalidReg.status, 400);

    // Bootstrap first platform admin
    const adminBoot = await apiJson(baseUrl, '/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        email: 'admin@test.org',
        fullName: 'Root Admin',
        password: 'StrongAdminPassword#2026',
      },
    });
    assert.equal(adminBoot.status, 201);
    const adminToken = adminBoot.data.token as string;

    // Register & verify a donor
    const donorReg = await apiJson(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        email: 'donor@test.org',
        password: 'Password#1234',
        fullName: 'Asha Donor',
        role: 'DONOR',
      },
    });
    assert.equal(donorReg.status, 201);
    const donorVerify = await apiJson(baseUrl, '/auth/verify', {
      method: 'POST',
      body: { email: 'donor@test.org', code: donorReg.data.devVerificationCode },
    });
    assert.equal(donorVerify.status, 200);
    const donorToken = donorVerify.data.token as string;

    // Role mismatch protection on login (Donor selecting PLATFORM_ADMIN card must fail 403)
    const roleMismatch = await apiJson(baseUrl, '/auth/login', {
      method: 'POST',
      body: {
        email: 'donor@test.org',
        password: 'Password#1234',
        selectedRole: 'PLATFORM_ADMIN',
      },
    });
    assert.equal(roleMismatch.status, 403);

    // Register NGO + Collection Centre and verify via Platform Admin
    const orgReg = await apiJson(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        email: 'ngo@test.org',
        password: 'Password#1234',
        fullName: 'Meera Manager',
        role: 'COLLECTION_MANAGER',
        organisationName: 'Delhi Warmth NGO',
        organisationType: 'NGO',
        organisationCity: 'New Delhi',
        organisationRegion: 'NCR',
        organisationAddress: 'Depot 9',
      },
    });
    const orgVerify = await apiJson(baseUrl, '/auth/verify', {
      method: 'POST',
      body: { email: 'ngo@test.org', code: orgReg.data.devVerificationCode },
    });
    const ngoToken = orgVerify.data.token as string;
    const orgId = orgVerify.data.user.organisationId as string;

    const verifyOrgRes = await apiJson(baseUrl, `/organisations/${orgId}/verify`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'VERIFIED' },
    });
    assert.equal(verifyOrgRes.status, 200);

    const centreRes = await apiJson(baseUrl, '/centres', {
      method: 'POST',
      token: ngoToken,
      body: {
        organisationId: orgId,
        name: 'Central Depot',
        address: 'Connaught Place',
        city: 'New Delhi',
        region: 'NCR',
        contactPhone: '+91-11-5555-5555',
        operatingHours: '09:00-19:00',
        capacityUnits: 400,
      },
    });
    assert.equal(centreRes.status, 201);
    const centreId = centreRes.data.centre.centreId as string;

    // Register & verify Shelter
    const shlReg = await apiJson(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        email: 'shelter@test.org',
        password: 'Password#1234',
        fullName: 'Rohan Shelter',
        role: 'SHELTER',
        organisationName: 'Ring Road Shelter',
        organisationType: 'SHELTER',
        organisationCity: 'New Delhi',
        organisationRegion: 'NCR',
        organisationAddress: 'Ring Road',
      },
    });
    const shlVerify = await apiJson(baseUrl, '/auth/verify', {
      method: 'POST',
      body: { email: 'shelter@test.org', code: shlReg.data.devVerificationCode },
    });
    const shelterToken = shlVerify.data.token as string;
    await apiJson(baseUrl, `/organisations/${shlVerify.data.user.organisationId}/verify`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'VERIFIED' },
    });

    // Donor pledges 10 blankets
    const donCreate = await apiJson(baseUrl, '/donations', {
      method: 'POST',
      token: donorToken,
      body: {
        targetCentreId: centreId,
        itemName: 'Merino Blankets',
        itemCategory: 'BLANKETS',
        size: 'UNIVERSAL',
        quantity: 10,
        fulfillmentMode: 'DROP_OFF',
        collectionZoneLabel: 'Central Delhi',
        preferredDate: '2026-12-20',
      },
    });
    assert.equal(donCreate.status, 201);
    const donationId = donCreate.data.donation.donationId as string;

    // Receive & inspect
    await apiJson(baseUrl, `/donations/${donationId}/receive`, {
      method: 'POST',
      token: ngoToken,
      body: { receivedQuantity: 10 },
    });
    const inspRes = await apiJson(baseUrl, `/donations/${donationId}/inspect`, {
      method: 'POST',
      token: ngoToken,
      body: {
        acceptedQuantity: 10,
        conditionalQuantity: 0,
        rejectedQuantity: 0,
        condition: 'READY',
        reason: 'Clean and dry.',
        checklist: {
          cleanliness: true,
          dryness: true,
          noStructuralDamage: true,
          sizeVerified: true,
          generalUsability: true,
        },
      },
    });
    assert.equal(inspRes.status, 200);
    const lotId = inspRes.data.inventoryLot.lotId as string;

    // Shelter submits urgent request
    const reqCreate = await apiJson(baseUrl, '/shelter-requests', {
      method: 'POST',
      token: shelterToken,
      body: {
        itemName: 'Merino Blankets',
        itemCategory: 'BLANKETS',
        size: 'UNIVERSAL',
        requiredQuantity: 10,
        urgency: 'URGENT',
        requiredByDate: '2026-12-21',
      },
    });
    assert.equal(reqCreate.status, 201);
    const requestId = reqCreate.data.request.requestId as string;

    // Allocate atomically with Idempotency-Key
    const allocRes = await apiJson(baseUrl, '/allocations', {
      method: 'POST',
      token: ngoToken,
      headers: { 'Idempotency-Key': 'http-idem-1' },
      body: {
        requestId,
        lotId,
        quantity: 10,
        wasOverride: false,
        createDeliveryTask: true,
      },
    });
    assert.equal(allocRes.status, 201);
    const taskId = allocRes.data.volunteerTask.taskId as string;

    // Issue handover code as shelter & verify completion
    const codeRes = await apiJson(baseUrl, `/handovers/issue-code/${taskId}`, {
      method: 'POST',
      token: shelterToken,
    });
    assert.equal(codeRes.status, 200);

    const handoverRes = await apiJson(baseUrl, '/handovers/verify', {
      method: 'POST',
      token: shelterToken,
      body: {
        taskId,
        oneTimeCode: codeRes.data.oneTimeCode,
        actualQuantity: 10,
        deliveryNotes: 'Complete.',
      },
    });
    assert.equal(handoverRes.status, 200);
    assert.equal(handoverRes.data.task.status, 'DELIVERED');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
