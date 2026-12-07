import React, { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./firebase";

export default function ProtectedRoute({ children, allowedRoles = ["superadmin", "owner", "employee"] }) {
  const location = useLocation();
  const [state, setState] = useState({ loading: true, user: null, role: "" });
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) { if (active) setState({ loading: false, user: null, role: "" }); return; }
      try {
        const profile = await getDoc(doc(db, "users", user.uid));
        const legacy = profile.exists() ? null : await getDoc(doc(db, "admins", user.uid));
        const role = profile.exists() ? String(profile.data().role || "").toLowerCase() : (legacy?.exists() ? "superadmin" : "");
        const activeProfile = !profile.exists() || profile.data().active !== false;
        if (active) setState({ loading: false, user: activeProfile ? user : null, role });
      } catch (error) {
        console.error("Role verification failed:", error);
        if (active) setState({ loading: false, user: null, role: "" });
      }
    });
    return () => { active = false; unsubscribe(); };
  }, []);
  if (state.loading) return <div style={{minHeight:"70vh",display:"grid",placeItems:"center",fontFamily:"Arial"}}>Checking secure account access…</div>;
  if (!state.user) return <Navigate to="/management-login" replace state={{from:location.pathname+location.search}}/>;
  if (!allowedRoles.includes(state.role)) {
    // Keep role separation, but send the signed-in user to their own workspace
    // instead of showing a confusing access-denied page.
    const roleHome = {
      superadmin: "/management-dashboard",
      owner: "/owner-home",
      employee: "/employee-attendance",
    };
    return <Navigate to={roleHome[state.role] || "/management-login"} replace />;
  }
  return children;
}
