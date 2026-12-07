# NISS Technology Medical Dashboard

React + Firebase medical dashboard based on the ZIP supplied in this conversation. Existing screens and styling are retained while the core clinic workflows are connected directly to Firestore.

## Modules
- Super Admin / Owner / Employee login and account management
- Patient Management and Patient Portal
- Appointment booking and appointment details
- Employee attendance and shift settings
- Inventory
- Owner dashboard, treatments and bills
- Excel / CSV patient and inventory import features already present in the source

## Firebase connection
The project configuration targets Firebase project `medical-e6c74` through `.env.local`.

Core patient, appointment, employee, attendance and owner-dashboard data now uses direct Firestore reads/writes. The legacy `cloudStorage.js` localStorage-to-Firestore bridge is disabled. Firestore writes carry `ownerId` for clinic isolation. Appointment removal and employee removal are soft actions; they do not delete the Firestore documents.

Patient Portal login is handled by the included `patientPortalLogin` Cloud Function, which verifies the patient credentials on the server and returns a Firebase custom token. A separate Firebase Auth/Firestore app keeps the patient session separate from the management session.

## Start locally

```bash
npm install
npm start
```

## Firebase deployment and existing data

Read `FIREBASE_SETUP.md` before deployment. It explains enabling Authentication, deploying Cloud Functions and Firestore rules, and using the Super Admin-only **Attach existing Firebase data** action. That one-time action only adds a missing `ownerId` to old documents for the confirmed existing clinic; it skips records that already have an owner and never deletes documents.

## Verification status

The modified React source was checked for JavaScript/JSX syntax using the TypeScript parser, and `functions/index.js` passed Node's syntax check. A full CRA production build could not be run here because npm dependency installation timed out. The live Firebase project was not accessed or modified from this environment, so deploy the functions/rules and test login, read, create and update flows in your own Firebase project before using real patient data.

## Security notes

- The web Firebase API key is client configuration, not an Admin SDK private key. Never put a service-account JSON file in this React app.
- New employee passwords are stored as SHA-256 digests; old records that still contain a legacy plaintext `password` field remain supported for compatibility. Reset those passwords after verifying the new version.
- Patient Portal currently uses the last four digits of the registered mobile number as the PIN. This is weaker than a user-chosen password and should be upgraded before broad public deployment.
- Never loosen Firestore rules to allow every signed-in user to read all patients.

## Import / Export

A protected **Import & Export** screen is available at `/data-import-export` (Owner and Super Admin roles).

- Module CSV export reads the selected collection from Firestore.
- Module import accepts `.csv` and `.xlsx` and adds new Firestore documents. It does not use LocalStorage.
- Full backup exports the supported collections to one JSON file; Restore Backup appends missing records and skips exact duplicates.
- Imports intentionally do not reuse spreadsheet IDs, overwrite existing documents, or delete any Firebase documents.

Supported Firestore collections in the transfer screen: `patients`, `appointments`, `employees`, `employeeAttendance`, `inventoryItems`, `inventoryHistory`, and `bills`. Inventory and Billing must use these same Firestore collection names for their records to appear in these exports. The current transfer tool does not migrate LocalStorage-only inventory or billing entries.

**Important:** This feature requires the signed-in user's Firestore rules to permit reading and creating documents in the listed collections. Test first with a small CSV and confirm the resulting records in Firestore. A restore is additive, not a destructive full database replacement.
