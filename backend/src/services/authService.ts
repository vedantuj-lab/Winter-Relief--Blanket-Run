import type { TransactionalStore } from '../repositories/store.ts';
import type { UserRecord, UserRole } from '../models/types.ts';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
  generateEmailVerificationCode,
  generateId,
  hashSha256,
  nowIso,
} from '../utils/errors.ts';
import {
  hashPassword,
  sanitizeUserForClient,
  signRefreshToken,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../middleware/auth.ts';
import { appendAuditEvent, appendNotification } from './auditAndNotifications.ts';
import { cognitoProvider } from './cognitoProvider.ts';
import { logAuthFailure } from '../utils/logger.ts';
import type { z } from 'zod';
import type {
  bootstrapAdminSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '../validators/schemas.ts';

export function isDemoEnvironmentEnabled(): boolean {
  if (process.env.DEMO_MODE === 'false' || process.env.DISABLE_DEMO_MODE === 'true') {
    return false;
  }
  if (process.env.NODE_ENV === 'production') {
    return process.env.DEMO_MODE === 'true';
  }
  return true;
}

export class AuthService {
  constructor(private readonly store: TransactionalStore) {}

  public isPlatformAdminClaimRequired(): boolean {
    const admins = this.store.read((state) =>
      Object.values(state.users).filter((u) => u.role === 'PLATFORM_ADMIN')
    );
    return admins.length === 0;
  }

  public async bootstrapPlatformAdmin(input: z.infer<typeof bootstrapAdminSchema>) {
    const configuredPasscode = process.env.PLATFORM_ADMIN_PASSCODE?.trim();
    if (configuredPasscode && input.passcode !== configuredPasscode) {
      logAuthFailure('Invalid platform administrator bootstrap passcode attempt');
      throw new ForbiddenError('Invalid platform administrator bootstrap passcode.');
    }

    const normalizedEmail = input.email.toLowerCase();

    const created = await this.store.runTransaction(async (state) => {
      const existingAdmins = Object.values(state.users).filter(
        (u) => u.role === 'PLATFORM_ADMIN'
      );
      if (existingAdmins.length > 0 && !configuredPasscode) {
        throw new ForbiddenError(
          'Platform administrator has already been claimed. Public admin creation is locked.'
        );
      }
      const duplicate = Object.values(state.users).find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      if (duplicate) {
        throw new ConflictError('An account with this email already exists.');
      }

      if (cognitoProvider.isEnabled()) {
        await cognitoProvider.ensureProvisionedUser({
          email: normalizedEmail,
          password: input.password,
          fullName: input.fullName,
          role: 'PLATFORM_ADMIN',
        });
      }

      const userId = generateId('USR');
      const { hash, salt } = hashPassword(input.password);
      const ts = nowIso();
      const user: UserRecord = {
        userId,
        email: normalizedEmail,
        fullName: input.fullName,
        role: 'PLATFORM_ADMIN',
        accountStatus: 'ACTIVE',
        emailVerified: true,
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: ts,
        updatedAt: ts,
      };
      state.users[userId] = user;

      appendAuditEvent(state, {
        actorUserId: userId,
        actorRole: 'PLATFORM_ADMIN',
        action: 'PLATFORM_ADMIN_BOOTSTRAPPED',
        entityType: 'USER',
        entityId: userId,
        newState: { email: normalizedEmail, role: 'PLATFORM_ADMIN' },
      });

      return user;
    });

    if (cognitoProvider.isEnabled()) {
      const tokens = await cognitoProvider.authenticateWithPassword(normalizedEmail, input.password);
      return {
        user: sanitizeUserForClient(created),
        token: tokens.idToken,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      };
    }

    const token = signSessionToken(created);
    const refreshToken = signRefreshToken(created);
    return { user: sanitizeUserForClient(created), token, refreshToken };
  }

  public async register(input: z.infer<typeof registerSchema>) {
    const normalizedEmail = input.email.toLowerCase();
    const cognitoEnabled = cognitoProvider.isEnabled();

    return this.store.runTransaction(async (state) => {
      const existing = Object.values(state.users).find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      if (existing) {
        throw new ConflictError('An account with this email already exists.');
      }

      let linkedOrgId = input.organisationId;
      let linkedCentreId: string | undefined;
      const ts = nowIso();

      if (input.role === 'ORGANISATION_ADMIN' || input.role === 'NGO_ADMIN') {
        if (linkedOrgId) {
          const targetOrg = state.organisations[linkedOrgId];
          if (!targetOrg) {
            throw new NotFoundError('Referenced organisation not found.');
          }
          const invited = Object.values(state.memberships).find(
            (m) =>
              m.organisationId === linkedOrgId &&
              m.status === 'INVITED' &&
              (m.role === 'ORGANISATION_ADMIN' || m.role === 'NGO_ADMIN')
          );
          if (!invited && !input.invitationCode) {
            throw new ForbiddenError(
              'Organisation Administrator registration for an existing organisation requires an invitation.'
            );
          }
        } else if (!input.organisationName) {
          throw new ValidationError(
            'Organisation Administrators must either provide an existing Organisation ID with invitation or register a new organisation.'
          );
        }
      }

      const userId = generateId('USR');
      const { hash, salt } = hashPassword(input.password);
      const verificationCode = generateEmailVerificationCode();

      if (
        (input.role === 'SHELTER' ||
          input.role === 'COLLECTION_MANAGER' ||
          input.role === 'ORGANISATION_ADMIN' ||
          input.role === 'NGO_ADMIN') &&
        !linkedOrgId &&
        input.organisationName
      ) {
        const orgId = generateId('ORG');
        const orgType =
          input.organisationType ||
          (input.role === 'SHELTER'
            ? 'SHELTER'
            : input.role === 'COLLECTION_MANAGER'
            ? 'COLLECTION_CENTRE'
            : 'NGO');

        state.organisations[orgId] = {
          organisationId: orgId,
          name: input.organisationName,
          type: orgType,
          description: `${input.organisationName} winter relief partner.`,
          contactEmail: normalizedEmail,
          contactPhone: input.phone || 'Not provided',
          address: input.organisationAddress || 'Address pending verification',
          location: {
            lat: 19.076 + (Math.random() - 0.5) * 0.08,
            lng: 72.8777 + (Math.random() - 0.5) * 0.08,
            city: input.organisationCity || 'Mumbai',
            region: input.organisationRegion || 'Maharashtra',
            publicLabel: `${input.organisationCity || 'Mumbai'} Operations Hub`,
          },
          verificationStatus: 'PENDING',
          verificationDocumentRef: input.verificationDocumentRef,
          adminUserId: userId,
          sharingVisibility: 'ALL_VERIFIED',
          approvedPartnerIds: [],
          registrationDate: ts,
          updatedAt: ts,
        };
        linkedOrgId = orgId;

        if (orgType === 'COLLECTION_CENTRE' || input.role === 'COLLECTION_MANAGER') {
          const centreId = generateId('CTR');
          state.centres[centreId] = {
            centreId,
            organisationId: orgId,
            name: `${input.organisationName} Main Hub`,
            address: input.organisationAddress || 'Address pending verification',
            location: state.organisations[orgId].location,
            contactPhone: input.phone || 'Pending',
            operatingHours: '08:00 - 20:00 Daily',
            capacityUnits: 500,
            verificationStatus: 'PENDING',
            managerUserId: userId,
            createdAt: ts,
            updatedAt: ts,
          };
          linkedCentreId = centreId;
        }

        appendNotification(state, {
          recipientRole: 'PLATFORM_ADMIN',
          eventType: 'ORGANISATION_VERIFICATION_PENDING',
          title: 'New organisation awaiting verification',
          message: `${input.organisationName} (${orgType}) registered and requires verification review.`,
          entityType: 'ORGANISATION',
          entityId: orgId,
        });
      }

      let cognitoSub: string | undefined;
      if (cognitoEnabled) {
        const res = await cognitoProvider.signUp({
          email: normalizedEmail,
          password: input.password,
          fullName: input.fullName,
          role: input.role,
          organisationId: linkedOrgId,
        });
        cognitoSub = res.userSub;
      }

      if (linkedOrgId) {
        const memId = generateId('MEM');
        state.memberships[memId] = {
          membershipId: memId,
          organisationId: linkedOrgId,
          userId,
          role: input.role,
          status: 'ACTIVE',
          joinedAt: ts,
        };
      }

      const user: UserRecord = {
        userId,
        cognitoSub,
        email: normalizedEmail,
        fullName: input.fullName,
        phone: input.phone,
        role: input.role,
        organisationId: linkedOrgId,
        centreId: linkedCentreId,
        accountStatus: 'PENDING_VERIFICATION',
        emailVerified: false,
        verificationCodeHash: cognitoEnabled ? undefined : hashSha256(verificationCode),
        passwordHash: hash,
        passwordSalt: salt,
        volunteerAvailable: input.role === 'VOLUNTEER' ? Boolean(input.volunteerAvailable) : undefined,
        serviceArea: input.role === 'VOLUNTEER' ? input.serviceArea || 'Mumbai Metropolitan' : undefined,
        preferredTasks:
          input.role === 'VOLUNTEER' ? input.preferredTasks || ['PICKUP', 'SHELTER_DELIVERY'] : undefined,
        maxActiveAssignments: input.role === 'VOLUNTEER' ? 3 : undefined,
        carryingCapacity:
          input.role === 'VOLUNTEER' ? input.carryingCapacity || 'Up to 30 blankets / hatchback' : undefined,
        volunteerVerified: input.role === 'VOLUNTEER' ? true : undefined,
        createdAt: ts,
        updatedAt: ts,
      };
      state.users[userId] = user;

      appendAuditEvent(state, {
        actorUserId: userId,
        actorRole: input.role,
        organisationId: linkedOrgId,
        action: 'USER_REGISTERED',
        entityType: 'USER',
        entityId: userId,
        newState: {
          role: input.role,
          email: normalizedEmail,
          organisationId: linkedOrgId,
          authProvider: cognitoEnabled ? 'AMAZON_COGNITO' : 'LOCAL_DEV_ADAPTER',
        },
      });

      return {
        user: sanitizeUserForClient(user),
        verificationRequired: true,
        devVerificationCode: cognitoEnabled ? undefined : verificationCode,
        message: cognitoEnabled
          ? 'Registration successful. Check your email for your Amazon Cognito verification code.'
          : 'Registration successful. Enter the 6-digit verification code below to activate your account.',
      };
    });
  }

  public async verifyEmail(input: z.infer<typeof verifyEmailSchema>) {
    const normalizedEmail = input.email.toLowerCase();
    const cognitoEnabled = cognitoProvider.isEnabled();

    if (cognitoEnabled) {
      await cognitoProvider.confirmSignUp(normalizedEmail, input.code.trim());
    }

    return this.store.runTransaction((state) => {
      const user = Object.values(state.users).find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      if (!user) {
        throw new NotFoundError('Account not found for that email.');
      }
      if (user.emailVerified) {
        const token = cognitoEnabled ? '' : signSessionToken(user);
        return { user: sanitizeUserForClient(user), token };
      }
      if (!cognitoEnabled) {
        if (!user.verificationCodeHash || user.verificationCodeHash !== hashSha256(input.code.trim())) {
          throw new ValidationError('Invalid email verification code.');
        }
      }
      user.emailVerified = true;
      user.accountStatus = 'ACTIVE';
      user.verificationCodeHash = undefined;
      user.updatedAt = nowIso();

      appendAuditEvent(state, {
        actorUserId: user.userId,
        actorRole: user.role,
        organisationId: user.organisationId,
        action: 'EMAIL_VERIFIED',
        entityType: 'USER',
        entityId: user.userId,
      });

      const token = cognitoEnabled ? '' : signSessionToken(user);
      const refreshToken = cognitoEnabled ? undefined : signRefreshToken(user);
      return {
        user: sanitizeUserForClient(user),
        token,
        refreshToken,
        verificationCompleted: true,
        requiresLogin: cognitoEnabled,
      };
    });
  }

  public async login(input: z.infer<typeof loginSchema>) {
    await this.store.ensureHydrated();
    const normalizedEmail = input.email.toLowerCase();
    const user = this.store.read((state) =>
      Object.values(state.users).find((u) => u.email.toLowerCase() === normalizedEmail)
    );

    if (!user) {
      logAuthFailure('Login failed: user not found', { emailDomain: normalizedEmail.split('@')[1] });
      throw new UnauthorizedError('Invalid email or password.');
    }
    if (user.isDemoData && !isDemoEnvironmentEnabled()) {
      logAuthFailure('Blocked demo account login in production mode', { actorUserId: user.userId });
      throw new ForbiddenError('Demo accounts are disabled in production environments.');
    }
    if (user.accountStatus === 'SUSPENDED') {
      logAuthFailure('Blocked suspended account login', { actorUserId: user.userId });
      throw new ForbiddenError('This account has been suspended.');
    }
    if (!user.emailVerified || user.accountStatus === 'PENDING_VERIFICATION') {
      throw new ForbiddenError('Please verify your email address before signing in.');
    }

    // Never trust selectedRole from frontend: verify against authoritative backend role
    if (input.selectedRole) {
      const roleAllowedForPortal =
        input.selectedRole === 'OPERATIONS'
          ? user.role === 'COLLECTION_MANAGER' ||
            user.role === 'ORGANISATION_ADMIN' ||
            user.role === 'NGO_ADMIN'
          : input.selectedRole === 'ORGANISATION_ADMIN' || input.selectedRole === 'NGO_ADMIN'
          ? user.role === 'ORGANISATION_ADMIN' || user.role === 'NGO_ADMIN'
          : input.selectedRole === user.role;

      if (!roleAllowedForPortal) {
        logAuthFailure('Role mismatch rejected on login', {
          actorUserId: user.userId,
          actualRole: user.role,
          selectedRole: input.selectedRole,
        });
        throw new ForbiddenError(
          `Role mismatch: this account belongs to ${user.role}, not ${input.selectedRole}. Please sign in through your assigned role portal.`
        );
      }
    }

    if (cognitoProvider.isEnabled()) {
      try {
        const tokens = await cognitoProvider.authenticateWithPassword(
          normalizedEmail,
          input.password
        );
        return {
          user: sanitizeUserForClient(user),
          token: tokens.idToken,
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          actualRole: user.role,
          authProvider: 'AMAZON_COGNITO' as const,
        };
      } catch (err) {
        logAuthFailure('Amazon Cognito authentication failed', {
          actorUserId: user.userId,
          reason: err instanceof Error ? err.message : 'Unknown error',
        });
        throw new UnauthorizedError('Invalid email or password.');
      }
    }

    if (!verifyPassword(input.password, user.passwordHash, user.passwordSalt)) {
      logAuthFailure('Invalid password on local auth login', { actorUserId: user.userId });
      throw new UnauthorizedError('Invalid email or password.');
    }

    const token = signSessionToken(user);
    const refreshToken = signRefreshToken(user);
    return {
      user: sanitizeUserForClient(user),
      token,
      refreshToken,
      actualRole: user.role,
      authProvider: 'LOCAL_DEV_ADAPTER' as const,
    };
  }

  public async refreshSession(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedError('Refresh token is missing.');
    }

    if (cognitoProvider.isEnabled() && !refreshToken.includes('.')) {
      const tokens = await cognitoProvider.refreshTokens(refreshToken);
      return {
        token: tokens.idToken,
        accessToken: tokens.accessToken,
        authProvider: 'AMAZON_COGNITO' as const,
      };
    }

    const payload = verifySessionToken(refreshToken, 'refresh');
    await this.store.ensureHydrated();
    const user = this.store.read((state) => state.users[payload.userId]);
    if (!user || user.accountStatus !== 'ACTIVE' || !user.emailVerified) {
      throw new UnauthorizedError('Account is no longer active.');
    }
    return {
      token: signSessionToken(user),
      refreshToken: signRefreshToken(user),
      user: sanitizeUserForClient(user),
      authProvider: 'LOCAL_DEV_ADAPTER' as const,
    };
  }

  public async logout(accessToken?: string) {
    if (cognitoProvider.isEnabled() && accessToken && accessToken.split('.').length === 3) {
      await cognitoProvider.signOut(accessToken);
    }
    return { loggedOut: true };
  }

  public async forgotPassword(input: z.infer<typeof forgotPasswordSchema>) {
    const normalizedEmail = input.email.toLowerCase();
    if (cognitoProvider.isEnabled()) {
      await cognitoProvider.initiateForgotPassword(normalizedEmail).catch(() => undefined);
      return {
        message: 'If an account matches that email, a password reset code has been issued.',
      };
    }

    return this.store.runTransaction((state) => {
      const user = Object.values(state.users).find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      if (!user) {
        return {
          message: 'If an account matches that email, a password reset code has been issued.',
        };
      }
      const code = generateEmailVerificationCode();
      user.resetCodeHash = hashSha256(code);
      user.resetCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      user.updatedAt = nowIso();

      return {
        message: 'If an account matches that email, a password reset code has been issued.',
        devResetCode: code,
      };
    });
  }

  public async resetPassword(input: z.infer<typeof resetPasswordSchema>) {
    const normalizedEmail = input.email.toLowerCase();
    const cognitoEnabled = cognitoProvider.isEnabled();

    if (cognitoEnabled) {
      await cognitoProvider.confirmForgotPassword(
        normalizedEmail,
        input.code.trim(),
        input.newPassword
      );
    }

    return this.store.runTransaction((state) => {
      const user = Object.values(state.users).find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      if (!user) {
        if (cognitoEnabled) {
          return { message: 'Password updated successfully. You may now sign in.' };
        }
        throw new ValidationError('Invalid or expired password reset request.');
      }

      if (!cognitoEnabled) {
        if (!user.resetCodeHash || !user.resetCodeExpiresAt) {
          throw new ValidationError('Invalid or expired password reset request.');
        }
        if (new Date(user.resetCodeExpiresAt).getTime() < Date.now()) {
          throw new ValidationError('Reset code has expired. Please request a new one.');
        }
        if (user.resetCodeHash !== hashSha256(input.code.trim())) {
          throw new ValidationError('Invalid password reset code.');
        }
      }

      const { hash, salt } = hashPassword(input.newPassword);
      user.passwordHash = hash;
      user.passwordSalt = salt;
      user.resetCodeHash = undefined;
      user.resetCodeExpiresAt = undefined;
      user.updatedAt = nowIso();

      appendAuditEvent(state, {
        actorUserId: user.userId,
        actorRole: user.role,
        action: 'PASSWORD_RESET',
        entityType: 'USER',
        entityId: user.userId,
      });

      return { message: 'Password updated successfully. You may now sign in.' };
    });
  }

  public async updateProfile(userId: string, input: z.infer<typeof updateProfileSchema>) {
    return this.store.runTransaction((state) => {
      const user = state.users[userId];
      if (!user) throw new NotFoundError('User not found.');
      if (input.fullName !== undefined) user.fullName = input.fullName;
      if (input.phone !== undefined) user.phone = input.phone;
      if (user.role === 'VOLUNTEER') {
        if (input.volunteerAvailable !== undefined) user.volunteerAvailable = input.volunteerAvailable;
        if (input.serviceArea !== undefined) user.serviceArea = input.serviceArea;
        if (input.preferredTasks !== undefined) user.preferredTasks = input.preferredTasks;
        if (input.maxActiveAssignments !== undefined)
          user.maxActiveAssignments = input.maxActiveAssignments;
        if (input.carryingCapacity !== undefined) user.carryingCapacity = input.carryingCapacity;
      }
      user.updatedAt = nowIso();
      return sanitizeUserForClient(user);
    });
  }

  public getMe(userId: string) {
    return this.store.read((state) => {
      const user = state.users[userId];
      if (!user) throw new NotFoundError('User not found.');
      const organisation = user.organisationId ? state.organisations[user.organisationId] : undefined;
      return {
        user: sanitizeUserForClient(user),
        organisation,
      };
    });
  }

  public listUsersForAdmin(actorRole: UserRole) {
    if (actorRole !== 'PLATFORM_ADMIN') {
      throw new ForbiddenError('Only Platform Administrators may list all platform users.');
    }
    return this.store.read((state) =>
      Object.values(state.users).map((u) => sanitizeUserForClient(u))
    );
  }
}
