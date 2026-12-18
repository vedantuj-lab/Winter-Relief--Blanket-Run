import test from 'node:test';
import assert from 'node:assert/strict';
import { TransactionalStore } from '../../backend/src/repositories/store.ts';
import { AuthService } from '../../backend/src/services/authService.ts';
import { OrganisationService } from '../../backend/src/services/organisationService.ts';
import { DonationService } from '../../backend/src/services/donationService.ts';
import { InventoryService } from '../../backend/src/services/inventoryService.ts';
import { ShelterRequestService } from '../../backend/src/services/shelterRequestService.ts';
import { NeedEquityEngine } from '../../backend/src/services/needEquityEngine.ts';
import { AllocationService } from '../../backend/src/services/allocationService.ts';
import { TransferService } from '../../backend/src/services/transferService.ts';
import { VolunteerAndHandoverService } from '../../backend/src/services/volunteerService.ts';
import { ForbiddenError } from '../../backend/src/utils/errors.ts';

async function setupVerifiedEcosystem() {
  const store = new TransactionalStore({ persistPath: null });
  const auth = new AuthService(store);
  const orgSvc = new OrganisationService(store);
  const donationSvc = new DonationService(store);
  const inventorySvc = new InventoryService(store);
  const requestSvc = new ShelterRequestService(store);
  const equityEngine = new NeedEquityEngine(store);
  const allocationSvc = new AllocationService(store);
  const transferSvc = new TransferService(store);
  const volunteerSvc = new VolunteerAndHandoverService(store);

  const adminRes = await auth.bootstrapPlatformAdmin({
    email: 'platform@winterrelief.test',
    fullName: 'Platform Admin',
    password: 'StrongAdminPassword#2026',
  });
  const platformAdmin = store.read((s) => s.users[adminRes.user.userId]);

  const regDonor = await auth.register({
    email: 'donor@winterrelief.test',
    password: 'Password#1234',
    fullName: 'Donor One',
    role: 'DONOR',
  });
  await auth.verifyEmail({ email: 'donor@winterrelief.test', code: regDonor.devVerificationCode! });
  const donor = store.read((s) => s.users[regDonor.user.userId]);

  const regOrgA = await auth.register({
    email: 'orgA@winterrelief.test',
    password: 'Password#1234',
    fullName: 'Org A Admin',
    role: 'ORGANISATION_ADMIN',
    organisationName: 'Northern Relief Trust',
    organisationType: 'NGO',
    organisationCity: 'New Delhi',
    organisationRegion: 'NCR',
    organisationAddress: 'Depot 1',
  });
  await auth.verifyEmail({ email: 'orgA@winterrelief.test', code: regOrgA.devVerificationCode! });
  const orgAAdmin = store.read((s) => s.users[regOrgA.user.userId]);
  await orgSvc.verifyOrganisation(platformAdmin, orgAAdmin.organisationId!, { status: 'VERIFIED' });
  const centreA = await orgSvc.createCentre(orgAAdmin, {
    organisationId: orgAAdmin.organisationId!,
    name: 'Centre A',
    address: 'Depot Road 1',
    city: 'New Delhi',
    region: 'NCR',
    contactPhone: '+91-11-1111-1111',
    operatingHours: '08:00 - 20:00',
    capacityUnits: 500,
  });

  const regOrgB = await auth.register({
    email: 'orgB@winterrelief.test',
    password: 'Password#1234',
    fullName: 'Org B Admin',
    role: 'ORGANISATION_ADMIN',
    organisationName: 'Yamuna Care Org',
    organisationType: 'NGO',
    organisationCity: 'New Delhi',
    organisationRegion: 'East NCR',
    organisationAddress: 'Depot 2',
  });
  await auth.verifyEmail({ email: 'orgB@winterrelief.test', code: regOrgB.devVerificationCode! });
  const orgBAdmin = store.read((s) => s.users[regOrgB.user.userId]);
  await orgSvc.verifyOrganisation(platformAdmin, orgBAdmin.organisationId!, { status: 'VERIFIED' });
  const centreB = await orgSvc.createCentre(orgBAdmin, {
    organisationId: orgBAdmin.organisationId!,
    name: 'Centre B',
    address: 'East Shed 2',
    city: 'New Delhi',
    region: 'East NCR',
    contactPhone: '+91-11-2222-2222',
    operatingHours: '08:00 - 20:00',
    capacityUnits: 500,
  });

  const regShelter1 = await auth.register({
    email: 'shelter1@winterrelief.test',
    password: 'Password#1234',
    fullName: 'Shelter One Manager',
    role: 'SHELTER',
    organisationName: 'Kashmere Shelter',
    organisationType: 'SHELTER',
    organisationCity: 'New Delhi',
    organisationRegion: 'North NCR',
    organisationAddress: 'Shelter Lane 1',
  });
  await auth.verifyEmail({ email: 'shelter1@winterrelief.test', code: regShelter1.devVerificationCode! });
  const shelter1User = store.read((s) => s.users[regShelter1.user.userId]);
  await orgSvc.verifyOrganisation(platformAdmin, shelter1User.organisationId!, { status: 'VERIFIED' });

  const regShelter2 = await auth.register({
    email: 'shelter2@winterrelief.test',
    password: 'Password#1234',
    fullName: 'Shelter Two Manager',
    role: 'SHELTER',
    organisationName: 'Nizamuddin Haven',
    organisationType: 'SHELTER',
    organisationCity: 'New Delhi',
    organisationRegion: 'South NCR',
    organisationAddress: 'Shelter Lane 2',
  });
  await auth.verifyEmail({ email: 'shelter2@winterrelief.test', code: regShelter2.devVerificationCode! });
  const shelter2User = store.read((s) => s.users[regShelter2.user.userId]);
  await orgSvc.verifyOrganisation(platformAdmin, shelter2User.organisationId!, { status: 'VERIFIED' });

  const regVol = await auth.register({
    email: 'vol@winterrelief.test',
    password: 'Password#1234',
    fullName: 'Kabir Volunteer',
    role: 'VOLUNTEER',
    volunteerAvailable: true,
    serviceArea: 'New Delhi',
    carryingCapacity: 'SUV 40 blankets',
  });
  await auth.verifyEmail({ email: 'vol@winterrelief.test', code: regVol.devVerificationCode! });
  const volunteer = store.read((s) => s.users[regVol.user.userId]);

  return {
    store,
    auth,
    orgSvc,
    donationSvc,
    inventorySvc,
    requestSvc,
    equityEngine,
    allocationSvc,
    transferSvc,
    volunteerSvc,
    platformAdmin,
    donor,
    orgAAdmin,
    orgBAdmin,
    centreA,
    centreB,
    shelter1User,
    shelter2User,
    volunteer,
  };
}

test('Test 1: Donation receiving and quality inspection split (20 pledged -> 18 received -> 15 accepted, 3 rejected)', async () => {
  const ctx = await setupVerifiedEcosystem();

  const donation = await ctx.donationSvc.createDonation(ctx.donor, {
    targetCentreId: ctx.centreA.centreId,
    itemName: 'Wool Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    quantity: 20,
    fulfillmentMode: 'DROP_OFF',
    collectionZoneLabel: 'Central Zone',
    preferredDate: '2026-12-20',
  });
  assert.equal(donation.status, 'PLEDGED');
  assert.equal(donation.receivedQuantity, 0);

  const received = await ctx.donationSvc.receiveDonation(ctx.orgAAdmin, donation.donationId, {
    receivedQuantity: 18,
  });
  assert.equal(received.status, 'RECEIVED');
  assert.equal(received.receivedQuantity, 18);

  const inspected = await ctx.donationSvc.inspectDonation(ctx.orgAAdmin, donation.donationId, {
    acceptedQuantity: 15,
    conditionalQuantity: 0,
    rejectedQuantity: 3,
    condition: 'READY',
    reason: '3 blankets had moisture stains and were quarantined.',
    checklist: {
      cleanliness: true,
      dryness: true,
      noStructuralDamage: true,
      sizeVerified: true,
      generalUsability: true,
    },
  });

  assert.equal(inspected.donation.status, 'PARTIALLY_ACCEPTED');
  assert.equal(inspected.donation.acceptedQuantity, 15);
  assert.equal(inspected.donation.rejectedQuantity, 3);
  assert.equal(inspected.inventoryLot?.availableQuantity, 15);

  // Verify rejected quarantine lot has 0 availableQuantity
  const allLots = ctx.store.read((s) => Object.values(s.inventoryLots));
  const readyLots = allLots.filter((l) => l.condition === 'READY');
  const rejectedLots = allLots.filter((l) => l.condition === 'REJECTED');
  assert.equal(readyLots.length, 1);
  assert.equal(readyLots[0].availableQuantity, 15);
  assert.equal(rejectedLots.length, 1);
  assert.equal(rejectedLots[0].availableQuantity, 0);
});

test('Test 3: Shelter requirement reduction triggers Change-Aware Redistribution and protects in-transit stock', async () => {
  const ctx = await setupVerifiedEcosystem();

  const donation = await ctx.donationSvc.createDonation(ctx.donor, {
    targetCentreId: ctx.centreA.centreId,
    itemName: 'Thermal Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    quantity: 30,
    fulfillmentMode: 'DROP_OFF',
    collectionZoneLabel: 'Central Zone',
    preferredDate: '2026-12-20',
  });
  await ctx.donationSvc.receiveDonation(ctx.orgAAdmin, donation.donationId, { receivedQuantity: 30 });
  const insp = await ctx.donationSvc.inspectDonation(ctx.orgAAdmin, donation.donationId, {
    acceptedQuantity: 30,
    conditionalQuantity: 0,
    rejectedQuantity: 0,
    condition: 'READY',
    reason: 'All blankets clean and dry.',
    checklist: { cleanliness: true, dryness: true, noStructuralDamage: true, sizeVerified: true, generalUsability: true },
  });
  const lotId = insp.inventoryLot!.lotId;

  const req1 = await ctx.requestSvc.createRequest(ctx.shelter1User, {
    itemName: 'Thermal Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    requiredQuantity: 25,
    urgency: 'URGENT',
    requiredByDate: '2026-12-21',
  });
  const req2 = await ctx.requestSvc.createRequest(ctx.shelter2User, {
    itemName: 'Thermal Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    requiredQuantity: 15,
    urgency: 'HIGH',
    requiredByDate: '2026-12-21',
  });

  // Reserve 10 units already in transit, and 15 units un-dispatched
  const allocInTransit = await ctx.allocationSvc.reserveAllocation(ctx.orgAAdmin, {
    requestId: req1.requestId,
    lotId,
    quantity: 10,
    wasOverride: false,
    createDeliveryTask: true,
  });
  await ctx.volunteerSvc.acceptTask(ctx.volunteer, allocInTransit.volunteerTask!.taskId);
  await ctx.volunteerSvc.updateTransitStage(ctx.volunteer, allocInTransit.volunteerTask!.taskId, 'PICKUP_CONFIRMED');

  const allocWaiting = await ctx.allocationSvc.reserveAllocation(ctx.orgAAdmin, {
    requestId: req1.requestId,
    lotId,
    quantity: 15,
    wasOverride: false,
    createDeliveryTask: true,
  });

  // Shelter 1 reduces requirement from 25 to 12 (so 13 units of un-dispatched stock become excess, while 10 in-transit remain protected)
  const updateRes = await ctx.requestSvc.updateRequest(ctx.shelter1User, req1.requestId, {
    requiredQuantity: 12,
  });

  assert.equal(updateRes.redistributionRecommendations.length, 1);
  const rec = updateRes.redistributionRecommendations[0];
  assert.equal(rec.sourceAllocationId, allocWaiting.allocation.allocationId);
  assert.equal(rec.protectedInTransitQuantity, 10);
  assert.equal(rec.excessQuantity, 13);
  assert.equal(rec.targetRequestId, req2.requestId);

  const execRes = await ctx.allocationSvc.approveRedistribution(ctx.platformAdmin, rec.recommendationId, {
    decision: 'APPROVED',
    reviewNote: 'Reallocate un-dispatched excess to Nizamuddin Haven.',
  });
  assert.equal(execRes.recommendation.status, 'EXECUTED');
  assert.equal(execRes.newAllocation?.quantity, 13);
  assert.equal(execRes.newAllocation?.shelterOrganisationId, ctx.shelter2User.organisationId);

  // Confirm in-transit allocation remained untouched
  const protectedAlloc = ctx.store.read((s) => s.allocations[allocInTransit.allocation.allocationId]);
  assert.equal(protectedAlloc.status, 'IN_TRANSIT');
  assert.equal(protectedAlloc.quantity, 10);
});

test('Test 4 & Test 5: Inter-organisation transfer lifecycle + discrepancy detection preserves originals & reconciles', async () => {
  const ctx = await setupVerifiedEcosystem();

  const donation = await ctx.donationSvc.createDonation(ctx.donor, {
    targetCentreId: ctx.centreA.centreId,
    itemName: 'Down Jackets',
    itemCategory: 'JACKETS',
    size: 'L',
    quantity: 35,
    fulfillmentMode: 'DROP_OFF',
    collectionZoneLabel: 'Central',
    preferredDate: '2026-12-20',
  });
  await ctx.donationSvc.receiveDonation(ctx.orgAAdmin, donation.donationId, { receivedQuantity: 35 });
  const insp = await ctx.donationSvc.inspectDonation(ctx.orgAAdmin, donation.donationId, {
    acceptedQuantity: 35,
    conditionalQuantity: 0,
    rejectedQuantity: 0,
    condition: 'READY',
    reason: 'Intact zippers and thermal lining.',
    checklist: { cleanliness: true, dryness: true, noStructuralDamage: true, sizeVerified: true, generalUsability: true },
  });

  // Org B requests 30 jackets from Org A
  const transfer = await ctx.transferSvc.requestTransfer(ctx.orgBAdmin, {
    sourceOrganisationId: ctx.orgAAdmin.organisationId!,
    sourceLotId: insp.inventoryLot!.lotId,
    destinationCentreId: ctx.centreB.centreId,
    requestedQuantity: 30,
  });
  assert.equal(transfer.status, 'REQUESTED');

  const approved = await ctx.transferSvc.approveTransfer(ctx.orgAAdmin, transfer.transferId, {
    decision: 'APPROVED',
    approvedQuantity: 30,
  });
  assert.equal(approved.status, 'RESERVED');

  const dispatched = await ctx.transferSvc.dispatchTransfer(ctx.orgAAdmin, transfer.transferId, {
    dispatchedQuantity: 30,
  });
  assert.equal(dispatched.status, 'DISPATCHED');

  // Test 5: Org B physically receives 28 instead of 30
  const receiveRes = await ctx.transferSvc.receiveTransfer(ctx.orgBAdmin, transfer.transferId, {
    receivedQuantity: 28,
    condition: 'READY',
    notes: '2 jackets missing from sealed crate.',
  });

  assert.equal(receiveRes.transfer.status, 'RECONCILIATION_REQUIRED');
  assert.equal(receiveRes.transfer.dispatchedQuantity, 30);
  assert.equal(receiveRes.transfer.receivedQuantity, 28);
  assert.equal(receiveRes.discrepancy?.discrepancyQuantity, 2);
  assert.equal(receiveRes.destinationLot?.availableQuantity, 28);

  // Reconcile and verify original dispatched & received remain preserved
  const reconciled = await ctx.transferSvc.reconcileTransfer(ctx.platformAdmin, transfer.transferId, {
    resolutionNotes: 'Confirmed 2 units lost in transit; ledger closed with discrepancy note.',
  });
  assert.equal(reconciled.transfer.status, 'COMPLETED');
  assert.equal(reconciled.transfer.dispatchedQuantity, 30);
  assert.equal(reconciled.transfer.receivedQuantity, 28);
  assert.equal(reconciled.discrepancy?.status, 'RESOLVED');
});

test('Test 6 & Test 7: Volunteer decline reopens task preserving history + one-time handover code verifies once', async () => {
  const ctx = await setupVerifiedEcosystem();

  const donation = await ctx.donationSvc.createDonation(ctx.donor, {
    targetCentreId: ctx.centreA.centreId,
    itemName: 'Wool Sweaters',
    itemCategory: 'SWEATERS',
    size: 'M',
    quantity: 12,
    fulfillmentMode: 'DROP_OFF',
    collectionZoneLabel: 'Central',
    preferredDate: '2026-12-20',
  });
  await ctx.donationSvc.receiveDonation(ctx.orgAAdmin, donation.donationId, { receivedQuantity: 12 });
  const insp = await ctx.donationSvc.inspectDonation(ctx.orgAAdmin, donation.donationId, {
    acceptedQuantity: 12,
    conditionalQuantity: 0,
    rejectedQuantity: 0,
    condition: 'READY',
    reason: 'Ready.',
    checklist: { cleanliness: true, dryness: true, noStructuralDamage: true, sizeVerified: true, generalUsability: true },
  });

  const req = await ctx.requestSvc.createRequest(ctx.shelter1User, {
    itemName: 'Wool Sweaters',
    itemCategory: 'SWEATERS',
    size: 'M',
    requiredQuantity: 12,
    urgency: 'URGENT',
    requiredByDate: '2026-12-21',
  });

  const alloc = await ctx.allocationSvc.reserveAllocation(ctx.orgAAdmin, {
    requestId: req.requestId,
    lotId: insp.inventoryLot!.lotId,
    quantity: 12,
    wasOverride: false,
    createDeliveryTask: true,
  });
  const taskId = alloc.volunteerTask!.taskId;

  // Accept then decline -> reopens task & preserves history
  await ctx.volunteerSvc.acceptTask(ctx.volunteer, taskId);
  const declined = await ctx.volunteerSvc.declineTask(ctx.volunteer, taskId, {
    reason: 'Vehicle unavailable for evening route.',
  });
  assert.equal(declined.status, 'AVAILABLE');
  assert.equal(declined.assignedVolunteerId, undefined);
  assert.equal(declined.assignmentHistory.length, 2);
  assert.equal(declined.assignmentHistory[1].action, 'DECLINED');

  // Re-accept and progress to transit
  await ctx.volunteerSvc.acceptTask(ctx.volunteer, taskId);
  await ctx.volunteerSvc.updateTransitStage(ctx.volunteer, taskId, 'PICKUP_CONFIRMED');
  await ctx.volunteerSvc.updateTransitStage(ctx.volunteer, taskId, 'IN_TRANSIT');

  // Shelter issues one-time handover code
  const issued = await ctx.volunteerSvc.issueHandoverCode(ctx.shelter1User, taskId);
  assert.ok(issued.oneTimeCode.length >= 6);

  // Test 7: Verify handover completes delivery
  const verified = await ctx.volunteerSvc.verifyHandover(ctx.shelter1User, {
    taskId,
    oneTimeCode: issued.oneTimeCode,
    actualQuantity: 12,
    deliveryNotes: 'Received intact at night shelter.',
  });
  assert.equal(verified.task.status, 'DELIVERED');
  assert.equal(verified.handover.actualQuantity, 12);

  // Reusing the same code must fail
  await assert.rejects(
    () =>
      ctx.volunteerSvc.verifyHandover(ctx.shelter1User, {
        taskId,
        oneTimeCode: issued.oneTimeCode,
        actualQuantity: 12,
      }),
    /already been used/i
  );
});

test('Test 8 & Test 9: RBAC & cross-organisation isolation enforcement', async () => {
  const ctx = await setupVerifiedEcosystem();

  const donation = await ctx.donationSvc.createDonation(ctx.donor, {
    targetCentreId: ctx.centreA.centreId,
    itemName: 'Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    quantity: 10,
    fulfillmentMode: 'DROP_OFF',
    collectionZoneLabel: 'Zone',
    preferredDate: '2026-12-20',
  });
  await ctx.donationSvc.receiveDonation(ctx.orgAAdmin, donation.donationId, { receivedQuantity: 10 });
  const insp = await ctx.donationSvc.inspectDonation(ctx.orgAAdmin, donation.donationId, {
    acceptedQuantity: 10,
    conditionalQuantity: 0,
    rejectedQuantity: 0,
    condition: 'READY',
    reason: 'Verified clean.',
    checklist: { cleanliness: true, dryness: true, noStructuralDamage: true, sizeVerified: true, generalUsability: true },
  });

  const req = await ctx.requestSvc.createRequest(ctx.shelter1User, {
    itemName: 'Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    requiredQuantity: 10,
    urgency: 'NORMAL',
    requiredByDate: '2026-12-22',
  });

  // Test 8: Volunteer cannot allocate or modify inventory/inspections
  await assert.rejects(
    () =>
      ctx.allocationSvc.reserveAllocation(ctx.volunteer, {
        requestId: req.requestId,
        lotId: insp.inventoryLot!.lotId,
        quantity: 5,
        wasOverride: false,
        createDeliveryTask: false,
      }),
    ForbiddenError
  );

  // Test 9: Organisation B Admin cannot allocate Organisation A's inventory lot
  await assert.rejects(
    () =>
      ctx.allocationSvc.reserveAllocation(ctx.orgBAdmin, {
        requestId: req.requestId,
        lotId: insp.inventoryLot!.lotId,
        quantity: 5,
        wasOverride: false,
        createDeliveryTask: false,
      }),
    ForbiddenError
  );
});

test('Test 10: Allocation priority override requires mandatory written reason and writes audit log', async () => {
  const ctx = await setupVerifiedEcosystem();

  const donation = await ctx.donationSvc.createDonation(ctx.donor, {
    targetCentreId: ctx.centreA.centreId,
    itemName: 'Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    quantity: 10,
    fulfillmentMode: 'DROP_OFF',
    collectionZoneLabel: 'Zone',
    preferredDate: '2026-12-20',
  });
  await ctx.donationSvc.receiveDonation(ctx.orgAAdmin, donation.donationId, { receivedQuantity: 10 });
  const insp = await ctx.donationSvc.inspectDonation(ctx.orgAAdmin, donation.donationId, {
    acceptedQuantity: 10,
    conditionalQuantity: 0,
    rejectedQuantity: 0,
    condition: 'READY',
    reason: 'Ready.',
    checklist: { cleanliness: true, dryness: true, noStructuralDamage: true, sizeVerified: true, generalUsability: true },
  });

  const reqNormal = await ctx.requestSvc.createRequest(ctx.shelter2User, {
    itemName: 'Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    requiredQuantity: 5,
    urgency: 'NORMAL',
    requiredByDate: '2026-12-25',
  });

  // Override without reason fails
  await assert.rejects(
    () =>
      ctx.allocationSvc.reserveAllocation(ctx.orgAAdmin, {
        requestId: reqNormal.requestId,
        lotId: insp.inventoryLot!.lotId,
        quantity: 5,
        wasOverride: true,
        overrideReason: '',
        createDeliveryTask: false,
      }),
    /mandatory written reason/i
  );

  // Override with written reason succeeds & records audit trail
  const reason = 'Local cold snap emergency road closure prevents reaching top ranked hub.';
  const res = await ctx.allocationSvc.reserveAllocation(ctx.orgAAdmin, {
    requestId: reqNormal.requestId,
    lotId: insp.inventoryLot!.lotId,
    quantity: 5,
    wasOverride: true,
    overrideReason: reason,
    createDeliveryTask: false,
  });

  assert.equal(res.allocation.wasOverride, true);
  assert.equal(res.allocation.overrideReason, reason);

  const overrideAudit = ctx.store.read((s) =>
    Object.values(s.auditEvents).find(
      (e) => e.entityId === res.allocation.allocationId && e.action === 'ALLOCATION_PRIORITY_OVERRIDDEN'
    )
  );
  assert.ok(overrideAudit);
  assert.equal(overrideAudit.actorUserId, ctx.orgAAdmin.userId);
  assert.equal(overrideAudit.reason, reason);
});
