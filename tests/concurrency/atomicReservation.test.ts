import test from 'node:test';
import assert from 'node:assert/strict';
import { TransactionalStore } from '../../backend/src/repositories/store.ts';
import { AuthService } from '../../backend/src/services/authService.ts';
import { OrganisationService } from '../../backend/src/services/organisationService.ts';
import { DonationService } from '../../backend/src/services/donationService.ts';
import { ShelterRequestService } from '../../backend/src/services/shelterRequestService.ts';
import { AllocationService } from '../../backend/src/services/allocationService.ts';

test('Test 2: Concurrent reservation race condition prevents overselling and negative stock (10 available, two simultaneous requests for 7)', async () => {
  const store = new TransactionalStore({ persistPath: null });
  const auth = new AuthService(store);
  const orgSvc = new OrganisationService(store);
  const donationSvc = new DonationService(store);
  const requestSvc = new ShelterRequestService(store);
  const allocationSvc = new AllocationService(store);

  const adminRes = await auth.bootstrapPlatformAdmin({
    email: 'admin@concurrent.test',
    fullName: 'Admin',
    password: 'StrongPassword#2026',
  });
  const platformAdmin = store.read((s) => s.users[adminRes.user.userId]);

  const regDonor = await auth.register({
    email: 'donor@concurrent.test',
    password: 'Password#1234',
    fullName: 'Donor',
    role: 'DONOR',
  });
  await auth.verifyEmail({ email: 'donor@concurrent.test', code: regDonor.devVerificationCode! });
  const donor = store.read((s) => s.users[regDonor.user.userId]);

  const regOrg = await auth.register({
    email: 'ngo@concurrent.test',
    password: 'Password#1234',
    fullName: 'NGO Admin',
    role: 'ORGANISATION_ADMIN',
    organisationName: 'Concurrent Relief NGO',
    organisationType: 'NGO',
    organisationCity: 'New Delhi',
    organisationRegion: 'NCR',
    organisationAddress: 'Depot 1',
  });
  await auth.verifyEmail({ email: 'ngo@concurrent.test', code: regOrg.devVerificationCode! });
  const orgAdmin = store.read((s) => s.users[regOrg.user.userId]);
  await orgSvc.verifyOrganisation(platformAdmin, orgAdmin.organisationId!, { status: 'VERIFIED' });
  const centre = await orgSvc.createCentre(orgAdmin, {
    organisationId: orgAdmin.organisationId!,
    name: 'Concurrent Hub',
    address: 'Hub 1',
    city: 'New Delhi',
    region: 'NCR',
    contactPhone: '+91-11-9999-9999',
    operatingHours: '08:00-20:00',
    capacityUnits: 200,
  });

  const regShelter1 = await auth.register({
    email: 's1@concurrent.test',
    password: 'Password#1234',
    fullName: 'Shelter 1',
    role: 'SHELTER',
    organisationName: 'Shelter Alpha',
    organisationType: 'SHELTER',
  });
  await auth.verifyEmail({ email: 's1@concurrent.test', code: regShelter1.devVerificationCode! });
  const shelter1 = store.read((s) => s.users[regShelter1.user.userId]);
  await orgSvc.verifyOrganisation(platformAdmin, shelter1.organisationId!, { status: 'VERIFIED' });

  const regShelter2 = await auth.register({
    email: 's2@concurrent.test',
    password: 'Password#1234',
    fullName: 'Shelter 2',
    role: 'SHELTER',
    organisationName: 'Shelter Beta',
    organisationType: 'SHELTER',
  });
  await auth.verifyEmail({ email: 's2@concurrent.test', code: regShelter2.devVerificationCode! });
  const shelter2 = store.read((s) => s.users[regShelter2.user.userId]);
  await orgSvc.verifyOrganisation(platformAdmin, shelter2.organisationId!, { status: 'VERIFIED' });

  const don = await donationSvc.createDonation(donor, {
    targetCentreId: centre.centreId,
    itemName: 'Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    quantity: 10,
    fulfillmentMode: 'DROP_OFF',
    collectionZoneLabel: 'Zone',
    preferredDate: '2026-12-20',
  });
  await donationSvc.receiveDonation(orgAdmin, don.donationId, { receivedQuantity: 10 });
  const insp = await donationSvc.inspectDonation(orgAdmin, don.donationId, {
    acceptedQuantity: 10,
    conditionalQuantity: 0,
    rejectedQuantity: 0,
    condition: 'READY',
    reason: 'Ready.',
    checklist: { cleanliness: true, dryness: true, noStructuralDamage: true, sizeVerified: true, generalUsability: true },
  });
  const lotId = insp.inventoryLot!.lotId;

  const req1 = await requestSvc.createRequest(shelter1, {
    itemName: 'Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    requiredQuantity: 7,
    urgency: 'URGENT',
    requiredByDate: '2026-12-21',
  });
  const req2 = await requestSvc.createRequest(shelter2, {
    itemName: 'Blankets',
    itemCategory: 'BLANKETS',
    size: 'UNIVERSAL',
    requiredQuantity: 7,
    urgency: 'URGENT',
    requiredByDate: '2026-12-21',
  });

  // Fire two simultaneous reservations for 7 units each when only 10 exist
  const results = await Promise.allSettled([
    allocationSvc.reserveAllocation(
      orgAdmin,
      { requestId: req1.requestId, lotId, quantity: 7, wasOverride: false, createDeliveryTask: false },
      'idem-race-1'
    ),
    allocationSvc.reserveAllocation(
      orgAdmin,
      { requestId: req2.requestId, lotId, quantity: 7, wasOverride: false, createDeliveryTask: false },
      'idem-race-2'
    ),
  ]);

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');

  assert.equal(fulfilled.length, 1, 'Exactly one concurrent reservation should succeed');
  assert.equal(rejected.length, 1, 'Second concurrent reservation must fail with conflict');

  const finalLot = store.read((s) => s.inventoryLots[lotId]);
  assert.equal(finalLot.availableQuantity, 3);
  assert.equal(finalLot.reservedQuantity, 7);
  assert.ok(finalLot.availableQuantity >= 0, 'Inventory must never become negative');

  // Verify idempotency key replay returns same allocation without double-deducting
  const replay = await allocationSvc.reserveAllocation(
    orgAdmin,
    { requestId: req1.requestId, lotId, quantity: 7, wasOverride: false, createDeliveryTask: false },
    'idem-race-1'
  );
  assert.equal(replay.idempotentReplay, true);
  assert.equal(store.read((s) => s.inventoryLots[lotId].availableQuantity), 3);
});
