import crypto from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import type { AwsServiceIntegrationStatus } from '../models/types.ts';
import { ValidationError } from '../utils/errors.ts';

export const ALLOWED_UPLOAD_MIME_TYPES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface AwsConfigSummary {
  region: string;
  tablePrefix: string;
  userPoolId: string;
  clientId: string;
  s3BucketName: string;
  snsTopicArn: string;
  hasCredentials: boolean;
}

export function readAwsConfig(): AwsConfigSummary {
  const region = process.env.AWS_REGION || '';
  const hasCredentials = Boolean(
    region &&
      (process.env.AWS_ACCESS_KEY_ID ||
        process.env.AWS_WEB_IDENTITY_TOKEN_FILE ||
        process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI ||
        process.env.AWS_LAMBDA_FUNCTION_NAME)
  );

  return {
    region,
    tablePrefix: process.env.DYNAMODB_TABLE_PREFIX || 'winter-relief-prod',
    userPoolId: process.env.COGNITO_USER_POOL_ID || '',
    clientId: process.env.COGNITO_CLIENT_ID || '',
    s3BucketName: process.env.S3_BUCKET_NAME || '',
    snsTopicArn: process.env.SNS_TOPIC_ARN || '',
    hasCredentials,
  };
}

export function isDynamoDbConfigured(): boolean {
  const cfg = readAwsConfig();
  return Boolean(cfg.hasCredentials && cfg.region && cfg.tablePrefix);
}

export function isCognitoConfigured(): boolean {
  const cfg = readAwsConfig();
  return Boolean(cfg.region && cfg.userPoolId && cfg.clientId);
}

export function getDynamoDocumentClient(): DynamoDBDocumentClient | null {
  const cfg = readAwsConfig();
  if (!cfg.hasCredentials || !cfg.region) return null;
  const client = new DynamoDBClient({ region: cfg.region });
  return DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });
}

export function getCognitoClient(): CognitoIdentityProviderClient | null {
  const cfg = readAwsConfig();
  if (!cfg.region || !cfg.userPoolId || !cfg.clientId) return null;
  return new CognitoIdentityProviderClient({ region: cfg.region });
}

export function getS3Client(): S3Client | null {
  const cfg = readAwsConfig();
  if (!cfg.hasCredentials || !cfg.region || !cfg.s3BucketName) return null;
  return new S3Client({ region: cfg.region });
}

export function getSnsClient(): SNSClient | null {
  const cfg = readAwsConfig();
  if (!cfg.hasCredentials || !cfg.region || !cfg.snsTopicArn) return null;
  return new SNSClient({ region: cfg.region });
}

export async function publishSnsNotification(
  subject: string,
  message: string
): Promise<{
  deliveredViaAws: boolean;
  messageId?: string;
}> {
  const cfg = readAwsConfig();
  const sns = getSnsClient();
  if (!sns || !cfg.snsTopicArn) {
    return { deliveredViaAws: false };
  }
  const result = await sns.send(
    new PublishCommand({
      TopicArn: cfg.snsTopicArn,
      Subject: subject.slice(0, 100),
      Message: message,
    })
  );
  return { deliveredViaAws: true, messageId: result.MessageId };
}

/**
 * Validates file type & file size and generates a non-PII S3 object key.
 * Never embeds donor email, name, or user ID in the object key.
 */
export function buildSafeDonationObjectKey(contentType: string, fileSizeBytes?: number): {
  objectKey: string;
  normalizedContentType: string;
} {
  const normalized = contentType.trim().toLowerCase();
  const ext = ALLOWED_UPLOAD_MIME_TYPES.get(normalized);
  if (!ext) {
    throw new ValidationError(
      'Unsupported file type. Only JPEG, PNG, and WEBP photographs are allowed.'
    );
  }
  if (fileSizeBytes !== undefined) {
    if (!Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
      throw new ValidationError('File size must be greater than 0 bytes.');
    }
    if (fileSizeBytes > MAX_UPLOAD_SIZE_BYTES) {
      throw new ValidationError('Photograph exceeds the 5 MB upload size limit.');
    }
  }

  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const uuid = crypto.randomUUID();
  return {
    objectKey: `donations/${yyyy}/${mm}/${uuid}.${ext}`,
    normalizedContentType: normalized === 'image/jpg' ? 'image/jpeg' : normalized,
  };
}

export async function prepareUploadDescriptor(params: {
  contentType: string;
  fileSizeBytes?: number;
}): Promise<{
  mode: 'AWS_S3' | 'LOCAL_DEV_ADAPTER';
  objectKey: string;
  uploadUrl?: string;
  expiresInSeconds: number;
  maxSizeBytes: number;
  configured: boolean;
  note: string;
}> {
  const { objectKey, normalizedContentType } = buildSafeDonationObjectKey(
    params.contentType,
    params.fileSizeBytes
  );
  const cfg = readAwsConfig();
  const s3 = getS3Client();
  const expiresInSeconds = 180;

  if (!s3 || !cfg.s3BucketName) {
    return {
      mode: 'LOCAL_DEV_ADAPTER',
      objectKey,
      expiresInSeconds,
      maxSizeBytes: MAX_UPLOAD_SIZE_BYTES,
      configured: false,
      note: 'Amazon S3 is not configured in this environment. Non-PII attachment key recorded locally.',
    };
  }

  const command = new PutObjectCommand({
    Bucket: cfg.s3BucketName,
    Key: objectKey,
    ContentType: normalizedContentType,
    ...(params.fileSizeBytes ? { ContentLength: params.fileSizeBytes } : {}),
    ServerSideEncryption: 'AES256',
  });
  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: expiresInSeconds });

  return {
    mode: 'AWS_S3',
    objectKey,
    uploadUrl,
    expiresInSeconds,
    maxSizeBytes: MAX_UPLOAD_SIZE_BYTES,
    configured: true,
    note: 'Short-lived S3 presigned PUT URL issued for private AES-256 encrypted bucket.',
  };
}

export async function createAuthorizedPhotoViewUrl(objectKey: string): Promise<{
  mode: 'AWS_S3' | 'LOCAL_DEV_ADAPTER';
  objectKey: string;
  viewUrl?: string;
  expiresInSeconds: number;
  configured: boolean;
}> {
  if (!/^donations\/\d{4}\/\d{2}\/[a-zA-Z0-9._-]+$/.test(objectKey) && !/^local-attachment\/[a-zA-Z0-9._-]+$/.test(objectKey)) {
    throw new ValidationError('Invalid donation photograph object key.');
  }
  const cfg = readAwsConfig();
  const s3 = getS3Client();
  const expiresInSeconds = 120;

  if (!s3 || !cfg.s3BucketName) {
    return {
      mode: 'LOCAL_DEV_ADAPTER',
      objectKey,
      expiresInSeconds,
      configured: false,
    };
  }

  const command = new GetObjectCommand({
    Bucket: cfg.s3BucketName,
    Key: objectKey,
  });
  const viewUrl = await getSignedUrl(s3, command, { expiresIn: expiresInSeconds });

  return {
    mode: 'AWS_S3',
    objectKey,
    viewUrl,
    expiresInSeconds,
    configured: true,
  };
}

export function getAwsIntegrationStatus(): AwsServiceIntegrationStatus[] {
  const cfg = readAwsConfig();
  const cognitoReady = Boolean(cfg.region && cfg.userPoolId && cfg.clientId);
  const dynamoReady = Boolean(cfg.hasCredentials && cfg.region);
  const s3Ready = Boolean(cfg.hasCredentials && cfg.s3BucketName);
  const snsReady = Boolean(cfg.hasCredentials && cfg.snsTopicArn);
  const lambdaReady = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

  return [
    {
      service: 'Amazon Cognito',
      configured: cognitoReady,
      mode: cognitoReady ? 'AWS_SDK_V3' : 'LOCAL_DEV_ADAPTER',
      details: cognitoReady
        ? `Connected to User Pool ${cfg.userPoolId} (${cfg.region})`
        : 'Not configured (using local scrypt + HMAC session provider)',
    },
    {
      service: 'Amazon DynamoDB',
      configured: dynamoReady,
      mode: dynamoReady ? 'AWS_SDK_V3' : 'LOCAL_DEV_ADAPTER',
      details: dynamoReady
        ? `Region ${cfg.region} · Prefix ${cfg.tablePrefix}`
        : 'Not configured (using atomic local transactional store)',
    },
    {
      service: 'Amazon S3',
      configured: s3Ready,
      mode: s3Ready ? 'AWS_SDK_V3' : 'LOCAL_DEV_ADAPTER',
      details: s3Ready
        ? `Private Bucket ${cfg.s3BucketName} (presigned PUT/GET)`
        : 'Not configured (local photo attachment metadata mode)',
    },
    {
      service: 'Amazon SNS',
      configured: snsReady,
      mode: snsReady ? 'AWS_SDK_V3' : 'LOCAL_DEV_ADAPTER',
      details: snsReady
        ? `Topic ${cfg.snsTopicArn}`
        : 'Not configured (in-app notification ledger active)',
    },
    {
      service: 'AWS Lambda & API Gateway',
      configured: lambdaReady,
      mode: lambdaReady ? 'AWS_SDK_V3' : 'LOCAL_DEV_ADAPTER',
      details: lambdaReady
        ? `Running in Lambda ${process.env.AWS_LAMBDA_FUNCTION_NAME}`
        : 'Running via local Express server with Lambda-compatible handlers',
    },
    {
      service: 'Amazon CloudWatch',
      configured: lambdaReady,
      mode: lambdaReady ? 'AWS_SDK_V3' : 'LOCAL_DEV_ADAPTER',
      details: lambdaReady
        ? 'Structured JSON logs & metric filters active in CloudWatch'
        : 'Not configured (structured stdout JSON logging active)',
    },
  ];
}
