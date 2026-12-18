import fs from 'node:fs';
import path from 'node:path';
import type {
  AllocationRecord,
  AuditEventRecord,
  CollectionCentreRecord,
  DonationBatchRecord,
  HandoverEventRecord,
  IdempotencyRecord,
  InspectionRecord,
  InterOrganisationTransferRecord,
  InventoryLotRecord,
  InventoryMovementRecord,
  NotificationRecord,
  OrganisationMembershipRecord,
  OrganisationRecord,
  RedistributionRecommendationRecord,
  ShelterRequestRecord,
  TransferDiscrepancyRecord,
  UserRecord,
  VolunteerTaskRecord,
} from '../models/types.ts';
import { DynamoDbRepository } from './dynamoRepository.ts';

export interface DatabaseState {
  users: Record<string, UserRecord>;
  organisations: Record<string, OrganisationRecord>;
  memberships: Record<string, OrganisationMembershipRecord>;
  centres: Record<string, CollectionCentreRecord>;
  donations: Record<string, DonationBatchRecord>;
  inspections: Record<string, InspectionRecord>;
  inventoryLots: Record<string, InventoryLotRecord>;
  inventoryMovements: Record<string, InventoryMovementRecord>;
  shelterRequests: Record<string, ShelterRequestRecord>;
  allocations: Record<string, AllocationRecord>;
  redistributions: Record<string, RedistributionRecommendationRecord>;
  volunteerTasks: Record<string, VolunteerTaskRecord>;
  handovers: Record<string, HandoverEventRecord>;
  transfers: Record<string, InterOrganisationTransferRecord>;
  discrepancies: Record<string, TransferDiscrepancyRecord>;
  auditEvents: Record<string, AuditEventRecord>;
  notifications: Record<string, NotificationRecord>;
  idempotency: Record<string, IdempotencyRecord>;
}

export function createEmptyDatabaseState(): DatabaseState {
  return {
    users: {},
    organisations: {},
    memberships: {},
    centres: {},
    donations: {},
    inspections: {},
    inventoryLots: {},
    inventoryMovements: {},
    shelterRequests: {},
    allocations: {},
    redistributions: {},
    volunteerTasks: {},
    handovers: {},
    transfers: {},
    discrepancies: {},
    auditEvents: {},
    notifications: {},
    idempotency: {},
  };
}

/**
 * Transactional repository store.
 * When Amazon DynamoDB is configured, syncs from DynamoDB tables and commits every
 * mutation atomically via `TransactWriteCommand` with optimistic concurrency locks.
 * When running locally without AWS credentials, uses atomic serialized JSON persistence.
 */
export class TransactionalStore {
  private state: DatabaseState;
  private readonly persistPath: string | null;
  private readonly dynamoRepo: DynamoDbRepository | null;
  private txChain: Promise<unknown> = Promise.resolve();
  private hydrated = false;

  constructor(options?: {
    persistPath?: string | null;
    initialState?: DatabaseState;
    dynamoRepo?: DynamoDbRepository | null;
  }) {
    this.persistPath = options?.persistPath ?? null;
    this.dynamoRepo =
      options?.dynamoRepo !== undefined
        ? options.dynamoRepo
        : this.persistPath !== null || process.env.AWS_LAMBDA_FUNCTION_NAME
        ? DynamoDbRepository.fromEnv()
        : null;

    if (options?.initialState) {
      this.state = structuredClone(options.initialState);
      this.hydrated = true;
    } else if (!this.dynamoRepo && this.persistPath && fs.existsSync(this.persistPath)) {
      try {
        const raw = fs.readFileSync(this.persistPath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<DatabaseState>;
        this.state = { ...createEmptyDatabaseState(), ...parsed };
      } catch {
        this.state = createEmptyDatabaseState();
      }
      this.hydrated = true;
    } else {
      this.state = createEmptyDatabaseState();
    }
  }

  public isUsingDynamoDb(): boolean {
    return Boolean(this.dynamoRepo);
  }

  public async ensureHydrated(forceReload = false): Promise<void> {
    if (!this.dynamoRepo) {
      this.hydrated = true;
      return;
    }
    if (this.hydrated && !forceReload && !process.env.AWS_LAMBDA_FUNCTION_NAME) {
      return;
    }
    const remoteState = await this.dynamoRepo.loadFullState();
    this.state = { ...createEmptyDatabaseState(), ...remoteState };
    this.hydrated = true;
  }

  public snapshot(): DatabaseState {
    return structuredClone(this.state);
  }

  public async replaceAll(nextState: DatabaseState): Promise<void> {
    const prevState = this.state;
    const cloned = structuredClone(nextState);
    if (this.dynamoRepo) {
      await this.dynamoRepo.commitDiff(prevState, cloned);
    }
    this.state = cloned;
    this.hydrated = true;
    this.flushSync();
  }

  private flushSync(): void {
    if (this.dynamoRepo || !this.persistPath) return;
    const dir = path.dirname(this.persistPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.persistPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.persistPath);
  }

  /**
   * Executes a read-check-write transaction atomically (serialized mutex + rollback on throw).
   * When DynamoDB is configured, refreshes state before critical mutations and commits via
   * DynamoDB TransactWriteCommand all-or-nothing guarantees.
   */
  public runTransaction<T>(work: (draft: DatabaseState) => T | Promise<T>): Promise<T> {
    const run = this.txChain.then(async () => {
      if (this.dynamoRepo) {
        await this.ensureHydrated(Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME));
      }
      const prevState = this.state;
      const workingCopy = structuredClone(prevState);
      const result = await work(workingCopy);
      if (this.dynamoRepo) {
        await this.dynamoRepo.commitDiff(prevState, workingCopy);
      }
      this.state = workingCopy;
      this.flushSync();
      return result;
    });
    // Ensure queue never poisons subsequent transactions on failure
    this.txChain = run.catch(() => undefined);
    return run;
  }

  public read<T>(selector: (state: DatabaseState) => T): T {
    return structuredClone(selector(this.state));
  }
}

const DEFAULT_DB_PATH = path.resolve(process.cwd(), '.data', 'winter-relief-db.json');

export const defaultStore = new TransactionalStore({
  persistPath: process.env.WINTER_RELIEF_MEMORY_ONLY === 'true' ? null : DEFAULT_DB_PATH,
});
