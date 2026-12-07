import React, { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { sendPasswordResetEmail } from "firebase/auth";
import { signInManagement } from "../auth";
// import { auth, db, isFirebaseConfigured } from "../firebase";
import { auth, isFirebaseConfigured } from "../firebase";
import "./ManagementLogin.css";

const roleLabels = [
  { id: "superadmin", label: "Super Admin", note: "Platform administration" },
  { id: "owner", label: "Owner", note: "Clinic management" },
  { id: "employee", label: "Employee", note: "Staff access" },
];

export default function ManagementLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  const [role, setRole] = useState("superadmin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const from = location.state?.from || "";

  const handleLogin = async (event) => {
    event.preventDefault(); setError(""); setNotice("");
    if (!email.trim() || !password) { setError("Please enter your registered email and password."); return; }
    setLoading(true);
    try {
      await signInManagement(email.trim(), password, role);
      const roleHome = {
        superadmin: "/management-dashboard",
        owner: "/owner-home",
        employee: "/employee-attendance",
      };
      // Never send a user back to a protected URL that belongs to another role.
      // Example: an Owner redirected from /management-dashboard must land on /owner-dashboard.
      const roleAllowedPaths = {
        superadmin: ["/management-dashboard"],
        owner: ["/owner-home", "/owner-dashboard", "/appointment", "/appointment-details", "/patient-management", "/employee-attendance", "/inventory", "/user-management"],
        employee: ["/employee-attendance", "/appointment", "/appointment-details", "/patient-management", "/inventory"],
      };
      const requestedPath = from.split("?")[0];
      const safeDestination = requestedPath && roleAllowedPaths[role]?.includes(requestedPath)
        ? from
        : roleHome[role];
      navigate(safeDestination, { replace: true });
    }
    catch (e) { setError(e.message || "Unable to sign in. Please check your account and selected role."); }
    finally { setLoading(false); }
  };

  const handleReset = async (event) => {
    event.preventDefault(); setError(""); setNotice("");
    if (!email.trim()) { setError("Please enter your registered email address."); return; }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setNotice("If this email is registered, Firebase has sent a password reset link. Please check Inbox and Spam.");
    } catch (e) {
      // Avoid exposing whether an account exists.
      if (["auth/user-not-found", "auth/invalid-email"].includes(e.code)) setNotice("If this email is registered, a password reset link will be sent. Please verify the email address.");
      else setError(e.message || "Unable to send reset email. Please try again.");
    } finally { setLoading(false); }
  };

  return <main className="management-login-page">
    <section className="management-login-card">
      <div className="management-login-logo"><div className="management-logo-icon">N</div><div><h1>NISS TECHNOLOGY</h1><span>MEDICAL DASHBOARD</span></div></div>
      <div className="management-login-header"><div className="lock-icon">🔐</div><h2>{resetMode ? "Reset your password" : "Welcome back"}</h2><p>{resetMode ? "Enter the email registered with your account." : "Choose your account type and sign in securely."}</p></div>
      {!resetMode && <div className="niss-role-tabs" role="tablist" aria-label="Account type">{roleLabels.map(item => <button key={item.id} type="button" className={role === item.id ? "active" : ""} onClick={() => {setRole(item.id);setError("");}}><strong>{item.label}</strong><small>{item.note}</small></button>)}</div>}
      <form onSubmit={resetMode ? handleReset : handleLogin} className="management-login-form">
        <div className="login-field"><label>Registered Email</label><div className="login-input-wrap"><span>✉️</span><input type="email" placeholder="name@company.com" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username" required /></div></div>
        {!resetMode && <div className="login-field"><label>Password</label><div className="login-input-wrap"><span>🔑</span><input type={showPassword?"text":"password"} placeholder="Enter Password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required /><button type="button" className="password-toggle" onClick={()=>setShowPassword(v=>!v)}>{showPassword?"Hide":"Show"}</button></div></div>}
        {error && <div className="management-login-error">⚠️ {error}</div>}{notice && <div className="niss-login-notice">✓ {notice}</div>}
        <button type="submit" className="management-login-btn" disabled={loading}>{loading ? "Please wait…" : resetMode ? "Send Reset Link" : "Login"}<span>→</span></button>
      </form>
      <div className="niss-login-links">{resetMode ? <button type="button" onClick={()=>{setResetMode(false);setError("");setNotice("");}}>← Back to Login</button> : <button type="button" onClick={()=>{setResetMode(true);setError("");setNotice("");}}>Forgot Password?</button>}</div>
      <div className="management-login-footer"><span>🔒</span><p>{isFirebaseConfigured ? "Secure sign-in and password recovery powered by Firebase Authentication." : "Firebase configuration is missing. Add the project settings before login."}</p></div>
      <button className="back-home-btn" onClick={()=>navigate("/")}>← Back to Website</button>
    </section>
  </main>;
}
