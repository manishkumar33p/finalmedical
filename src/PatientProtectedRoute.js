import React, { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { patientAuth } from "./firebase";
import { getPatientSession } from "./auth";

function PatientProtectedRoute({ children }) {
  const location = useLocation();
  const [checking, setChecking] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => onAuthStateChanged(patientAuth, (user) => {
    const session = getPatientSession();
    setIsLoggedIn(Boolean(user && user.displayName && /^PAT-/i.test(user.displayName) && session?.loggedIn));
    setChecking(false);
  }), []);

  if (checking) return <div style={{ padding: 24, textAlign: "center" }}>Checking patient login…</div>;
  if (!isLoggedIn) {
    return <Navigate to="/patient-login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

export default PatientProtectedRoute;
