const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");

initializeApp();
const db = getFirestore();

/**
 * Patient portal login: verifies the registered mobile suffix on the server
 * and returns a Firebase custom token. Patient data is never exposed through
 * a public Firestore read rule.
 */
exports.patientPortalLogin = onCall({ region: "asia-south1" }, async (request) => {
  const patientId = String(request.data?.patientId || "").trim().toUpperCase();
  const password = String(request.data?.password || "").replace(/\D/g, "");
  if (!/^PAT-[A-Z0-9-]+$/i.test(patientId) || password.length !== 4) {
    throw new HttpsError("invalid-argument", "Incorrect Patient ID or password.");
  }

  // Patient IDs are resolved only from hospital-scoped patient subcollections.
  const matches = await db.collectionGroup("patients")
    .where("patientId", "==", patientId)
    .limit(2)
    .get();

  if (matches.empty) {
    throw new HttpsError("permission-denied", "Incorrect Patient ID or password.");
  }
  if (matches.size > 1) {
    throw new HttpsError("failed-precondition", "This Patient ID exists in more than one hospital. Please contact the hospital administrator.");
  }

  const patientSnap = matches.docs[0];
  const patient = patientSnap.data() || {};
  const hospitalId = patient.hospitalId || patientSnap.ref.parent.parent?.id || "";
  if (!hospitalId || patientSnap.ref.parent.parent?.id !== hospitalId) {
    throw new HttpsError("failed-precondition", "Patient hospital information is missing. Please contact the hospital.");
  }

  const mobile = String(patient.mobile || patient.phone || patient.mobileNumber || patient.phoneNumber || "").replace(/\D/g, "");
  if (mobile.length < 4 || mobile.slice(-4) !== password) {
    throw new HttpsError("permission-denied", "Incorrect Patient ID or password.");
  }

  const token = await getAuth().createCustomToken(
    `patient_${hospitalId}_${patientId}`,
    { patient: true, patientId, hospitalId }
  );
  return { token, hospitalId };
});

/**
 * One-time, non-destructive tenant tagging for the user's confirmed single
 * existing clinic. It only adds ownerId to documents where ownerId is absent;
 * it never deletes documents or changes records already assigned to a clinic.
 */
exports.attachLegacyClinicData = onCall({ region: "asia-south1", timeoutSeconds: 540 }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in as Super Admin first.");
  const adminUid = request.auth.uid;
  const [adminDoc, adminProfile] = await Promise.all([
    db.collection("admins").doc(adminUid).get(),
    db.collection("users").doc(adminUid).get(),
  ]);
  const isAdmin = adminDoc.exists || (adminProfile.exists && adminProfile.data().role === "superadmin");
  if (!isAdmin) throw new HttpsError("permission-denied", "Only Super Admin can attach legacy clinic records.");

  const ownerUid = String(request.data?.ownerUid || "").trim();
  if (!ownerUid) throw new HttpsError("invalid-argument", "Select the target clinic Owner.");
  const ownerDoc = await db.collection("users").doc(ownerUid).get();
  if (!ownerDoc.exists || ownerDoc.data().role !== "owner" || ownerDoc.data().active === false) {
    throw new HttpsError("failed-precondition", "The selected Owner account was not found or is inactive.");
  }

  const collections = ["patients", "appointments", "patientTreatments", "bills", "employees", "employeeAttendance", "clinicInventory"];
  const result = {};
  for (const collectionName of collections) {
    const snapshot = await db.collection(collectionName).get();
    let tagged = 0;
    let batch = db.batch();
    let batchSize = 0;
    for (const item of snapshot.docs) {
      const data = item.data() || {};
      if (data.ownerId) continue;
      batch.update(item.ref, { ownerId: ownerUid, ownerIdAttachedAt: new Date().toISOString() });
      tagged += 1;
      batchSize += 1;
      if (batchSize >= 400) {
        await batch.commit();
        batch = db.batch();
        batchSize = 0;
      }
    }
    if (batchSize) await batch.commit();
    result[collectionName] = { scanned: snapshot.size, ownerIdAdded: tagged };
  }
  return { ownerUid, collections: result, message: "Only documents missing ownerId were updated. No documents were deleted." };
});
