import React, { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import { createStaffAccount } from "./auth";
import "./UserManagement.css";

export default function UserManagement(){
 const [profile,setProfile]=useState(null); const [loading,setLoading]=useState(true); const [saving,setSaving]=useState(false); const [message,setMessage]=useState(""); const [error,setError]=useState("");
 const [form,setForm]=useState({name:"",email:"",password:""});
 useEffect(()=>{let active=true;(async()=>{try{const uid=auth.currentUser?.uid;if(!uid)throw new Error("Please log in again.");const snap=await getDoc(doc(db,"users",uid));const legacy=await getDoc(doc(db,"admins",uid));const data=snap.exists()?snap.data():(legacy.exists()?{role:"superadmin",ownerId:uid}:null);if(!data)throw new Error("Your user role profile was not found. Contact Super Admin.");if(active)setProfile({...data,uid});}catch(e){if(active)setError(e.message);}finally{if(active)setLoading(false);}})();return()=>{active=false};},[]);
 const role=String(profile?.role||"").toLowerCase();
 const targetRole=role==="superadmin"?"owner":role==="owner"?"employee":"";
 const submit=async(e)=>{e.preventDefault();setError("");setMessage("");if(!targetRole)return;setSaving(true);try{const created=await createStaffAccount({email:form.email,password:form.password,displayName:form.name,role:targetRole,createdBy:auth.currentUser?.uid,ownerId:role==="owner"?(profile.ownerId||profile.uid):undefined});setMessage(`${targetRole==="owner"?"Owner":"Employee"} account created for ${created.email}. Share the temporary password securely; the user can use Forgot Password later.`);setForm({name:"",email:"",password:""});}catch(e){setError(e.message||"Account could not be created.");}finally{setSaving(false);}};
 if(loading)return <div className="um-page">Loading account permissions…</div>;
 return <main className="um-page"><section className="um-card"><div className="um-kicker">NISS TECHNOLOGY · MEDICAL DASHBOARD</div><h1>User & Access Management</h1><p className="um-sub">Signed in as <b>{profile?.email||auth.currentUser?.email}</b> · Role: <b>{role||"Unknown"}</b></p>
 {!targetRole?<div className="um-alert">Employee accounts cannot create other accounts. Please contact your Owner.</div>:<><h2>Create {targetRole==="owner"?"Owner":"Employee"} Login</h2><form onSubmit={submit} className="um-form"><label>Full Name<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Enter full name"/></label><label>Registered Email<input required type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="name@example.com"/></label><label>Temporary Password<input required minLength={6} type="password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder="At least 6 characters"/></label><button disabled={saving}>{saving?"Creating account…":`Create ${targetRole=== "owner"?"Owner":"Employee"} ID`}</button></form></>}
 {error&&<div className="um-error">{error}</div>}{message&&<div className="um-success">{message}</div>}<div className="um-flow"><div><b>Super Admin</b><span>Creates Owners</span></div><i>↓</i><div><b>Owner</b><span>Creates Employees</span></div><i>↓</i><div><b>Employee</b><span>Uses assigned clinic access</span></div></div>
 <p className="um-note">Important: enable Email/Password in Firebase Authentication. Firestore security rules and clinic-wise data ownership must be deployed before using real patient records.</p></section></main>
}
