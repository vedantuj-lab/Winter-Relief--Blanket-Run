# AWS Serverless Deployment Guide — WINTER RELIEF (Blanket Run)

**Team:** Tech Dynamites (Vedant Dalvi & Prince Gupta)  
**Tagline:** *Every Donation Counts. Every Winter Need Matters.*

---

## 1. Serverless Architecture Overview

The root `/template.yaml` (mirrored at `/infrastructure/template.yaml`) defines the AWS Serverless Application Model (SAM) stack:

1. **Amazon Cognito (`WinterReliefUserPool`, `WinterReliefUserPoolClient`)**:
   - Email-verified user pool with strong password policy, `custom:role` / `role` & `organisationId` attributes, and `ALLOW_USER_PASSWORD_AUTH`, `ALLOW_USER_SRP_AUTH`, and `ALLOW_REFRESH_TOKEN_AUTH` flows.
   - Backend (`backend/src/services/cognitoProvider.ts`) integrates via `@aws-sdk/client-cognito-identity-provider` and verifies RS256 Cognito JWTs directly against the User Pool JWKS endpoint while always resolving authoritative roles from DynamoDB.
2. **Amazon API Gateway HTTP API (`WinterReliefHttpApi`)**:
   - CORS restricted to `AppOriginUrl`, protected routes bound to `CognitoJwtAuthorizer`.
3. **Separated AWS Lambda Functions (`nodejs22.x`, bundled via `esbuild` into `backend/dist/handlers/*.mjs`)**:
   - `AuthAndProfileFunction` (`authAndProfileHandler.handler`)
   - `DonationsFunction` (`donationsHandler.handler`)
   - `InventoryFunction` (`inventoryHandler.handler`)
   - `ShelterRequestsFunction` (`shelterRequestsHandler.handler`)
   - `AllocationsFunction` (`allocationsHandler.handler`)
   - `TransfersFunction` (`transfersHandler.handler`)
   - `VolunteerAndHandoverFunction` (`volunteerAndHandoverHandler.handler`)
   - `AdminAndAuditFunction` (`adminAndAuditHandler.handler`)
   - `UploadsFunction` (`uploadsHandler.handler`)
4. **Amazon DynamoDB (18 Persistent Tables, `PAY_PER_REQUEST`, GSIs, and TTL)**:
   - Tables match `backend/src/repositories/dynamoRepository.ts` (`winter-relief-<env>-<suffix>`), using atomic `TransactWriteCommand` with optimistic `version` and `availableQuantity` conditions on `inventory-lots`, `version` checks on `shelter-requests`, and `expiresAtEpoch` TTL on `idempotency`.
5. **Amazon S3 (`DonationMediaBucket`)**:
   - `BlockPublicAccess: ALL`, `AES256` SSE-S3 encryption, strict `PUT`/`GET` CORS, short-lived presigned PUT (180s) & authorized GET (120s) URLs with MIME (`JPEG`/`PNG`/`WEBP`), 5 MB max limit, and non-PII keys (`donations/YYYY/MM/<uuid>.<ext>`).
6. **Amazon CloudWatch & SNS**:
   - Dedicated 90-day `AWS::Logs::LogGroup` per Lambda function, metric filters (`AuthFailures`, `InventoryReservationFailures`, `TransferFailures`, `HandoverFailures`), `Api5xxAlarm`, `AuthFailureSpikeAlarm`, and `ReliefNotificationsTopic`.

---

## 2. Prerequisites

- AWS CLI v2 configured (`aws configure`)
- AWS SAM CLI installed
- Node.js 22+ and npm

---

## 3. Build, Validate, and Deploy Backend (AWS SAM)

```bash
# 1. Install dependencies and bundle the 9 separated Lambda handlers
npm ci
npm run build:lambdas

# 2. Validate the SAM template
sam validate --template-file template.yaml --lint

# 3. Deploy with SAM
sam deploy \
  --template-file template.yaml \
  --stack-name winter-relief-prod \
  --parameter-overrides EnvironmentName=prod AppOriginUrl=https://main.your-amplify-domain.amplifyapp.com DemoMode=false \
  --capabilities CAPABILITY_IAM \
  --resolve-s3
```

Inspect the CloudFormation outputs after deployment:
- `ApiEndpointUrl`
- `UserPoolId`
- `UserPoolClientId`
- `MediaBucketName`
- `NotificationsTopicArn`

---

## 4. Seeding Demo Accounts & Operational Data into AWS

When deploying a staging or demo stack (`DemoMode=true`), set your AWS environment variables and run:

```bash
export AWS_REGION=ap-south-1
export DYNAMODB_TABLE_PREFIX=winter-relief-prod
export COGNITO_USER_POOL_ID=<UserPoolId>
export COGNITO_CLIENT_ID=<UserPoolClientId>
export DEMO_MODE=true

npm run seed
```

`loadDemoSeedData` creates/updates the 5 demo users in Cognito (`donor@winterrelief.demo`, `shelter@winterrelief.demo`, `operations@winterrelief.demo`, `volunteer@winterrelief.demo`, `admin@winterrelief.demo`) with permanent passwords and populates all 18 DynamoDB tables idempotently.

---

## 5. Frontend Deployment (AWS Amplify Hosting)

`/amplify.yml` is preconfigured for AWS Amplify Hosting:
1. Connect your repository in the AWS Amplify Console.
2. Add environment variable `VITE_API_BASE_URL=<ApiEndpointUrl>/api`.
3. Amplify executes `npm ci && npm run build` and serves `dist/` with `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin`.
4. Update SAM parameter `AppOriginUrl` to match your Amplify domain so API Gateway and S3 CORS allow requests exclusively from your frontend origin.

---

## 6. Local SAM Testing & Cleanup

To test locally with SAM CLI & Docker:
```bash
npm run build:lambdas
sam local start-api --template-file template.yaml
```

To tear down all AWS resources created by the stack:
```bash
# Empty the S3 bucket first if objects were uploaded, then:
sam delete --stack-name winter-relief-prod
```
