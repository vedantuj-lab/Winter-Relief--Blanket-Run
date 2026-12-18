import { z } from 'zod';

export const userRoleSchema = z.enum([
  'DONOR',
  'SHELTER',
  'COLLECTION_MANAGER',
  'VOLUNTEER',
  'ORGANISATION_ADMIN',
  'NGO_ADMIN',
  'PLATFORM_ADMIN',
]);

export const publicRegisterRoleSchema = z.enum([
  'DONOR',
  'SHELTER',
  'COLLECTION_MANAGER',
  'VOLUNTEER',
  'ORGANISATION_ADMIN',
  'NGO_ADMIN',
]);

export const registerSchema = z.object({
  email: z.string().trim().email('Valid email address is required.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  phone: z.string().trim().max(30).optional(),
  role: publicRegisterRoleSchema,
  // Optional Shelter/NGO/Centre onboarding fields
  organisationName: z.string().trim().min(2).max(160).optional(),
  organisationType: z.enum(['NGO', 'SHELTER', 'COLLECTION_CENTRE', 'VOLUNTEER_ORG']).optional(),
  organisationCity: z.string().trim().max(80).optional(),
  organisationRegion: z.string().trim().max(80).optional(),
  organisationAddress: z.string().trim().max(240).optional(),
  verificationDocumentRef: z.string().trim().max(200).optional(),
  organisationId: z.string().trim().optional(),
  invitationCode: z.string().trim().optional(),
  // Volunteer fields
  serviceArea: z.string().trim().max(120).optional(),
  carryingCapacity: z.string().trim().max(120).optional(),
  preferredTasks: z.array(z.string().trim()).optional(),
  volunteerAvailable: z.boolean().optional(),
});

export const loginPortalRoleSchema = z.enum([
  'DONOR',
  'SHELTER',
  'OPERATIONS',
  'COLLECTION_MANAGER',
  'VOLUNTEER',
  'ORGANISATION_ADMIN',
  'NGO_ADMIN',
  'PLATFORM_ADMIN',
]);

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  selectedRole: loginPortalRoleSchema.optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10).optional(),
});

export const verifyEmailSchema = z.object({
  email: z.string().trim().email(),
  code: z.string().trim().min(4).max(12),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email(),
  code: z.string().trim().min(4).max(12),
  newPassword: z.string().min(8),
});

export const prepareUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(160).optional(),
  contentType: z.enum(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']),
  fileSizeBytes: z.number().int().min(1).max(5 * 1024 * 1024).optional(),
});

export const bootstrapAdminSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(120),
  password: z.string().min(10, 'Administrator password must be at least 10 characters.'),
  passcode: z.string().optional(),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  volunteerAvailable: z.boolean().optional(),
  serviceArea: z.string().trim().max(120).optional(),
  preferredTasks: z.array(z.string().trim()).optional(),
  maxActiveAssignments: z.number().int().min(1).max(10).optional(),
  carryingCapacity: z.string().trim().max(120).optional(),
});

export const createOrganisationSchema = z.object({
  name: z.string().trim().min(2).max(160),
  type: z.enum(['NGO', 'SHELTER', 'COLLECTION_CENTRE', 'VOLUNTEER_ORG']),
  description: z.string().trim().min(5).max(800),
  contactEmail: z.string().trim().email(),
  contactPhone: z.string().trim().min(5).max(30),
  address: z.string().trim().min(5).max(240),
  city: z.string().trim().min(2).max(80),
  region: z.string().trim().min(2).max(80),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  verificationDocumentRef: z.string().trim().max(240).optional(),
});

export const updateOrganisationSchema = z.object({
  description: z.string().trim().min(5).max(800).optional(),
  contactEmail: z.string().trim().email().optional(),
  contactPhone: z.string().trim().min(5).max(30).optional(),
  sharingVisibility: z.enum(['PRIVATE', 'APPROVED_PARTNERS', 'ALL_VERIFIED', 'ADMIN_ONLY']).optional(),
  approvedPartnerIds: z.array(z.string().trim()).optional(),
});

export const verifyOrganisationSchema = z.object({
  status: z.enum(['VERIFIED', 'REJECTED']),
  reason: z.string().trim().min(3).max(400).optional(),
});

export const addMemberSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(['SHELTER', 'COLLECTION_MANAGER', 'VOLUNTEER', 'ORGANISATION_ADMIN', 'NGO_ADMIN']),
});

export const createCentreSchema = z.object({
  organisationId: z.string().trim().min(3).optional(),
  name: z.string().trim().min(2).max(160),
  address: z.string().trim().min(5).max(240),
  city: z.string().trim().min(2).max(80),
  region: z.string().trim().min(2).max(80),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  contactPhone: z.string().trim().min(5).max(30),
  operatingHours: z.string().trim().min(3).max(120),
  capacityUnits: z.number().int().min(10).max(100000),
});

export const itemCategorySchema = z.enum([
  'BLANKETS',
  'JACKETS',
  'SWEATERS',
  'WINTER_CLOTHING',
  'WINTER_ESSENTIALS',
]);

export const sizeCategorySchema = z.enum(['UNIVERSAL', 'XS', 'S', 'M', 'L', 'XL', 'KIDS']);

export const createDonationSchema = z.object({
  targetCentreId: z.string().trim().min(3),
  itemName: z.string().trim().min(2).max(120),
  itemCategory: itemCategorySchema,
  size: sizeCategorySchema,
  quantity: z.number().int().min(1).max(50000),
  fulfillmentMode: z.enum(['PICKUP', 'DROP_OFF']),
  collectionZoneLabel: z.string().trim().min(2).max(120),
  privatePickupAddress: z.string().trim().max(240).optional(),
  preferredDate: z.string().trim().min(4).max(40),
  photoKeys: z.array(z.string().trim().max(240)).max(6).optional(),
  conditionNote: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(600).optional(),
});

export const receiveDonationSchema = z.object({
  receivedQuantity: z.number().int().min(0).max(50000),
  discrepancyNote: z.string().trim().max(400).optional(),
});

export const inspectDonationSchema = z.object({
  acceptedQuantity: z.number().int().min(0).max(50000),
  conditionalQuantity: z.number().int().min(0).max(50000).default(0),
  rejectedQuantity: z.number().int().min(0).max(50000),
  condition: z.enum(['READY', 'CONDITIONAL', 'REJECTED']),
  reason: z.string().trim().min(3).max(400),
  notes: z.string().trim().max(600).optional(),
  checklist: z.object({
    cleanliness: z.boolean(),
    dryness: z.boolean(),
    noStructuralDamage: z.boolean(),
    noTearsOrHoles: z.boolean().optional(),
    noVisibleContamination: z.boolean().optional(),
    zipperCondition: z.enum(['INTACT', 'DAMAGED', 'N/A']).optional(),
    buttonCondition: z.enum(['INTACT', 'MISSING', 'N/A']).optional(),
    sizeVerified: z.boolean(),
    generalUsability: z.boolean(),
  }),
});

export const createShelterRequestSchema = z.object({
  itemName: z.string().trim().min(2).max(120),
  itemCategory: itemCategorySchema,
  size: sizeCategorySchema,
  requiredQuantity: z.number().int().min(1).max(50000),
  urgency: z.enum(['CRITICAL', 'URGENT', 'HIGH', 'MEDIUM', 'NORMAL']),
  requiredByDate: z.string().trim().min(4).max(40),
  notes: z.string().trim().max(600).optional(),
});

export const updateShelterRequestSchema = z.object({
  requiredQuantity: z.number().int().min(0).max(50000).optional(),
  urgency: z.enum(['CRITICAL', 'URGENT', 'HIGH', 'MEDIUM', 'NORMAL']).optional(),
  requiredByDate: z.string().trim().min(4).max(40).optional(),
  status: z.enum(['OPEN', 'CANCELLED']).optional(),
  notes: z.string().trim().max(600).optional(),
});

export const createAllocationSchema = z.object({
  requestId: z.string().trim().min(3),
  lotId: z.string().trim().min(3),
  quantity: z.number().int().min(1).max(50000),
  wasOverride: z.boolean().default(false),
  overrideReason: z.string().trim().max(500).optional(),
  scheduledDate: z.string().trim().max(40).optional(),
  deliveryInstructions: z.string().trim().max(500).optional(),
  createDeliveryTask: z.boolean().default(true),
});

export const releaseAllocationSchema = z.object({
  quantity: z.number().int().min(1).max(50000).optional(),
  reason: z.string().trim().min(3).max(400),
});

export const approveRedistributionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().min(3).max(400),
});

export const createTransferSchema = z.object({
  sourceOrganisationId: z.string().trim().min(3),
  sourceLotId: z.string().trim().min(3),
  destinationCentreId: z.string().trim().min(3),
  requestedQuantity: z.number().int().min(1).max(50000),
});

export const approveTransferSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  approvedQuantity: z.number().int().min(0).max(50000).optional(),
  note: z.string().trim().max(400).optional(),
});

export const dispatchTransferSchema = z.object({
  dispatchedQuantity: z.number().int().min(1).max(50000),
  note: z.string().trim().max(400).optional(),
});

export const receiveTransferSchema = z.object({
  receivedQuantity: z.number().int().min(0).max(50000),
  condition: z.enum(['READY', 'CONDITIONAL', 'REJECTED']).default('READY'),
  notes: z.string().trim().max(400).optional(),
});

export const reconcileTransferSchema = z.object({
  resolutionNotes: z.string().trim().min(5).max(500),
  acceptedAdjustmentQuantity: z.number().int().min(0).max(50000).optional(),
});

export const volunteerDeclineSchema = z.object({
  reason: z.string().trim().min(3).max(400),
});

export const verifyHandoverSchema = z.object({
  taskId: z.string().trim().min(3),
  oneTimeCode: z.string().trim().min(4).max(32),
  actualQuantity: z.number().int().min(0).max(50000),
  deliveryNotes: z.string().trim().max(500).optional(),
});
