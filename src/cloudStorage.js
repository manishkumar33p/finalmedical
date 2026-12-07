/**
 * Deprecated localStorage bridge.
 *
 * This project now reads and writes clinic records directly through
 * firestoreClinic.js. The old bridge performed browser-cache hydration and
 * collection replacement, which is intentionally disabled because it could
 * overwrite or delete Firestore records.
 */
export async function initializeCloudStorage() {
  console.info("Legacy cloudStorage bridge is disabled. Use firestoreClinic.js for direct Firestore access.");
  return true;
}
