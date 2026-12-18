import type { TransactionalStore } from '../repositories/store.ts';
import type {
  CollectionCentreRecord,
  OrganisationRecord,
  UserRecord,
} from '../models/types.ts';
import { ForbiddenError, NotFoundError, generateId, nowIso } from '../utils/errors.ts';
import { assertOrganisationOwnership, isOrgAdminRole } from '../policies/accessPolicies.ts';
import { appendAuditEvent, appendNotification } from './auditAndNotifications.ts';
import { hashPassword } from '../middleware/auth.ts';
import type { z } from 'zod';
import type {
  addMemberSchema,
  createCentreSchema,
  createOrganisationSchema,
  updateOrganisationSchema,
  verifyOrganisationSchema,
} from '../validators/schemas.ts';

export class OrganisationService {
  constructor(private readonly store: TransactionalStore) {}

  public async createOrganisation(
    actor: UserRecord,
    input: z.infer<typeof createOrganisationSchema>
  ): Promise<OrganisationRecord> {
    return this.store.runTransaction((state) => {
      const orgId = generateId('ORG');
      const ts = nowIso();
      const org: OrganisationRecord = {
        organisationId: orgId,
        name: input.name,
        type: input.type,
        description: input.description,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        address: input.address,
        location: {
          lat: input.lat ?? 28.6139 + (Math.random() - 0.5) * 0.08,
          lng: input.lng ?? 77.209 + (Math.random() - 0.5) * 0.08,
          city: input.city,
          region: input.region,
          publicLabel: `${input.city} · ${input.name}`,
        },
        verificationStatus: actor.role === 'PLATFORM_ADMIN' ? 'VERIFIED' : 'PENDING',
        verificationDocumentRef: input.verificationDocumentRef,
        adminUserId: actor.userId,
        sharingVisibility: 'ALL_VERIFIED',
        approvedPartnerIds: [],
        registrationDate: ts,
        verifiedAt: actor.role === 'PLATFORM_ADMIN' ? ts : undefined,
        verifiedBy: actor.role === 'PLATFORM_ADMIN' ? actor.userId : undefined,
        updatedAt: ts,
      };
      state.organisations[orgId] = org;

      const user = state.users[actor.userId];
      if (user && !user.organisationId) {
        user.organisationId = orgId;
        user.updatedAt = ts;
      }

      const memId = generateId('MEM');
      state.memberships[memId] = {
        membershipId: memId,
        organisationId: orgId,
        userId: actor.userId,
        role: actor.role,
        status: 'ACTIVE',
        joinedAt: ts,
      };

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: orgId,
        action: 'ORGANISATION_CREATED',
        entityType: 'ORGANISATION',
        entityId: orgId,
        newState: { name: org.name, type: org.type, verificationStatus: org.verificationStatus },
      });

      if (org.verificationStatus === 'PENDING') {
        appendNotification(state, {
          recipientRole: 'PLATFORM_ADMIN',
          eventType: 'ORGANISATION_VERIFICATION_PENDING',
          title: 'Organisation verification requested',
          message: `${org.name} (${org.type}) was registered and awaits verification.`,
          entityType: 'ORGANISATION',
          entityId: orgId,
        });
      }

      return org;
    });
  }

  public listOrganisations(viewer?: UserRecord) {
    return this.store.read((state) => {
      const all = Object.values(state.organisations);
      if (!viewer || viewer.role === 'DONOR') {
        return all.filter((o) => o.verificationStatus === 'VERIFIED');
      }
      if (viewer.role === 'PLATFORM_ADMIN') {
        return all;
      }
      return all.filter(
        (o) =>
          o.verificationStatus === 'VERIFIED' ||
          o.organisationId === viewer.organisationId
      );
    });
  }

  public getOrganisationById(organisationId: string, viewer: UserRecord) {
    return this.store.read((state) => {
      const org = state.organisations[organisationId];
      if (!org) throw new NotFoundError('Organisation not found.');
      if (
        viewer.role !== 'PLATFORM_ADMIN' &&
        org.verificationStatus !== 'VERIFIED' &&
        viewer.organisationId !== organisationId
      ) {
        throw new ForbiddenError('Organisation is not publicly visible before verification.');
      }
      const centres = Object.values(state.centres).filter(
        (c) => c.organisationId === organisationId
      );
      const members =
        viewer.role === 'PLATFORM_ADMIN' || viewer.organisationId === organisationId
          ? Object.values(state.memberships).filter(
              (m) => m.organisationId === organisationId
            )
          : [];
      return { organisation: org, centres, members };
    });
  }

  public async updateOrganisation(
    actor: UserRecord,
    organisationId: string,
    input: z.infer<typeof updateOrganisationSchema>
  ) {
    assertOrganisationOwnership(actor, organisationId);
    if (actor.role !== 'PLATFORM_ADMIN' && !isOrgAdminRole(actor.role) && actor.role !== 'SHELTER') {
      throw new ForbiddenError('Only Organisation Administrators may update organisation settings.');
    }

    return this.store.runTransaction((state) => {
      const org = state.organisations[organisationId];
      if (!org) throw new NotFoundError('Organisation not found.');
      const prev = {
        sharingVisibility: org.sharingVisibility,
        approvedPartnerIds: org.approvedPartnerIds,
      };
      if (input.description !== undefined) org.description = input.description;
      if (input.contactEmail !== undefined) org.contactEmail = input.contactEmail;
      if (input.contactPhone !== undefined) org.contactPhone = input.contactPhone;
      if (input.sharingVisibility !== undefined) org.sharingVisibility = input.sharingVisibility;
      if (input.approvedPartnerIds !== undefined) org.approvedPartnerIds = input.approvedPartnerIds;
      org.updatedAt = nowIso();

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId,
        action: 'ORGANISATION_UPDATED',
        entityType: 'ORGANISATION',
        entityId: organisationId,
        previousState: prev,
        newState: {
          sharingVisibility: org.sharingVisibility,
          approvedPartnerIds: org.approvedPartnerIds,
        },
      });
      return org;
    });
  }

  public async verifyOrganisation(
    actor: UserRecord,
    organisationId: string,
    input: z.infer<typeof verifyOrganisationSchema>
  ) {
    if (actor.role !== 'PLATFORM_ADMIN') {
      throw new ForbiddenError('Only Platform Administrators may verify or reject organisations.');
    }
    return this.store.runTransaction((state) => {
      const org = state.organisations[organisationId];
      if (!org) throw new NotFoundError('Organisation not found.');
      const prevStatus = org.verificationStatus;
      org.verificationStatus = input.status;
      org.verifiedAt = nowIso();
      org.verifiedBy = actor.userId;
      org.updatedAt = nowIso();

      // Verify centres belonging to this organisation if approved
      if (input.status === 'VERIFIED') {
        for (const centre of Object.values(state.centres)) {
          if (centre.organisationId === organisationId && centre.verificationStatus === 'PENDING') {
            centre.verificationStatus = 'VERIFIED';
            centre.updatedAt = nowIso();
          }
        }
      }

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId,
        action: input.status === 'VERIFIED' ? 'ORGANISATION_VERIFIED' : 'ORGANISATION_REJECTED',
        entityType: 'ORGANISATION',
        entityId: organisationId,
        previousState: { verificationStatus: prevStatus },
        newState: { verificationStatus: input.status },
        reason: input.reason,
      });

      appendNotification(state, {
        organisationId,
        eventType: `ORGANISATION_${input.status}`,
        title: `Organisation ${input.status.toLowerCase()}`,
        message: `${org.name} verification status updated to ${input.status}.`,
        entityType: 'ORGANISATION',
        entityId: organisationId,
      });

      return org;
    });
  }

  public async addMember(
    actor: UserRecord,
    organisationId: string,
    input: z.infer<typeof addMemberSchema>
  ) {
    assertOrganisationOwnership(actor, organisationId);
    if (actor.role !== 'PLATFORM_ADMIN' && !isOrgAdminRole(actor.role)) {
      throw new ForbiddenError('Only Organisation or Platform Administrators may invite members.');
    }

    return this.store.runTransaction((state) => {
      const org = state.organisations[organisationId];
      if (!org) throw new NotFoundError('Organisation not found.');
      const normalizedEmail = input.email.toLowerCase();
      let targetUser = Object.values(state.users).find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      const ts = nowIso();

      if (!targetUser) {
        const userId = generateId('USR');
        const tempPass = generateId('TMP');
        const { hash, salt } = hashPassword(tempPass);
        targetUser = {
          userId,
          email: normalizedEmail,
          fullName: input.fullName,
          role: input.role,
          organisationId,
          accountStatus: 'PENDING_VERIFICATION',
          emailVerified: false,
          passwordHash: hash,
          passwordSalt: salt,
          createdAt: ts,
          updatedAt: ts,
        };
        state.users[userId] = targetUser;
      } else {
        targetUser.organisationId = organisationId;
        targetUser.role = input.role;
        targetUser.updatedAt = ts;
      }

      const memId = generateId('MEM');
      const membership = {
        membershipId: memId,
        organisationId,
        userId: targetUser.userId,
        role: input.role,
        status: 'ACTIVE' as const,
        invitedBy: actor.userId,
        joinedAt: ts,
      };
      state.memberships[memId] = membership;

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId,
        action: 'ORGANISATION_MEMBER_ADDED',
        entityType: 'MEMBERSHIP',
        entityId: memId,
        newState: { userId: targetUser.userId, role: input.role },
      });

      return membership;
    });
  }

  public async createCentre(
    actor: UserRecord,
    input: z.infer<typeof createCentreSchema>
  ): Promise<CollectionCentreRecord> {
    if (
      actor.role !== 'PLATFORM_ADMIN' &&
      !isOrgAdminRole(actor.role) &&
      actor.role !== 'COLLECTION_MANAGER'
    ) {
      throw new ForbiddenError('Only Collection Managers or Administrators may create collection centres.');
    }

    const orgId = input.organisationId || actor.organisationId;
    if (!orgId) {
      throw new ForbiddenError('An organisation ID is required to create a collection centre.');
    }
    assertOrganisationOwnership(actor, orgId);

    return this.store.runTransaction((state) => {
      const org = state.organisations[orgId];
      if (!org) throw new NotFoundError('Organisation not found.');
      const centreId = generateId('CTR');
      const ts = nowIso();
      const centre: CollectionCentreRecord = {
        centreId,
        organisationId: orgId,
        name: input.name,
        address: input.address,
        location: {
          lat: input.lat ?? org.location.lat + (Math.random() - 0.5) * 0.03,
          lng: input.lng ?? org.location.lng + (Math.random() - 0.5) * 0.03,
          city: input.city,
          region: input.region,
          publicLabel: `${input.city} · ${input.name}`,
        },
        contactPhone: input.contactPhone,
        operatingHours: input.operatingHours,
        capacityUnits: input.capacityUnits,
        verificationStatus:
          actor.role === 'PLATFORM_ADMIN' || org.verificationStatus === 'VERIFIED'
            ? 'VERIFIED'
            : 'PENDING',
        managerUserId: actor.userId,
        createdAt: ts,
        updatedAt: ts,
      };
      state.centres[centreId] = centre;

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: orgId,
        action: 'COLLECTION_CENTRE_CREATED',
        entityType: 'COLLECTION_CENTRE',
        entityId: centreId,
        newState: { name: centre.name, city: input.city },
      });

      return centre;
    });
  }

  public listCentres() {
    return this.store.read((state) => Object.values(state.centres));
  }

  public getCentreById(centreId: string) {
    return this.store.read((state) => {
      const centre = state.centres[centreId];
      if (!centre) throw new NotFoundError('Collection centre not found.');
      return centre;
    });
  }
}
