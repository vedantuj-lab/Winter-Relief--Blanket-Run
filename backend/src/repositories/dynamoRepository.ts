import {
  BatchWriteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import type { DatabaseState } from './store.ts';
import { getDynamoDocumentClient, readAwsConfig } from '../services/awsClients.ts';
import { ConflictError } from '../utils/errors.ts';

type CollectionKey = keyof DatabaseState;

export interface TableMapping {
  collection: CollectionKey;
  tableSuffix: string;
  primaryKey: string;
}

export const DYNAMO_TABLES: TableMapping[] = [
  { collection: 'users', tableSuffix: 'users', primaryKey: 'userId' },
  { collection: 'organisations', tableSuffix: 'organisations', primaryKey: 'organisationId' },
  { collection: 'memberships', tableSuffix: 'memberships', primaryKey: 'membershipId' },
  { collection: 'centres', tableSuffix: 'centres', primaryKey: 'centreId' },
  { collection: 'donations', tableSuffix: 'donations', primaryKey: 'donationId' },
  { collection: 'inspections', tableSuffix: 'inspections', primaryKey: 'inspectionId' },
  { collection: 'inventoryLots', tableSuffix: 'inventory-lots', primaryKey: 'lotId' },
  { collection: 'inventoryMovements', tableSuffix: 'inventory-movements', primaryKey: 'movementId' },
  { collection: 'shelterRequests', tableSuffix: 'shelter-requests', primaryKey: 'requestId' },
  { collection: 'allocations', tableSuffix: 'allocations', primaryKey: 'allocationId' },
  { collection: 'redistributions', tableSuffix: 'redistributions', primaryKey: 'recommendationId' },
  { collection: 'volunteerTasks', tableSuffix: 'volunteer-tasks', primaryKey: 'taskId' },
  { collection: 'handovers', tableSuffix: 'handover-events', primaryKey: 'handoverId' },
  { collection: 'transfers', tableSuffix: 'transfers', primaryKey: 'transferId' },
  { collection: 'discrepancies', tableSuffix: 'discrepancies', primaryKey: 'discrepancyId' },
  { collection: 'auditEvents', tableSuffix: 'audit-events', primaryKey: 'auditId' },
  { collection: 'notifications', tableSuffix: 'notifications', primaryKey: 'notificationId' },
  { collection: 'idempotency', tableSuffix: 'idempotency', primaryKey: 'idempotencyKey' },
];

export function resolveTableName(prefix: string, suffix: string): string {
  return `${prefix}-${suffix}`;
}

export type DynamoTransactOperation =
  | {
      Put: {
        TableName: string;
        Item: Record<string, unknown>;
        ConditionExpression?: string;
        ExpressionAttributeNames?: Record<string, string>;
        ExpressionAttributeValues?: Record<string, unknown>;
      };
    }
  | {
      Delete: {
        TableName: string;
        Key: Record<string, unknown>;
      };
    };

/**
 * Builds atomic DynamoDB TransactWriteItems entries for changed/deleted records
 * between `prevState` and `nextState`, attaching optimistic version checks and
 * non-negative stock conditions on InventoryLots and atomic key guards on Idempotency.
 */
export function buildTransactOperationsFromDiff(
  prevState: DatabaseState,
  nextState: DatabaseState,
  tablePrefix: string
): DynamoTransactOperation[] {
  const ops: DynamoTransactOperation[] = [];

  for (const mapping of DYNAMO_TABLES) {
    const prevMap = (prevState[mapping.collection] || {}) as unknown as Record<
      string,
      Record<string, unknown>
    >;
    const nextMap = (nextState[mapping.collection] || {}) as unknown as Record<
      string,
      Record<string, unknown>
    >;
    const tableName = resolveTableName(tablePrefix, mapping.tableSuffix);

    for (const [id, nextItem] of Object.entries(nextMap)) {
      const prevItem = prevMap[id];
      if (prevItem && JSON.stringify(prevItem) === JSON.stringify(nextItem)) {
        continue;
      }

      const itemToWrite: Record<string, unknown> = { ...nextItem };
      if (mapping.collection === 'idempotency' && typeof nextItem.expiresAt === 'string') {
        itemToWrite.expiresAtEpoch = Math.floor(new Date(nextItem.expiresAt).getTime() / 1000);
      }

      if (mapping.collection === 'inventoryLots') {
        const availableQty = Number(nextItem.availableQuantity ?? 0);
        if (availableQty < 0) {
          throw new ConflictError('Inventory cannot become negative.');
        }
        if (prevItem && typeof prevItem.version === 'number') {
          ops.push({
            Put: {
              TableName: tableName,
              Item: itemToWrite,
              ConditionExpression: '#ver = :expectedVersion AND #avail = :expectedPrevAvail',
              ExpressionAttributeNames: {
                '#ver': 'version',
                '#avail': 'availableQuantity',
              },
              ExpressionAttributeValues: {
                ':expectedVersion': prevItem.version,
                ':expectedPrevAvail': Number(prevItem.availableQuantity ?? 0),
              },
            },
          });
        } else {
          ops.push({
            Put: {
              TableName: tableName,
              Item: itemToWrite,
              ConditionExpression: `attribute_not_exists(${mapping.primaryKey})`,
            },
          });
        }
        continue;
      }

      if (mapping.collection === 'idempotency' && !prevItem) {
        ops.push({
          Put: {
            TableName: tableName,
            Item: itemToWrite,
            ConditionExpression: 'attribute_not_exists(idempotencyKey)',
          },
        });
        continue;
      }

      if (mapping.collection === 'shelterRequests' && prevItem && typeof prevItem.version === 'number') {
        ops.push({
          Put: {
            TableName: tableName,
            Item: itemToWrite,
            ConditionExpression: '#ver = :expectedVersion',
            ExpressionAttributeNames: { '#ver': 'version' },
            ExpressionAttributeValues: { ':expectedVersion': prevItem.version },
          },
        });
        continue;
      }

      ops.push({
        Put: {
          TableName: tableName,
          Item: itemToWrite,
        },
      });
    }

    for (const id of Object.keys(prevMap)) {
      if (!(id in nextMap)) {
        ops.push({
          Delete: {
            TableName: tableName,
            Key: { [mapping.primaryKey]: id },
          },
        });
      }
    }
  }

  return ops;
}

export class DynamoDbRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tablePrefix: string
  ) {}

  public static fromEnv(): DynamoDbRepository | null {
    const client = getDynamoDocumentClient();
    const cfg = readAwsConfig();
    if (!client || !cfg.tablePrefix) return null;
    return new DynamoDbRepository(client, cfg.tablePrefix);
  }

  public async scanCollection<T extends Record<string, unknown>>(
    suffix: string,
    primaryKey: string
  ): Promise<Record<string, T>> {
    const tableName = resolveTableName(this.tablePrefix, suffix);
    const out: Record<string, T> = {};
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const res = await this.client.send(
        new ScanCommand({
          TableName: tableName,
          ExclusiveStartKey: exclusiveStartKey,
        })
      );
      for (const item of (res.Items || []) as T[]) {
        const pk = String(item[primaryKey] || '');
        if (pk) out[pk] = item;
      }
      exclusiveStartKey = res.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (exclusiveStartKey);

    return out;
  }

  public async loadFullState(): Promise<Partial<DatabaseState>> {
    const entries = await Promise.all(
      DYNAMO_TABLES.map(async (t) => {
        const map = await this.scanCollection(t.tableSuffix, t.primaryKey);
        return [t.collection, map] as const;
      })
    );
    const result: Record<string, unknown> = {};
    for (const [col, map] of entries) {
      result[col] = map;
    }
    return result as Partial<DatabaseState>;
  }

  public async queryByIndex<T>(params: {
    tableSuffix: string;
    indexName: string;
    keyAttribute: string;
    keyValue: string;
  }): Promise<T[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: resolveTableName(this.tablePrefix, params.tableSuffix),
        IndexName: params.indexName,
        KeyConditionExpression: '#k = :val',
        ExpressionAttributeNames: { '#k': params.keyAttribute },
        ExpressionAttributeValues: { ':val': params.keyValue },
      })
    );
    return (res.Items || []) as T[];
  }

  public async getItem<T>(tableSuffix: string, key: Record<string, unknown>): Promise<T | null> {
    const res = await this.client.send(
      new GetCommand({
        TableName: resolveTableName(this.tablePrefix, tableSuffix),
        Key: key,
      })
    );
    return (res.Item as T | undefined) || null;
  }

  public async putItem(tableSuffix: string, item: Record<string, unknown>): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: resolveTableName(this.tablePrefix, tableSuffix),
        Item: item,
      })
    );
  }

  public async commitDiff(prevState: DatabaseState, nextState: DatabaseState): Promise<void> {
    const ops = buildTransactOperationsFromDiff(prevState, nextState, this.tablePrefix);
    if (ops.length === 0) return;

    // DynamoDB TransactWriteItems supports up to 100 operations per transaction.
    // Standard operational mutations are well under 15 items and commit in a single atomic TransactWrite.
    if (ops.length <= 100) {
      try {
        await this.client.send(
          new TransactWriteCommand({
            TransactItems: ops,
          })
        );
      } catch (err: unknown) {
        const errName = (err as { name?: string })?.name;
        if (errName === 'TransactionCanceledException') {
          throw new ConflictError(
            'Concurrent inventory or request modification detected in DynamoDB transaction. Please refresh and retry.'
          );
        }
        throw err;
      }
      return;
    }

    // Large seed/bulk replacement operations chunk cleanly with BatchWrite
    const byTable = new Map<string, Array<{ PutRequest?: { Item: Record<string, unknown> }; DeleteRequest?: { Key: Record<string, unknown> } }>>();
    for (const op of ops) {
      if ('Put' in op) {
        const arr = byTable.get(op.Put.TableName) || [];
        arr.push({ PutRequest: { Item: op.Put.Item } });
        byTable.set(op.Put.TableName, arr);
      } else {
        const arr = byTable.get(op.Delete.TableName) || [];
        arr.push({ DeleteRequest: { Key: op.Delete.Key } });
        byTable.set(op.Delete.TableName, arr);
      }
    }

    for (const [tableName, requests] of byTable.entries()) {
      for (let i = 0; i < requests.length; i += 25) {
        const chunk = requests.slice(i, i + 25);
        await this.client.send(
          new BatchWriteCommand({
            RequestItems: {
              [tableName]: chunk,
            },
          })
        );
      }
    }
  }
}
