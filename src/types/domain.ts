export type UserRole =
  | 'DONOR'
  | 'SHELTER'
  | 'COLLECTION_MANAGER'
  | 'VOLUNTEER'
  | 'ORGANISATION_ADMIN'
  | 'NGO_ADMIN'
  | 'PLATFORM_ADMIN';

export type OrganisationType = 'NGO' | 'SHELTER' | 'COLLECTION_CENTRE' | 'VOLUNTEER_ORG';
export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';
export type SharingVisibility = 'PRIVATE' | 'APPROVED_PARTNERS' | 'ALL_VERIFIED' | 'ADMIN_ONLY';
export type ItemCategory = 'BLANKETS' | 'JACKETS' | 'SWEATERS' | 'WINTER_CLOTHING' | 'WINTER_ESSENTIALS';
export type SizeCategory = 'UNIVERSAL' | 'XS' | 'S' | 'M' | 'L' | 'XL' | 'KIDS';
export type RequestUrgency = 'CRITICAL' | 'URGENT' | 'HIGH' | 'MEDIUM' | 'NORMAL';
export type InspectionResult = 'READY' | 'CONDITIONAL' | 'REJECTED';

export interface AuthUser {
  userId: string;
  email: string;
  fullName: string;
  phone?: string;
  role: UserRole;
  organisationId?: string;
  centreId?: string;
  accountStatus: 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED';
  emailVerified: boolean;
  volunteerAvailable?: boolean;
  serviceArea?: string;
  preferredTasks?: string[];
  maxActiveAssignments?: number;
  carryingCapacity?: string;
  volunteerVerified?: boolean;
  createdAt: string;
  isDemoData?: boolean;
}

export interface Organisation {
  organisationId: string;
  name: string;
  type: OrganisationType;
  description: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  location: {
    lat: number;
    lng: number;
    city: string;
    region: string;
    publicLabel: string;
  };
  verificationStatus: VerificationStatus;
  sharingVisibility: SharingVisibility;
  approvedPartnerIds: string[];
  registrationDate: string;
  isDemoData?: boolean;
}

export interface CollectionCentre {
  centreId: string;
  organisationId: string;
  name: string;
  address: string;
  location: {
    lat: number;
    lng: number;
    city: string;
    region: string;
    publicLabel: string;
  };
  contactPhone: string;
  operatingHours: string;
  capacityUnits: number;
  verificationStatus: VerificationStatus;
  isDemoData?: boolean;
}

export interface DonationBatch {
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
  collectionZoneLabel: string;
  privatePickupAddress?: string;
  preferredDate: string;
  photoKeys: string[];
  conditionNote?: string;
  notes?: string;
  status: string;
  statusExplanation: string;
  discrepancyNote?: string;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface InventoryLot {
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
  status: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface InventoryMovement {
  movementId: string;
  lotId: string;
  organisationId: string;
  centreId: string;
  movementType: string;
  quantityDelta: number;
  referenceType: string;
  referenceId: string;
  actorUserId: string;
  notes: string;
  timestamp: string;
}

export interface ShelterRequest {
  requestId: string;
  shelterOrganisationId: string;
  shelterName: string;
  itemName: string;
  itemCategory: ItemCategory;
  size: SizeCategory;
  requiredQuantity: number;
  deliveredQuantity: number;
  reservedQuantity: number;
  remainingQuantity: number;
  urgency: RequestUrgency;
  requiredByDate: string;
  status: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface AllocationRecommendation {
  recommendationKey: string;
  rank: number;
  requestId: string;
  shelterOrganisationId: string;
  shelterName: string;
  lotId: string;
  sourceOrganisationId: string;
  sourceOrganisationName: string;
  sourceCentreId: string;
  sourceCentreName: string;
  itemName: string;
  itemCategory: ItemCategory;
  size: SizeCategory;
  urgency: RequestUrgency;
  waitingHours: number;
  requestCreatedAt: string;
  remainingRequirement: number;
  availableInventory: number;
  recommendedQuantity: number;
  explanation: string;
  factors: {
    verifiedShelter: boolean;
    urgencyTier: RequestUrgency;
    waitingSince: string;
    unmetRequirement: number;
    lotCondition: string;
    crossOrganisation: boolean;
  };
}

export interface Allocation {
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
  status: string;
  recommendationExplanation: string;
  wasOverride: boolean;
  overrideReason?: string;
  createdAt: string;
  isDemoData?: boolean;
}

export interface RedistributionRecommendation {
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
  status: 'RECOMMENDED' | 'APPROVED' | 'REJECTED' | 'EXECUTED';
  reviewNote?: string;
  createdAt: string;
}

export interface InterOrganisationTransfer {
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
  status: string;
  approvalNote?: string;
  receiptNotes?: string;
  createdAt: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface TransferDiscrepancy {
  discrepancyId: string;
  transferId?: string;
  handoverId?: string;
  sourceOrganisationId: string;
  receivingOrganisationId: string;
  expectedQuantity: number;
  actualQuantity: number;
  discrepancyQuantity: number;
  status: 'OPEN' | 'UNDER_INVESTIGATION' | 'RESOLVED';
  resolutionNotes?: string;
  createdAt: string;
}

export interface VolunteerTask {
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
  status: string;
  scheduledDate: string;
  deliveryInstructions?: string;
  assignmentHistory: Array<{
    volunteerUserId: string;
    volunteerName: string;
    action: string;
    reason?: string;
    timestamp: string;
  }>;
  createdAt: string;
  isDemoData?: boolean;
}

export interface NotificationItem {
  notificationId: string;
  eventType: string;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditEvent {
  auditId: string;
  actorUserId: string;
  actorRole: string;
  organisationId?: string;
  action: string;
  entityType: string;
  entityId: string;
  reason?: string;
  previousState?: Record<string, unknown>;
  newState?: Record<string, unknown>;
  timestamp: string;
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

export interface AwsServiceStatus {
  service: string;
  configured: boolean;
  mode: 'AWS_SDK_V3' | 'LOCAL_DEV_ADAPTER';
  details: string;
}
