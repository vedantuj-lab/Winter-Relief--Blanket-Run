# Contributing to WINTER RELIEF

Thank you for helping improve humanitarian winter logistics for communities in need.

## Development Workflow

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run the full test suite before and after changes:
   ```bash
   npm test
   ```
3. Verify TypeScript compilation and Vite bundling:
   ```bash
   npm run build
   npm run lint
   ```

## Engineering & Security Standards

- **Never fabricate operational impact or cloud connectivity.** All AWS SDK v3 integrations (`DynamoDB`, `Cognito`, `S3`, `SNS`) must honestly report `LOCAL_DEV_ADAPTER` mode when credentials are not configured.
- **Maintain server-side RBAC and organisation isolation.** Every mutating or sensitive route must validate session tokens, verify role membership via `requireRoles`, and assert organisation ownership via `assertOrganisationOwnership`.
- **Protect transactional invariants.** Stock reservations, inspection splits, transfers, and handovers must execute inside `store.runTransaction(...)` (or DynamoDB `TransactWriteItems` in production) so partial failures roll back cleanly.
- **Never commit secrets or real donor PII.** Demo records must carry `isDemoData: true` and private pickup addresses must stay redacted from public/map responses.
