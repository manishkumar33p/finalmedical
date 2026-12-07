# NISS Technology Medical Dashboard — Firebase-connected build

Firebase project configured in `.env.local`: **medical-e6c74**.

## What is connected in this build

- Appointments: live Firestore reads and direct Firestore writes.
- Patients: Firestore reads and direct Firestore writes.
- Appointment changes: Firestore updates; the UI's delete action now archives instead of deleting a Firestore document.
- Employees and attendance: Firestore live reads and direct writes. Employee deactivation is a soft update, not a document delete.
- Owner dashboard: patients, appointments, treatments, bills, employees and attendance are read from the clinic's Firestore scope.
- Inventory and Patient Management were already using Firestore and remain on that path.
- Patient Portal: a callable Cloud Function validates the Patient ID and last four mobile digits, then issues a Firebase custom token. Patient data is read using a separate Firebase Auth/Firestore app.
- Legacy `cloudStorage.js` bridge is disabled. It no longer hydrates or replaces Firestore collections.

The application does not import old browser LocalStorage records. It does not run any automatic Firestore collection replacement or bulk delete.

## 1. Confirm Firebase setup

In Firebase Console for `medical-e6c74`:

1. Authentication → Sign-in method → enable **Email/Password**.
2. Firestore Database must be enabled.
3. Create the first Super Admin user in Authentication.
4. Create `admins/{AUTH_UID}` for that Super Admin (document ID exactly equals the Auth UID), unless your existing Super Admin profile is already in `users/{AUTH_UID}` with role `superadmin`.
5. Confirm the Kailash Hospital Owner account exists in `users/{OWNER_UID}` with `role: "owner"`, `ownerId: OWNER_UID`, and `active: true`.

The web API key in `.env.local` is Firebase's public client configuration, not an Admin SDK private key. Never add a service-account JSON file to this React project.

## 2. Deploy the included Cloud Functions and Firestore rules

Install Firebase CLI on your computer if it is not already installed, then run from this project folder:

```bash
npm install
cd functions
npm install
cd ..
firebase login
firebase use medical-e6c74
firebase deploy --only functions,firestore:rules
```

The included functions run in `asia-south1` and use Node.js 22. The `patientPortalLogin` function is required for Patient Portal login. The `attachLegacyClinicData` function is a one-time helper for the existing Kailash Hospital records.

## 3. Attach existing Firebase records to Kailash Hospital (safe one-time step)

The current Firestore rules intentionally scope clinic records by `ownerId`. Older records that do not yet have `ownerId` will not appear for an Owner until they are assigned to that Owner.

1. Sign in to the dashboard as Super Admin.
2. Open **Hospital Administration**.
3. Find Kailash Hospital and click **Attach existing Firebase data**.
4. Confirm the prompt and wait for the completion message.

This function only adds `ownerId` to records where `ownerId` is missing, for these collections: `patients`, `appointments`, `patientTreatments`, `bills`, `employees`, `employeeAttendance`, and `clinicInventory`. It skips every document that already has an `ownerId`. It does not delete documents and does not overwrite another clinic's existing `ownerId`.

Only run this against the Kailash Hospital Owner when the current legacy records all belong to that one hospital. Do not use it after adding more hospitals unless you have first confirmed which records belong to which Owner.

## 4. Run the React app

```bash
npm install
npm start
```

For Vercel, add the same `REACT_APP_FIREBASE_*` variables from `.env.local` under Project Settings → Environment Variables, then redeploy.

## Important notes

- This project package was updated locally, but the live Firebase project was not accessed or modified by this build process. Deploy the included functions/rules and perform the login/read/write test in your Firebase project.
- Existing records are preserved. The migration helper only adds missing `ownerId` fields after your explicit confirmation.
- New employee passwords are stored as a SHA-256 digest in the employee record. Existing legacy employee records with a plaintext `password` field remain readable for compatibility; reset those passwords after testing.
- Patient Portal still uses the last four digits of the registered mobile number as its PIN. This is convenient but weaker than a user-chosen password; consider a stronger patient credential flow before public production use.
- If the app reports `permission-denied`, check that the Owner's `users/{UID}` profile and each medical document's `ownerId` match. Do not loosen Firestore rules to make all patient data public.
