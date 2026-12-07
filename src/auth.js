
import {
  signInWithEmailAndPassword,
  signOut,
  createUserWithEmailAndPassword,
  signInWithCustomToken,
  updateProfile,
} from "firebase/auth";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  setDoc,
} from "firebase/firestore";

import { auth, db, patientAuth, patientDb, firebaseConfig } from "./firebase";
import { getFunctions, httpsCallable } from "firebase/functions";
import { initializeApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";

let activePatientSession = null;


/* =========================================================
   MANAGEMENT LOGIN
========================================================= */

export async function managementLogin(email, password, selectedRole = "superadmin") {
  if (!email || !password) throw new Error("Email and password are required.");
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  const user = result.user;
  try {
    // Read the user's own profile first. Do not read admins/{uid} for every
    // account: Firestore intentionally restricts that collection to the
    // account's own legacy admin record, and Owner/Employee accounts do not
    // need to access it at all.
    const profile = await getDoc(doc(db, "users", user.uid));
    let legacyAdminExists = false;
    if (!profile.exists()) {
      const legacyAdmin = await getDoc(doc(db, "admins", user.uid));
      legacyAdminExists = legacyAdmin.exists();
    }
    const actualRole = profile.exists()
      ? String(profile.data().role || "").toLowerCase()
      : (legacyAdminExists ? "superadmin" : "");
    if (!actualRole || actualRole !== selectedRole) {
      await signOut(auth);
      throw new Error(`This account is not registered for ${selectedRole} access. Please select the correct login tab.`);
    }
    if (profile.exists() && profile.data().active === false) {
      await signOut(auth);
      throw new Error("This account is inactive. Please contact your administrator.");
    }
    return user;
  } catch (error) {
    if (auth.currentUser) await signOut(auth);
    throw new Error(error?.message || "Unable to verify account role.");
  }
}

export async function signInManagement(email, password, role) {
  return managementLogin(email, password, role);
}

// Create Owner/Employee credentials in a secondary Firebase Auth instance so
// the currently signed-in Super Admin/Owner session is not replaced.
export async function createStaffAccount({ email, password, displayName, role, createdBy, ownerId, hospitalData }) {
  if (!email || !password || !["owner", "employee"].includes(role)) throw new Error("Valid email, password and role are required.");
  const appName = "niss-account-provisioning";
  const secondaryApp = getApps().find(app => app.name === appName) || initializeApp(firebaseConfig, appName);
  const secondaryAuth = getAuth(secondaryApp);
  let credential;
  try {
    credential = await createUserWithEmailAndPassword(secondaryAuth, email.trim(), password);
    await setDoc(doc(db, "users", credential.user.uid), {
      uid: credential.user.uid, email: email.trim().toLowerCase(), displayName: displayName || "",
      role, ownerId: role === "owner" ? credential.user.uid : ownerId,
      hospitalId: role === "owner" ? credential.user.uid : (hospitalData?.hospitalId || ownerId),
      createdBy: createdBy || auth.currentUser?.uid || "", active: true,
      ...(hospitalData || {}),
      createdAt: new Date().toISOString(),
    });
    await signOut(secondaryAuth);
    return { uid: credential.user.uid, email: email.trim(), role };
  } catch (error) {
    if (secondaryAuth.currentUser) await signOut(secondaryAuth);
    throw error;
  }
}


/* =========================================================
   MANAGEMENT LOGOUT
========================================================= */

export async function managementLogout() {
  try {
    await signOut(auth);
  } catch (error) {
    console.warn(
      "Management logout warning:",
      error
    );
  }
}


/* =========================================================
   PATIENT LOGIN HASH
========================================================= */



/* =========================================================
   CREATE / UPDATE PATIENT PORTAL LOGIN
========================================================= */

export async function provisionPatientPortal(
  patient
) {
  if (!patient?.patientId) {
    throw new Error(
      "Patient ID is required."
    );
  }

  const mobile = String(
    patient.mobile ||
      patient.phone ||
      patient.mobileNumber ||
      patient.phoneNumber ||
      ""
  ).replace(/\D/g, "");

  if (!mobile) {
    throw new Error(
      "Patient mobile number is required."
    );
  }

  if (mobile.length < 4) {
    throw new Error(
      "Patient mobile number is invalid."
    );
  }

  const patientId = String(
    patient.patientId
  )
    .trim()
    .toUpperCase();


  return {
    success: true,
    patientId: patientId,
  };
}


/* =========================================================
   PATIENT LOGIN

   Example:

   Patient ID: PAT-0002
   Mobile:     123456789
   Password:   6789
========================================================= */

export async function signInPatient(patientId, password) {
  const id = String(patientId || "").trim().toUpperCase();
  const pass = String(password || "").replace(/\D/g, "");
  if (!id) throw new Error("Please enter Patient ID.");
  if (pass.length !== 4) throw new Error("Password must be the last 4 digits of your registered mobile number.");

  try {
    const functions = getFunctions(undefined, "asia-south1");
    const login = httpsCallable(functions, "patientPortalLogin");
    const response = await login({ patientId: id, password: pass });
    const hospitalId = String(response.data?.hospitalId || "").trim();
    if (!hospitalId) throw new Error("Patient hospital information is missing. Please contact the hospital.");
    const credential = await signInWithCustomToken(patientAuth, response.data.token);
    await updateProfile(credential.user, { displayName: id });

    const patientSnapshot = await getDoc(doc(patientDb, "hospitals", hospitalId, "patients", id));
    if (!patientSnapshot.exists()) throw new Error("Patient record not found in the hospital.");
    const patient = { id: patientSnapshot.id, ...patientSnapshot.data(), patientId: id, hospitalId };

    const treatmentsPromise = getDocs(query(collection(patientDb, "patientTreatments"), where("patientId", "==", id)));
    const appointmentsPromise = getDocs(query(collection(patientDb, "hospitals", hospitalId, "appointments"), where("patientId", "==", id)));
    const [treatmentsSnapshot, appointmentsSnapshot] = await Promise.all([treatmentsPromise, appointmentsPromise]);
    activePatientSession = {
      loggedIn: true,
      patient,
      treatmentHistory: treatmentsSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
      appointmentHistory: appointmentsSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
      loggedInAt: new Date().toISOString(),
    };
    try {
      // Keep only routing identifiers across refresh; do not persist medical details.
      sessionStorage.setItem("niss_patient_session", JSON.stringify({
        loggedIn: true,
        patient: { patientId: id, hospitalId },
      }));
    } catch (storageError) {
      console.warn("Patient session persistence unavailable:", storageError);
    }
    return activePatientSession;
  } catch (error) {
    console.error("Patient login error:", error);
    if (error?.code === "functions/not-found" || error?.code === "functions/unavailable") {
      throw new Error("Patient login service is not deployed yet. Deploy the included Firebase Cloud Function first.");
    }
    throw new Error(error?.message || "Incorrect Patient ID or password.");
  }
}

export function getPatientSession() {
  if (activePatientSession?.loggedIn) return activePatientSession;
  try {
    const saved = JSON.parse(sessionStorage.getItem("niss_patient_session") || "null");
    if (saved?.loggedIn && saved?.patient?.patientId && saved?.patient?.hospitalId) return saved;
  } catch (storageError) {
    console.warn("Patient session could not be restored:", storageError);
  }
  const user = patientAuth.currentUser;
  if (user?.displayName && /^PAT-/i.test(user.displayName)) {
    return null; // A refreshed session must also have its hospital ID.
  }
  return null;
}

export function getPatientData() {
  return activePatientSession?.patient || (getPatientSession()?.patient ?? null);
}

export async function logoutPatient() {
  activePatientSession = null;
  try {
    if (patientAuth.currentUser) await signOut(patientAuth);
    return true;
  } catch (error) {
    console.error("Patient logout error:", error);
    return false;
  }
}


/* =========================================================
   ADMIN LOGOUT
========================================================= */

export async function logoutAdmin() {
  try {
    await signOut(auth);

    return true;

  } catch (error) {
    console.error(
      "Admin logout error:",
      error
    );

    throw new Error(
      "Logout failed."
    );
  }
}


/* =========================================================
   CHANGE PATIENT PASSWORD
========================================================= */

export async function changePatientPassword(
  patientId,
  newPassword
) {
  throw new Error(
    "Patient password is currently based on the last 4 digits of the registered mobile number."
  );
}

