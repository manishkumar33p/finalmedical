/**
 * Firestore access helpers.
 * Legacy top-level collections remain available for existing modules.
 * New appointment operations use hospital-scoped subcollections.
 * No localStorage import, migration, collection replacement, or deletion occurs here.
 */
import {
  collection, doc, getDoc, getDocs, onSnapshot, query, setDoc, where,
  updateDoc, deleteDoc
} from "firebase/firestore";
import { auth, db } from "./firebase";

export async function getClinicContext() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in before accessing clinic data.");

  const profileSnap = await getDoc(doc(db, "users", user.uid));
  if (profileSnap.exists()) {
    const profile = profileSnap.data();
    const role = String(profile.role || "").toLowerCase();
    if (profile.active === false) throw new Error("This account is inactive.");
    const ownerId = role === "superadmin" ? null : (role === "owner" ? user.uid : (profile.ownerId || user.uid));
    return {
      uid: user.uid, role, ownerId,
      hospitalId: profile.hospitalId || ownerId || user.uid,
      hospitalName: profile.hospitalName || profile.clinicName || profile.displayName || "",
      hospital: profile, profile
    };
  }

  const adminSnap = await getDoc(doc(db, "admins", user.uid));
  if (adminSnap.exists()) {
    return { uid: user.uid, role: "superadmin", ownerId: null, hospitalId: null, hospitalName: "", hospital: {}, profile: adminSnap.data() };
  }
  throw new Error("Your Firebase user profile was not found. Ask the Super Admin to verify your account.");
}

export function scopedCollection(collectionName, ownerId) {
  const base = collection(db, collectionName);
  return ownerId ? query(base, where("ownerId", "==", ownerId)) : base;
}

export async function getClinicRecords(collectionName) {
  const context = await getClinicContext();
  const snapshot = await getDocs(scopedCollection(collectionName, context.ownerId));
  return snapshot.docs.map(item => ({ ...item.data(), firestoreId: item.id, id: item.data().id ?? item.id }));
}

export async function saveClinicRecord(collectionName, recordId, data, options = {}) {
  const context = options.context || await getClinicContext();
  const payload = { ...data, ...(context.ownerId ? { ownerId: context.ownerId } : {}), updatedAt: new Date().toISOString() };
  const id = String(recordId || data.id || doc(collection(db, collectionName)).id);
  await setDoc(doc(db, collectionName, id), payload, { merge: true });
  return { ...payload, id, firestoreId: id };
}

export function watchClinicRecords(collectionName, onData, onError) {
  let unsubscribe = null;
  let cancelled = false;
  getClinicContext().then(context => {
    if (cancelled) return;
    unsubscribe = onSnapshot(scopedCollection(collectionName, context.ownerId),
      snapshot => onData(snapshot.docs.map(item => ({ ...item.data(), id: item.data().id ?? item.id, firestoreId: item.id }))),
      error => onError?.(error));
  }).catch(error => onError?.(error));
  return () => { cancelled = true; if (unsubscribe) unsubscribe(); };
}

function hospitalCollection(hospitalId, collectionName) {
  if (!hospitalId) throw new Error("Hospital ID is missing. Please sign in using the hospital Owner account.");
  return collection(db, "hospitals", hospitalId, collectionName);
}

export async function copyLegacyClinicRecordsToHospital(collectionName) {
  const context = await getClinicContext();
  if (!context.ownerId || !context.hospitalId) throw new Error("Hospital workspace is unavailable.");
  const legacyQuery = query(collection(db, collectionName), where("ownerId", "==", context.ownerId));
  const snapshot = await getDocs(legacyQuery);
  for (const legacyDoc of snapshot.docs) {
    const data = legacyDoc.data();
    await setDoc(doc(db, "hospitals", context.hospitalId, collectionName, legacyDoc.id), {
      ...data,
      id: data.id ?? legacyDoc.id,
      ownerId: context.ownerId,
      hospitalId: context.hospitalId,
      migratedFromRootAt: data.migratedFromRootAt || new Date().toISOString()
    }, { merge: true });
  }
  return snapshot.size;
}

export async function getHospitalRecords(collectionName) {
  const context = await getClinicContext();
  if (!context.hospitalId) throw new Error("This account is not linked to a hospital workspace.");
  const snapshot = await getDocs(hospitalCollection(context.hospitalId, collectionName));
  return snapshot.docs.map(item => ({ ...item.data(), firestoreId: item.id, id: item.data().id ?? item.id }));
}

export async function saveHospitalRecord(collectionName, recordId, data) {
  const context = await getClinicContext();
  if (!context.hospitalId || !context.ownerId) throw new Error("Sign in with a hospital Owner or Employee account.");
  const id = String(recordId || data.id || doc(hospitalCollection(context.hospitalId, collectionName)).id);
  const payload = {
    ...data, id, hospitalId: context.hospitalId, ownerId: context.ownerId,
    updatedAt: new Date().toISOString()
  };
  await setDoc(doc(db, "hospitals", context.hospitalId, collectionName, id), payload, { merge: true });
  return { ...payload, firestoreId: id };
}

export function watchHospitalRecords(collectionName, onData, onError) {
  let unsubscribe = null;
  let cancelled = false;
  getClinicContext().then(context => {
    if (cancelled) return;
    if (!context.hospitalId) throw new Error("This account is not linked to a hospital workspace.");
    unsubscribe = onSnapshot(hospitalCollection(context.hospitalId, collectionName),
      snapshot => onData(snapshot.docs.map(item => ({ ...item.data(), id: item.data().id ?? item.id, firestoreId: item.id }))),
      error => onError?.(error));
  }).catch(error => onError?.(error));
  return () => { cancelled = true; if (unsubscribe) unsubscribe(); };
}

export async function updateHospitalRecord(collectionName, recordId, data) {
  const context = await getClinicContext();
  if (!context.hospitalId || !context.ownerId) throw new Error("Hospital workspace is unavailable.");
  await updateDoc(doc(db, "hospitals", context.hospitalId, collectionName, String(recordId)), {
    ...data, updatedAt: new Date().toISOString()
  });
}

export async function removeHospitalRecord(collectionName, recordId) {
  const context = await getClinicContext();
  if (!context.hospitalId || !context.ownerId) throw new Error("Hospital workspace is unavailable.");
  await deleteDoc(doc(db, "hospitals", context.hospitalId, collectionName, String(recordId)));
}
