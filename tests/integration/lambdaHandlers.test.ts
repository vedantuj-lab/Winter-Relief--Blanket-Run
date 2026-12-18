import test from 'node:test';
import assert from 'node:assert/strict';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { defaultStore } from '../../backend/src/repositories/store.ts';
import { loadDemoSeedData } from '../../backend/src/seed/seedData.ts';
import { handler as authAndProfileHandler } from '../../backend/src/handlers/authAndProfileHandler.ts';
import { handler as donationsHandler } from '../../backend/src/handlers/donationsHandler.ts';
import { handler as inventoryHandler } from '../../backend/src/handlers/inventoryHandler.ts';
import { handler as shelterRequestsHandler } from '../../backend/src/handlers/shelterRequestsHandler.ts';
import { handler as allocationsHandler } from '../../backend/src/handlers/allocationsHandler.ts';
import { handler as transfersHandler } from '../../backend/src/handlers/transfersHandler.ts';
import { handler as volunteerAndHandoverHandler } from '../../backend/src/handlers/volunteerAndHandoverHandler.ts';
import { handler as adminAndAuditHandler } from '../../backend/src/handlers/adminAndAuditHandler.ts';
import { handler as uploadsHandler } from '../../backend/src/handlers/uploadsHandler.ts';

function buildV2Event(params: {
  method: string;
  path: string;
  token?: string;
  body?: unknown;
  query?: Record<string, string>;
  headers?: Record<string, string>;
}): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: `${params.method} ${params.path}`,
    rawPath: params.path,
    rawQueryString: '',
    queryStringParameters: params.query,
    headers: {
      'content-type': 'application/json',
      ...(params.token ? { authorization: `Bearer ${params.token}` } : {}),
      ...(params.headers || {}),
    },
    requestContext: {
      accountId: '123456789012',
      apiId: 'winter-relief-http-api',
      domainName: 'api.winterrelief.test',
      domainPrefix: 'api',
      http: {
        method: params.method,
        path: params.path,
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: 'node-test',
      },
      requestId: `req-${Date.now()}`,
      routeKey: `${params.method} ${params.path}`,
      stage: '$default',
      time: new Date().toISOString(),
      timeEpoch: Date.now(),
    },
    body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
    isBase64Encoded: false,
  };
}

function parseBody(res: { statusCode?: number; body?: string }) {
  return {
    status: res.statusCode ?? 500,
    data: res.body ? JSON.parse(res.body) : {},
  };
}

test('All 9 separated AWS Lambda handlers execute end-to-end API Gateway v2 events cleanly', async () => {
  await loadDemoSeedData(defaultStore);

  // 1. AuthAndProfileFunction: health, aws-status, login, refresh, users/me
  const health = parseBody(
    await authAndProfileHandler(buildV2Event({ method: 'GET', path: '/api/health' }))
  );
  assert.equal(health.status, 200);
  assert.equal(health.data.runtime, 'aws-lambda');

  const awsStatus = parseBody(
    await authAndProfileHandler(buildV2Event({ method: 'GET', path: '/api/system/aws-status' }))
  );
  assert.equal(awsStatus.status, 200);
  assert.ok(Array.isArray(awsStatus.data.integrations));

  const donorLogin = parseBody(
    await authAndProfileHandler(
      buildV2Event({
        method: 'POST',
        path: '/api/auth/login',
        body: {
          email: 'donor@winterrelief.demo',
          password: 'Donor@2026Demo',
          selectedRole: 'DONOR',
        },
      })
    )
  );
  assert.equal(donorLogin.status, 200);
  const donorToken = donorLogin.data.token as string;
  const donorRefresh = donorLogin.data.refreshToken as string;
  assert.ok(donorToken && donorRefresh);

  const refreshed = parseBody(
    await authAndProfileHandler(
      buildV2Event({
        method: 'POST',
        path: '/api/auth/refresh',
        body: { refreshToken: donorRefresh },
      })
    )
  );
  assert.equal(refreshed.status, 200);
  assert.ok(refreshed.data.token);

  const opsLogin = parseBody(
    await authAndProfileHandler(
      buildV2Event({
        method: 'POST',
        path: '/api/auth/login',
        body: {
          email: 'operations@winterrelief.demo',
          password: 'Operations@2026Demo',
          selectedRole: 'OPERATIONS',
        },
      })
    )
  );
  const opsToken = opsLogin.data.token as string;

  const shelterLogin = parseBody(
    await authAndProfileHandler(
      buildV2Event({
        method: 'POST',
        path: '/api/auth/login',
        body: {
          email: 'shelter@winterrelief.demo',
          password: 'Shelter@2026Demo',
          selectedRole: 'SHELTER',
        },
      })
    )
  );
  const shelterToken = shelterLogin.data.token as string;

  const adminLogin = parseBody(
    await authAndProfileHandler(
      buildV2Event({
        method: 'POST',
        path: '/api/auth/login',
        body: {
          email: 'admin@winterrelief.demo',
          password: 'Admin@2026Demo',
          selectedRole: 'PLATFORM_ADMIN',
        },
      })
    )
  );
  const adminToken = adminLogin.data.token as string;

  // 2. UploadsFunction: rejects bad MIME/oversize, issues non-PII key, enforces authorized view
  const badUpload = parseBody(
    await uploadsHandler(
      buildV2Event({
        method: 'POST',
        path: '/api/uploads/prepare',
        token: donorToken,
        body: { contentType: 'application/pdf', fileSizeBytes: 1024 },
      })
    )
  );
  assert.equal(badUpload.status, 400);

  const goodUpload = parseBody(
    await uploadsHandler(
      buildV2Event({
        method: 'POST',
        path: '/api/uploads/prepare',
        token: donorToken,
        body: { contentType: 'image/png', fileSizeBytes: 245760 },
      })
    )
  );
  assert.equal(goodUpload.status, 200);
  const objectKey = goodUpload.data.objectKey as string;
  assert.match(objectKey, /^donations\/\d{4}\/\d{2}\//);

  const centresRes = parseBody(
    await authAndProfileHandler(buildV2Event({ method: 'GET', path: '/api/public/centres' }))
  );
  assert.equal(centresRes.status, 200);
  const targetCentreId = centresRes.data.centres[0].centreId as string;

  // 3. DonationsFunction: pledge with attached photoKey
  const pledge = parseBody(
    await donationsHandler(
      buildV2Event({
        method: 'POST',
        path: '/api/donations',
        token: donorToken,
        body: {
          targetCentreId,
          itemName: 'Lambda Verified Wool Blankets',
          itemCategory: 'BLANKETS',
          size: 'UNIVERSAL',
          quantity: 12,
          fulfillmentMode: 'DROP_OFF',
          collectionZoneLabel: 'Bandra West',
          preferredDate: '2026-12-22',
          photoKeys: [objectKey],
        },
      })
    )
  );
  assert.equal(pledge.status, 201);

  // Unrelated shelter must be denied viewing donor photo (403); donor owner succeeds (200)
  const forbiddenPhoto = parseBody(
    await uploadsHandler(
      buildV2Event({
        method: 'GET',
        path: '/api/uploads/view',
        token: shelterToken,
        query: { key: objectKey },
      })
    )
  );
  assert.equal(forbiddenPhoto.status, 403);

  const ownerPhoto = parseBody(
    await uploadsHandler(
      buildV2Event({
        method: 'GET',
        path: '/api/uploads/view',
        token: donorToken,
        query: { key: objectKey },
      })
    )
  );
  assert.equal(ownerPhoto.status, 200);

  // 4. InventoryFunction
  const invMovements = parseBody(
    await inventoryHandler(
      buildV2Event({
        method: 'GET',
        path: '/api/inventory/movements',
        token: opsToken,
      })
    )
  );
  assert.equal(invMovements.status, 200);
  assert.ok(Array.isArray(invMovements.data.movements));

  // 5. ShelterRequestsFunction & AllocationsFunction
  const shelterReqs = parseBody(
    await shelterRequestsHandler(
      buildV2Event({
        method: 'GET',
        path: '/api/shelter-requests',
        token: shelterToken,
      })
    )
  );
  assert.equal(shelterReqs.status, 200);
  assert.ok(shelterReqs.data.requests.length > 0);

  const recs = parseBody(
    await allocationsHandler(
      buildV2Event({
        method: 'GET',
        path: '/api/allocations/recommendations',
        token: opsToken,
      })
    )
  );
  assert.equal(recs.status, 200);
  assert.ok(Array.isArray(recs.data.recommendations));

  // 6. TransfersFunction
  const transfersList = parseBody(
    await transfersHandler(
      buildV2Event({
        method: 'GET',
        path: '/api/transfers',
        token: opsToken,
      })
    )
  );
  assert.equal(transfersList.status, 200);
  assert.ok(Array.isArray(transfersList.data.transfers));

  // 7. VolunteerAndHandoverFunction
  const tasksRes = parseBody(
    await volunteerAndHandoverHandler(
      buildV2Event({
        method: 'GET',
        path: '/api/volunteer/tasks',
        token: opsToken,
      })
    )
  );
  assert.equal(tasksRes.status, 200);
  assert.ok(Array.isArray(tasksRes.data.tasks));

  // 8. AdminAndAuditFunction RBAC enforcement
  const nonAdminForbidden = parseBody(
    await adminAndAuditHandler(
      buildV2Event({
        method: 'GET',
        path: '/api/admin/audit',
        token: donorToken,
      })
    )
  );
  assert.equal(nonAdminForbidden.status, 403);

  const adminAudit = parseBody(
    await adminAndAuditHandler(
      buildV2Event({
        method: 'GET',
        path: '/api/admin/audit',
        token: adminToken,
      })
    )
  );
  assert.equal(adminAudit.status, 200);
  assert.ok(Array.isArray(adminAudit.data.events));
});
