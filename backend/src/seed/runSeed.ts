import 'dotenv/config';
import { defaultStore } from '../repositories/store.ts';
import { loadDemoSeedData } from './seedData.ts';

async function main() {
  const result = await loadDemoSeedData(defaultStore);
  const storeMode = defaultStore.isUsingDynamoDb()
    ? 'Amazon DynamoDB tables'
    : 'local transactional store';
  console.log(
    `[Winter Relief] Demo data seeded into ${storeMode} (Cognito demo accounts provisioned: ${result.cognitoProvisionedCount}).`
  );
}

main().catch((err) => {
  console.error('Failed to seed demo data:', err);
  process.exit(1);
});
