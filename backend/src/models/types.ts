export type UserRole =
  | 'DONOR'
  | 'SHELTER'
  | 'COLLECTION_MANAGER'
  | 'VOLUNTEER'
  | 'ORGANISATION_ADMIN'
  | 'NGO_ADMIN'
  | 'PLATFORM_ADMIN';

export type AccountStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED';

export type OrganisationType = 'NGO' | 'SHELTER' | 'COLLECTION_CENTRE' | 'VOLUNTEER_ORG';

export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export type SharingVisibility =
  | 'PRIVATE'
  | 'APPROVED_PARTNERS'
  | 'ALL_VERIFIED'
  | 'ADMIN_ONLY';

export type ItemCategory =
  | 'BLANKETS'
  | 'JACKETS'
  | 'SWEATERS'
  | 'WINTER_CLOTHING'
  | 'WINTER_ESSENTIALS';

export type SizeCategory = 'UNIVERSAL' | 'XS' | 'S' | 'M' | 'L' | 'XL' | 'KIDS';

export type DonationStatus =
  | 'PLEDGED'
  | 'SCHEDULED'
  | 'RECEIVED'
  | 'UNDER_INSPECTION'
  | 'ACCEPTED'
  | 'PARTIALLY_ACCEPTED'
  | 'REJECTED'
  | 'ALLOCATED'
  | 'DISPATCHED'
  | 'DELIVERED';

export type InspectionResult = 'READY' | 'CONDITIONAL' | 'REJECTED';

export type RequestUrgency = 'CRITICAL' | 'URGENT' | 'HIGH' | 'MEDIUM' | 'NORMAL';

export type RequestStatus =
  | 'OPEN'
  | 'PARTIALLY_ALLOCATED'
  | 'ALLOCATED'
  | 'FULFILLED'
  | 'CANCELLED';

export type AllocationStatus =
  | 'RESERVED'
  | 'PICKUP_SCHEDULED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'RELEASED'
  | 'DISCREPANCY';

export type RedistributionStatus = 'RECOMMENDED' | 'APPROVED' | 'REJECTED' | 'EXECUTED';

export type TransferStatus =
  | 'REQUESTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'RESERVED'
  | 'DISPATCHED'
  | 'RECEIVED'
  | 'RECONCILIATION_REQUIRED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export type VolunteerTaskStatus =
  | 'CREATED'
  | 'AVAILABLE'
  | 'ACCEPTED'
  | 'PICKUP_CONFIRMED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'DISCREPANCY'
  | 'CANCELLED';

export interface GeoCoordinates {
  lat: number;
  lng: number;
  city: string;
  region: string;
  publicLabel: string;
}

export interface UserRecord {
  userId: string;
  cognitoSub?: string;
  email: string;
  fullName: string;
  phone?: string;
  role: UserRole;
  organisationId?: string;
  centreId?: string;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  verificationCodeHash?: string;
  resetCodeHash?: string;
  resetCodeExpiresAt?: string;
  passwordHash: string;
  passwordSalt: string;
  // Volunteer fields
  volunteerAvailable?: boolean;
  serviceArea?: string;
  preferredTasks?: string[];
  maxActiveAssignments?: number;
  carryingCapacity?: string;
  volunteerVerified?: boolean;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface OrganisationRecord {
  organisationId: string;
  name: string;
  type: OrganisationType;
  description: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  location: GeoCoordinates;
  verificationStatus: VerificationStatus;
  verificationDocumentRef?: string;
  adminUserId: string;
  sharingVisibility: SharingVisibility;
  approvedPartnerIds: string[];
  registrationDate: string;
  verifiedAt?: string;
  verifiedBy?: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface OrganisationMembershipRecord {
  membershipId: string;
  organisationId: string;
  userId: string;
  role: UserRole;
  status: 'INVITED' | 'ACTIVE' | 'REVOKED';
  invitedBy?: string;
  joinedAt: string;
  isDemoData?: boolean;
}

export interface CollectionCentreRecord {
  centreId: string;
  organisationId: string;
  name: string;
  address: string;
  location: GeoCoordinates;
  contactPhone: string;
  operatingHours: string;
  capacityUnits: number;
  verificationStatus: VerificationStatus;
  managerUserId?: string;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface DonationBatchRecord {
  donationId: string;
  donorUserId: string;
  donorDisplayName: string;
  targetCentreId: string;
  targetOrganisationId: string;
  itemName: string;
  itemCategory: ItemCategory;
  size: SizeCategory;
  pledgedQuantity: number;
  receivedQuantity: number;
  acceptedQuantity: number;
  rejectedQuantity: number;
  fulfillmentMode: 'PICKUP' | 'DROP_OFF';
  collectionZoneLabel: string; // Public-safe area label, never private donor street address
  privatePickupAddress?: string; // Only accessible to authorised collection/volunteer staff
  preferredDate: string;
  photoKeys: string[];
  conditionNote?: string;
  notes?: string;
  status: DonationStatus;
  statusExplanation: string;
  discrepancyNote?: string;
  receivedByUserId?: string;
  receivedAt?: string;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface InspectionChecklist {
  cleanliness: boolean;
  dryness: boolean;
  noStructuralDamage: boolean;
  noTearsOrHoles?: boolean;
  noVisibleContamination?: boolean;
  zipperCondition?: 'INTACT' | 'DAMAGED' | 'N/A';
  buttonCondition?: 'INTACT' | 'MISSING' | 'N/A';
  sizeVerified: boolean;
  generalUsability: boolean;
}

export interface InspectionRecord {
  inspectionId: string;
  donationId: string;
  centreId: string;
  organisationId: string;
  inspectorUserId: string;
  inspectorName: string;
  inspectionTimestamp: string;
  receivedQuantity: number;
  acceptedQuantity: number;
  conditionalQuantity: number;
  rejectedQuantity: number;
  condition: InspectionResult;
  checklist: InspectionChecklist;
  reason: string;
  notes?: string;
  createdAt: string;
  isDemoData?: boolean;
}

export interface InventoryLotRecord {
  lotId: string;
  itemName: string;
  itemCategory: ItemCategory;
  size: SizeCategory;
  centreId: string;
  organisationId: string;
  sourceDonationId: string;
  condition: InspectionResult;
  receivedQuantity: number;
  acceptedQuantity: number;
  rejectedQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  dispatchedQuantity: number;
  deliveredQuantity: number;
  status: 'AVAILABLE' | 'LOW_STOCK' | 'DEPLETED' | 'CONDITIONAL_HOLD' | 'REJECTED_QUARANTINE';
  version: number; // Optimistic concurrency lock
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface InventoryMovementRecord {
  movementId: string;
  lotId: string;
  organisationId: string;
  centreId: string;
  movementType:
    | 'RECEIVED'
    | 'INSPECTED_ACCEPTED'
    | 'INSPECTED_CONDITIONAL'
    | 'INSPECTED_REJECTED'
    | 'RESERVED'
    | 'RELEASED'
    | 'DISPATCHED'
    | 'DELIVERED'
    | 'TRANSFER_OUT'
    | 'TRANSFER_IN'
    | 'ADJUSTED';
  quantityDelta: number;
  referenceType: 'DONATION' | 'INSPECTION' | 'ALLOCATION' | 'REDISTRIBUTION' | 'TRANSFER' | 'HANDOVER';
  referenceId: string;
  actorUserId: string;
  notes: string;
  timestamp: string;
  isDemoData?: boolean;
}

export interface ShelterRequestRecord {
  requestId: string;
  shelterOrganisationId: string;
  shelterName: string;
  createdByUserId: string;
  itemName: string;
  itemCategory: ItemCategory;
  size: SizeCategory;
  requiredQuantity: number;
  deliveredQuantity: number;
  reservedQuantity: number;
  remainingQuantity: number;
  urgency: RequestUrgency;
  requiredByDate: string;
  status: RequestStatus;
  notes?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface AllocationRecord {
  allocationId: string;
  requestId: string;
  shelterOrganisationId: string;
  shelterName: string;
  lotId: string;
  sourceOrganisationId: string;
  sourceCentreId: string;
  itemName: string;
  itemCategory: ItemCategory;
  size: SizeCategory;
  quantity: number;
  status: AllocationStatus;
  recommendationExplanation: string;
  wasOverride: boolean;
  overrideReason?: string;
  approvedByUserId: string;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface RedistributionRecommendationRecord {
  recommendationId: string;
  sourceRequestId: string;
  sourceAllocationId: string;
  sourceShelterId: string;
  sourceShelterName: string;
  targetRequestId: string;
  targetShelterId: string;
  targetShelterName: string;
  lotId: string;
  itemCategory: ItemCategory;
  size: SizeCategory;
  excessQuantity: number;
  protectedInTransitQuantity: number;
  recommendedQuantity: number;
  reasoning: string;
  status: RedistributionStatus;
  reviewedByUserId?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface VolunteerTaskAssignmentEvent {
  volunteerUserId: string;
  volunteerName: string;
  action: 'ASSIGNED' | 'ACCEPTED' | 'DECLINED' | 'PICKUP_CONFIRMED' | 'IN_TRANSIT' | 'DELIVERED';
  reason?: string;
  timestamp: string;
}

export interface VolunteerTaskRecord {
  taskId: string;
  allocationId: string;
  requestId: string;
  lotId: string;
  sourceCentreId: string;
  sourceLocationLabel: string;
  destinationShelterId: string;
  destinationLocationLabel: string;
  itemName: string;
  itemCategory: ItemCategory;
  size: SizeCategory;
  expectedQuantity: number;
  assignedVolunteerId?: string;
  assignedVolunteerName?: string;
  serviceArea: string;
  requiredCapability: string;
  status: VolunteerTaskStatus;
  scheduledDate: string;
  deliveryInstructions?: string;
  handoverCodeHash?: string; // Never exposed in plaintext to logs or API responses
  handoverCodeExpiresAt?: string;
  handoverCodeUsedAt?: string;
  assignmentHistory: VolunteerTaskAssignmentEvent[];
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface HandoverEventRecord {
  handoverId: string;
  taskId: string;
  allocationId: string;
  requestId: string;
  lotId: string;
  expectedQuantity: number;
  actualQuantity: number;
  discrepancyQuantity: number;
  confirmedByUserId: string;
  confirmedByName: string;
  deliveryNotes?: string;
  discrepancyCreated: boolean;
  timestamp: string;
  isDemoData?: boolean;
}

export interface InterOrganisationTransferRecord {
  transferId: string;
  sourceOrganisationId: string;
  sourceOrganisationName: string;
  receivingOrganisationId: string;
  receivingOrganisationName: string;
  sourceCentreId: string;
  destinationCentreId: string;
  sourceLotId: string;
  itemCategory: ItemCategory;
  size: SizeCategory;
  requestedQuantity: number;
  approvedQuantity: number;
  dispatchedQuantity: number;
  receivedQuantity: number;
  status: TransferStatus;
  requestedByUserId: string;
  approvedByUserId?: string;
  approvalNote?: string;
  dispatchedByUserId?: string;
  dispatchedAt?: string;
  receivedByUserId?: string;
  receivedAt?: string;
  conditionOnReceipt?: InspectionResult;
  receiptNotes?: string;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface TransferDiscrepancyRecord {
  discrepancyId: string;
  transferId?: string;
  handoverId?: string;
  sourceOrganisationId: string;
  receivingOrganisationId: string;
  expectedQuantity: number;
  actualQuantity: number;
  discrepancyQuantity: number;
  status: 'OPEN' | 'UNDER_INVESTIGATION' | 'RESOLVED';
  reportedByUserId: string;
  resolvedByUserId?: string;
  resolutionNotes?: string;
  createdAt: string;
  resolvedAt?: string;
  isDemoData?: boolean;
}

export interface AuditEventRecord {
  auditId: string;
  actorUserId: string;
  actorRole: UserRole | 'SYSTEM';
  organisationId?: string;
  action: string;
  entityType: string;
  entityId: string;
  previousState?: Record<string, unknown>;
  newState?: Record<string, unknown>;
  reason?: string;
  timestamp: string;
  isDemoData?: boolean;
}

export interface NotificationRecord {
  notificationId: string;
  recipientUserId?: string;
  recipientRole?: UserRole;
  organisationId?: string;
  eventType: string;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  readByUserIds: string[];
  createdAt: string;
  isDemoData?: boolean;
}

export interface IdempotencyRecord {
  idempotencyKey: string;
  operation: string;
  statusCode: number;
  responseBody: unknown;
  createdAt: string;
  expiresAt: string;
}

export interface OperationalLocation {
  locationId: string;
  kind: 'SHELTER' | 'COLLECTION_CENTRE' | 'NGO' | 'PICKUP_POINT' | 'DELIVERY_POINT';
  name: string;
  organisationId: string;
  organisationName: string;
  verificationStatus: VerificationStatus;
  lat: number;
  lng: number;
  city: string;
  region: string;
  addressLabel: string;
  availableUnits?: number;
  openNeedUnits?: number;
  activeTasks?: number;
  isDemoData?: boolean;
}

export interface AwsServiceIntegrationStatus {
  service: string;
  configured: boolean;
  mode: 'AWS_SDK_V3' | 'LOCAL_DEV_ADAPTER';
  details: string;
}
