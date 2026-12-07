import React, { useEffect, useMemo, useRef, useState } from "react";
import jsPDF from "jspdf";
import {
  getClinicContext, getClinicRecords, getHospitalRecords,
  saveHospitalRecord, watchHospitalRecords,
  updateHospitalRecord
} from "../firestoreClinic";
import { doc, runTransaction } from "firebase/firestore";
import { db } from "../firebase";
import "./Appointment.css";

const WEEK_DAYS = [
  { value: 0, label: "Sunday" }, { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" }, { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" }, { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" }
];
const REFERENCES = ["Walk-in", "Website", "Google", "Google Ads", "Google Business Profile", "Instagram", "Facebook", "WhatsApp", "Referral", "Doctor Referral", "Phone Call", "Existing Patient", "Other"];
const TREATMENTS = ["Consultation", "Physiotherapy", "Rehabilitation", "Ayurveda", "Integrated Therapy", "Sports Rehab", "Pain Management", "Other"];
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const timeToMinutes = value => {
  const [h,m] = String(value || "09:00").split(":").map(Number);
  return h * 60 + m;
};
const formatTime = minutes => {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  const period = h >= 12 ? "PM" : "AM";
  return `${String(h % 12 || 12).padStart(2,"0")}:${String(m).padStart(2,"0")} ${period}`;
};
const createSlots = doctor => {
  const start = timeToMinutes(doctor.startTime), end = timeToMinutes(doctor.endTime);
  const duration = Math.max(5, Number(doctor.slotDurationMinutes) || 15);
  const slots = [];
  for (let t = start; t + duration <= end; t += duration) slots.push(formatTime(t));
  return slots;
};
const makeId = prefix => `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2,7).toUpperCase()}`;
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

const blankPatient = {
  name:"", phone:"", email:"", age:"", gender:"", address:"", city:"",
  emergencyContact:"", visitType:"New", appointmentType:"In-person",
  chiefComplaint:"", symptoms:"", treatment:"", notes:"",
  amount:"", consultantAmount:"", paymentStatus:"Pending", paymentMode:"Cash", reference:""
};
const blankDoctor = {
  name:"", specialty:"", qualification:"", registrationNumber:"", phone:"", email:"",
  startTime:"09:00", endTime:"17:00", slotDurationMinutes:"15", workingDays:[1,2,3,4,5,6],
  consultationFee:"", notes:""
};

function Appointment() {
  const [context, setContext] = useState(null);
  const [hospital, setHospital] = useState({});
  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedDoctor, setSelectedDoctor] = useState("");
  const [selectedDate, setSelectedDate] = useState(today());
  const [selectedSlot, setSelectedSlot] = useState("");
  const [patient, setPatient] = useState(blankPatient);
  const [bookingBusy, setBookingBusy] = useState(false);
  const bookingLock = useRef(false);
  const [bookingSuccess, setBookingSuccess] = useState(null);
  const [showDoctorForm, setShowDoctorForm] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [doctorForm, setDoctorForm] = useState(blankDoctor);
  const [doctorBusy, setDoctorBusy] = useState(false);
  const [doctorError, setDoctorError] = useState("");

  useEffect(() => {
    let active = true;
    getClinicContext().then(async ctx => {
      if (!active) return;
      if (!ctx.hospitalId || !ctx.ownerId) throw new Error("यह Appointment module Hospital Owner/Employee login के लिए है। पहले सही Hospital account से login करें।");
      const { getDoc } = await import("firebase/firestore");
      const hospitalSnap = await getDoc(doc(db, "hospitals", ctx.hospitalId));
      const hospitalData = hospitalSnap.exists() ? hospitalSnap.data() : {};
      // Copy this Owner's existing top-level appointment records into the
      // hospital subcollection once. Originals are retained; no localStorage is read.
      const [legacyAppointments, hospitalAppointments] = await Promise.all([
        getClinicRecords("appointments"), getHospitalRecords("appointments")
      ]);
      const alreadyPresent = new Set(hospitalAppointments.map(item => String(item.id || item.firestoreId)));
      for (const legacy of legacyAppointments) {
        const legacyId = String(legacy.id || legacy.firestoreId || "");
        if (!legacyId || alreadyPresent.has(legacyId)) continue;
        await saveHospitalRecord("appointments", legacyId, {
          ...legacy, id: legacyId, hospitalId: ctx.hospitalId, ownerId: ctx.ownerId,
          hospitalName: hospitalData.hospitalName || ctx.hospitalName || "Hospital",
          migratedFromLegacyAt: new Date().toISOString()
        });
        alreadyPresent.add(legacyId);
      }
      // Backfill slot-lock records for existing active appointments so
      // concurrent bookings cannot reuse a historical slot.
      const [allHospitalAppointments, existingLocks] = await Promise.all([
        getHospitalRecords("appointments"), getHospitalRecords("slotBookings")
      ]);
      const lockIds = new Set(existingLocks.map(item => String(item.id || item.firestoreId)));
      for (const item of allHospitalAppointments) {
        if (!item.doctorId || !item.date || !item.slot || item.status === "Cancelled") continue;
        const lockId = `${item.doctorId}_${item.date}_${String(item.slot).replace(/[^a-z0-9]/gi,"")}`;
        if (lockIds.has(lockId)) continue;
        await saveHospitalRecord("slotBookings", lockId, {
          hospitalId:ctx.hospitalId, ownerId:ctx.ownerId, doctorId:item.doctorId,
          date:item.date, slot:item.slot, appointmentId:item.id, status:"Confirmed",
          migratedFromAppointmentAt:new Date().toISOString()
        });
        lockIds.add(lockId);
      }
      if (!active) return;
      setContext(ctx);
      setHospital({
        name: hospitalData.hospitalName || ctx.hospitalName || ctx.profile.hospitalName || "Hospital",
        address: hospitalData.address || ctx.profile.address || "",
        city: hospitalData.city || ctx.profile.city || "",
        phone: hospitalData.ownerMobile || ctx.profile.ownerMobile || "",
        email: hospitalData.ownerEmail || ctx.profile.email || "",
        website: hospitalData.website || ctx.profile.website || ""
      });
      setLoading(false);
    }).catch(error => {
      if (active) { setLoadError(error.message || "Hospital information could not load."); setLoading(false); }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!context?.hospitalId) return undefined;
    const stopDoctors = watchHospitalRecords("doctors", setDoctors, error => setLoadError(error.message));
    const stopAppointments = watchHospitalRecords("appointments", setAppointments, error => setLoadError(error.message));
    return () => { stopDoctors(); stopAppointments(); };
  }, [context?.hospitalId]);

  const doctor = doctors.find(item => item.id === selectedDoctor && item.active !== false);
  const dayNumber = selectedDate ? new Date(`${selectedDate}T00:00:00`).getDay() : -1;
  const doctorWorksOnDate = doctor && (doctor.workingDays || []).map(Number).includes(dayNumber);
  const slots = doctor && doctorWorksOnDate ? createSlots(doctor) : [];
  const bookedSlots = useMemo(() => appointments
    .filter(item => item.doctorId === selectedDoctor && item.date === selectedDate && item.status !== "Cancelled")
    .map(item => item.slot), [appointments, selectedDoctor, selectedDate]);

  const updatePatient = (field, value) => setPatient(prev => ({ ...prev, [field]: value }));
  const resetDoctorForm = () => { setDoctorForm(blankDoctor); setEditingDoctor(null); setShowDoctorForm(false); setDoctorError(""); };

  const saveDoctor = async event => {
    event.preventDefault();
    if (doctorBusy) return;
    if (!doctorForm.name.trim() || !doctorForm.specialty.trim()) return setDoctorError("Doctor name and specialty are required.");
    if (!doctorForm.workingDays.length) return setDoctorError("Select at least one working day.");
    if (timeToMinutes(doctorForm.endTime) <= timeToMinutes(doctorForm.startTime)) return setDoctorError("End time must be later than start time.");
    setDoctorBusy(true); setDoctorError("");
    try {
      const id = editingDoctor?.id || makeId("DOC");
      const record = {
        ...doctorForm, id, name:doctorForm.name.trim(), specialty:doctorForm.specialty.trim(),
        qualification:doctorForm.qualification.trim(), registrationNumber:doctorForm.registrationNumber.trim(),
        phone:doctorForm.phone.trim(), email:doctorForm.email.trim(), notes:doctorForm.notes.trim(),
        consultationFee:Number(doctorForm.consultationFee || 0),
        slotDurationMinutes:Number(doctorForm.slotDurationMinutes || 15),
        workingDays:doctorForm.workingDays.map(Number), active:true,
        createdAt:editingDoctor?.createdAt || new Date().toISOString()
      };
      await saveHospitalRecord("doctors", id, record);
      if (!selectedDoctor) setSelectedDoctor(id);
      resetDoctorForm();
    } catch (error) {
      setDoctorError(`Doctor Firebase में save नहीं हुआ: ${error.code || error.message}`);
    } finally { setDoctorBusy(false); }
  };

  const editDoctor = item => {
    setEditingDoctor(item);
    setDoctorForm({
      ...blankDoctor, ...item,
      workingDays:(item.workingDays || []).map(Number),
      slotDurationMinutes:String(item.slotDurationMinutes || 15),
      consultationFee:String(item.consultationFee ?? "")
    });
    setShowDoctorForm(true);
  };
  const deactivateDoctor = async item => {
    if (!window.confirm(`${item.name} को inactive करना है? पुराने appointments सुरक्षित रहेंगे।`)) return;
    try {
      await updateHospitalRecord("doctors", item.id, { active:false, deactivatedAt:new Date().toISOString() });
      if (selectedDoctor === item.id) { setSelectedDoctor(""); setSelectedSlot(""); }
    } catch (error) { alert(`Doctor update failed: ${error.message}`); }
  };

  const generatePdf = appointment => {
    const pdf = new jsPDF();
    const width = pdf.internal.pageSize.getWidth();
    let y = 18;
    pdf.setFillColor(18, 91, 78); pdf.rect(0,0,width,42,"F");
    pdf.setTextColor(255,255,255); pdf.setFont("helvetica","bold"); pdf.setFontSize(19);
    pdf.text(String(appointment.hospitalName || hospital.name || "Hospital").slice(0,55), width/2, 15, {align:"center"});
    pdf.setFont("helvetica","normal"); pdf.setFontSize(9);
    pdf.text(String(appointment.hospitalAddress || hospital.address || "").slice(0,90), width/2, 23, {align:"center"});
    pdf.text("APPOINTMENT CONFIRMATION", width/2, 33, {align:"center"});
    y = 54; pdf.setTextColor(25,45,40); pdf.setFont("helvetica","bold"); pdf.setFontSize(11);
    pdf.text(`Appointment ID: ${appointment.id}`, 15, y);
    pdf.text(`Patient ID: ${appointment.patientId || "-"}`, 115, y); y += 12;
    const section = title => { pdf.setFont("helvetica","bold"); pdf.setFontSize(12); pdf.setTextColor(18,91,78); pdf.text(title,15,y); y+=8; pdf.setDrawColor(215,225,221); pdf.line(15,y-5,width-15,y-5); };
    const row = (label,value) => { pdf.setFont("helvetica","bold"); pdf.setFontSize(9); pdf.setTextColor(65,75,72); pdf.text(`${label}:`,15,y); pdf.setFont("helvetica","normal"); pdf.text(String(value || "-").slice(0,90),58,y); y+=7; if(y>270){pdf.addPage();y=20;} };
    section("Patient Information");
    row("Patient Name",appointment.name); row("Mobile",appointment.phone); row("Email",appointment.email);
    row("Age / Gender",`${appointment.age || "-"} / ${appointment.gender || "-"}`);
    row("Address",`${appointment.address || ""} ${appointment.city || ""}`.trim());
    row("Emergency Contact",appointment.emergencyContact);
    section("Appointment Information");
    row("Visit Type",appointment.visitType); row("Appointment Type",appointment.appointmentType);
    row("Doctor",appointment.doctorName); row("Specialty",appointment.doctorSpecialty);
    row("Date",appointment.date); row("Time",appointment.slot);
    row("Chief Complaint",appointment.chiefComplaint); row("Symptoms",appointment.symptoms);
    row("Treatment / Service",appointment.treatment); row("Reference",appointment.reference);
    row("Clinical Notes",appointment.notes); row("Status",appointment.status);
    section("Payment Information");
    row("Treatment Amount",`INR ${appointment.amount || 0}`);
    row("Consultant Amount",`INR ${appointment.consultantAmount || 0}`);
    row("Payment Status",appointment.paymentStatus); row("Payment Mode",appointment.paymentMode);
    y += 8; pdf.setFontSize(8); pdf.setTextColor(100,100,100);
    pdf.text(`${appointment.hospitalName || hospital.name || "Hospital"} · ${appointment.hospitalPhone || hospital.phone || ""}`,15,Math.min(y,285));
    pdf.save(`${String(appointment.id).replace(/[^a-z0-9-]/gi,"_")}.pdf`);
  };

  const printSlip = appointment => {
    const fields = [
      ["Appointment ID",appointment.id],["Patient ID",appointment.patientId],["Patient Name",appointment.name],
      ["Mobile",appointment.phone],["Email",appointment.email],["Age / Gender",`${appointment.age || "-"} / ${appointment.gender || "-"}`],
      ["Address",`${appointment.address || ""} ${appointment.city || ""}`],["Emergency Contact",appointment.emergencyContact],
      ["Visit Type",appointment.visitType],["Appointment Type",appointment.appointmentType],
      ["Doctor",appointment.doctorName],["Specialty",appointment.doctorSpecialty],["Date",appointment.date],["Time",appointment.slot],
      ["Chief Complaint",appointment.chiefComplaint],["Symptoms",appointment.symptoms],["Treatment",appointment.treatment],
      ["Clinical Notes",appointment.notes],["Reference",appointment.reference],["Status",appointment.status],
      ["Treatment Amount",`₹${appointment.amount || 0}`],["Consultant Amount",`₹${appointment.consultantAmount || 0}`],
      ["Payment",`${appointment.paymentStatus || "-"} / ${appointment.paymentMode || "-"}`]
    ];
    const win = window.open("","_blank","width=850,height=950");
    if (!win) return alert("Print करने के लिए browser pop-up allow करें।");
    win.document.write(`<html><head><title>${escapeHtml(appointment.id)}</title><style>body{font:14px Arial;padding:28px;color:#233}header{text-align:center;background:#125b4e;color:white;padding:22px}h1{margin:0;font-size:24px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:22px}.item{border-bottom:1px solid #ddd;padding:8px}.label{color:#667;font-size:11px}.value{font-weight:bold;margin-top:4px}@media print{body{padding:0}}</style></head><body><header><h1>${escapeHtml(appointment.hospitalName || hospital.name)}</h1><p>${escapeHtml(appointment.hospitalAddress || hospital.address)}</p><b>Appointment Confirmation</b></header><div class="grid">${fields.map(([k,v])=>`<div class="item"><div class="label">${escapeHtml(k)}</div><div class="value">${escapeHtml(v || "-")}</div></div>`).join("")}</div><script>window.onload=()=>window.print()</script></body></html>`);
    win.document.close();
  };

  const bookAppointment = async event => {
    event.preventDefault();
    if (bookingLock.current) return;
    if (!context?.hospitalId) return alert("Hospital profile not loaded. Please sign in again.");
    if (!doctor) return alert("पहले इस हॉस्पिटल का डॉक्टर चुनें।");
    if (!selectedSlot) return alert("Appointment slot select करें।");
    if (!patient.name.trim()) return alert("Patient name भरें।");
    if (!/^[6-9]\d{9}$/.test(patient.phone.replace(/\D/g,""))) return alert("Valid 10 digit mobile number भरें।");
    if (!patient.chiefComplaint.trim()) return alert("Chief complaint / appointment reason भरें।");
    if (patient.amount === "" || Number(patient.amount) < 0) return alert("Treatment amount भरें।");
    if (bookedSlots.includes(selectedSlot)) return alert("यह slot अभी book हो चुका है।");
    bookingLock.current = true; setBookingBusy(true);
    try {
      // const [patients, freshAppointments] = await Promise.all([getHospitalRecords("patients"), getHospitalRecords("appointments")]);
      const patients = await getHospitalRecords("patients");
      const phone = patient.phone.replace(/\D/g,"");
      const existingPatient = patients.find(item => String(item.phone || item.mobile || "").replace(/\D/g,"") === phone);
      const allPatientNumbers = patients.map(item => {
        const m = String(item.patientId || "").match(/-(\d+)$/); return m ? Number(m[1]) : 0;
      });
      const nextPatientNumber = Math.max(0,...allPatientNumbers)+1;
      const patientId = existingPatient?.patientId || `PAT-${context.hospitalId.slice(0,5).toUpperCase()}-${String(nextPatientNumber).padStart(5,"0")}`;
      const appointmentId = makeId(`APP-${context.hospitalId.slice(0,5).toUpperCase()}`);
      const now = new Date().toISOString();
      const appointment = {
        ...patient, id:appointmentId, patientId, doctorId:doctor.id, doctorName:doctor.name,
        doctorSpecialty:doctor.specialty, doctorQualification:doctor.qualification || "",
        doctorStartTime:doctor.startTime, doctorEndTime:doctor.endTime,
        date:selectedDate, slot:selectedSlot, status:"Confirmed",
        amount:Number(patient.amount || 0), consultantAmount:Number(patient.consultantAmount || 0),
        phone, hospitalId:context.hospitalId, ownerId:context.ownerId,
        hospitalName:hospital.name, hospitalAddress:[hospital.address,hospital.city].filter(Boolean).join(", "),
        hospitalPhone:hospital.phone, hospitalEmail:hospital.email,
        createdAt:now, updatedAt:now
      };
      const patientRecord = {
        ...(existingPatient || {}), id:patientId, patientId, name:patient.name.trim(),
        phone, mobile:phone, email:patient.email.trim(), age:patient.age, gender:patient.gender,
        address:patient.address, city:patient.city, emergencyContact:patient.emergencyContact,
        hospitalId:context.hospitalId, hospitalName:hospital.name, ownerId:context.ownerId,
        createdAt:existingPatient?.createdAt || now, updatedAt:now
      };
      // Slot lock and appointment are committed atomically to prevent two users booking the same doctor/time.
      const slotKey = `${doctor.id}_${selectedDate}_${selectedSlot.replace(/[^a-z0-9]/gi,"")}`;
      const slotRef = doc(db,"hospitals",context.hospitalId,"slotBookings",slotKey);
      const appointmentRef = doc(db,"hospitals",context.hospitalId,"appointments",appointmentId);
      const patientRef = doc(db,"hospitals",context.hospitalId,"patients",patientId);
      await runTransaction(db, async transaction => {
        const lockSnap = await transaction.get(slotRef);
        if (lockSnap.exists() && lockSnap.data().status !== "Cancelled") throw new Error("यह appointment slot किसी और ने अभी book कर लिया है। दूसरा slot चुनें।");
        transaction.set(slotRef,{hospitalId:context.hospitalId,ownerId:context.ownerId,doctorId:doctor.id,date:selectedDate,slot:selectedSlot,appointmentId,status:"Confirmed",createdAt:now});
        transaction.set(appointmentRef,appointment);
        transaction.set(patientRef,{...patientRecord,updatedAt:now},{merge:true});
      });
      setAppointments(current => [...current,appointment]);
      setBookingSuccess(appointment);
      setPatient(blankPatient); setSelectedSlot("");
    } catch (error) {
      console.error("Appointment booking failed:",error);
      alert(`Appointment save नहीं हुआ: ${error.code || error.message}`);
    } finally { bookingLock.current = false; setBookingBusy(false); }
  };

  const activeDoctors = doctors.filter(item => item.active !== false);
  if (loading) return <div className="clinic-page"><p>Hospital appointment workspace loading…</p></div>;
  if (loadError && !context) return <div className="clinic-page"><p className="error-message">{loadError}</p></div>;

  return (
    <div className="clinic-page">
      <div className="appointment-header">
        <div><h1>{hospital.name || "Hospital"} · Appointments</h1><p>Manage this hospital's doctors, availability and patient appointments.</p></div>
      </div>
      {loadError && <div className="error-message">{loadError}</div>}

      <section className="appointment-form-card" style={{marginBottom:22}}>
        <div className="form-heading"><div><h2>Hospital Doctor Directory</h2><p>Only doctors added to this hospital are available for booking.</p></div>
          {context?.role === "owner" && <button type="button" className="primary-btn" onClick={()=>{setEditingDoctor(null);setDoctorForm(blankDoctor);setDoctorError("");setShowDoctorForm(v=>!v);}}>+ Add Doctor</button>}
        </div>
        {activeDoctors.length ? <div className="doctor-directory-grid">{activeDoctors.map(item=><article key={item.id} className="doctor-directory-card">
          <strong>{item.name}</strong><span>{item.specialty}</span><small>{item.startTime}–{item.endTime} · {item.slotDurationMinutes || 15} min</small>
          <small>{(item.workingDays||[]).map(Number).sort().map(d=>WEEK_DAYS.find(x=>x.value===d)?.label.slice(0,3)).join(", ")}</small>
          {context?.role === "owner" && <div className="doctor-card-actions"><button type="button" onClick={()=>editDoctor(item)}>Edit</button><button type="button" onClick={()=>deactivateDoctor(item)}>Deactivate</button></div>}
        </article>)}</div> : <p>No doctor added yet. Add this hospital's first doctor to start booking appointments.</p>}
        {showDoctorForm && context?.role === "owner" && <form onSubmit={saveDoctor} className="appointment-form" style={{marginTop:18}}>
          <h3>{editingDoctor ? "Update Doctor" : "Add Doctor to this Hospital"}</h3>
          <div className="form-grid">
            <label>Doctor Name *<input required value={doctorForm.name} onChange={e=>setDoctorForm(p=>({...p,name:e.target.value}))}/></label>
            <label>Specialty / Department *<input required placeholder="e.g. Cardiologist, Physiotherapist" value={doctorForm.specialty} onChange={e=>setDoctorForm(p=>({...p,specialty:e.target.value}))}/></label>
            <label>Qualification<input value={doctorForm.qualification} onChange={e=>setDoctorForm(p=>({...p,qualification:e.target.value}))}/></label>
            <label>Medical Registration No.<input value={doctorForm.registrationNumber} onChange={e=>setDoctorForm(p=>({...p,registrationNumber:e.target.value}))}/></label>
            <label>Mobile<input value={doctorForm.phone} onChange={e=>setDoctorForm(p=>({...p,phone:e.target.value}))}/></label>
            <label>Email<input type="email" value={doctorForm.email} onChange={e=>setDoctorForm(p=>({...p,email:e.target.value}))}/></label>
            <label>Available From<input required type="time" value={doctorForm.startTime} onChange={e=>setDoctorForm(p=>({...p,startTime:e.target.value}))}/></label>
            <label>Available Until<input required type="time" value={doctorForm.endTime} onChange={e=>setDoctorForm(p=>({...p,endTime:e.target.value}))}/></label>
            <label>Slot Duration (minutes)<input required type="number" min="5" max="240" value={doctorForm.slotDurationMinutes} onChange={e=>setDoctorForm(p=>({...p,slotDurationMinutes:e.target.value}))}/></label>
            <label>Consultation Fee (₹)<input type="number" min="0" value={doctorForm.consultationFee} onChange={e=>setDoctorForm(p=>({...p,consultationFee:e.target.value}))}/></label>
            <label className="full-field">Doctor Notes<textarea value={doctorForm.notes} onChange={e=>setDoctorForm(p=>({...p,notes:e.target.value}))}/></label>
          </div>
          <div className="full-field"><strong>Working Days</strong><div className="working-days">{WEEK_DAYS.map(day=><label key={day.value}><input type="checkbox" checked={doctorForm.workingDays.includes(day.value)} onChange={e=>setDoctorForm(p=>({...p,workingDays:e.target.checked?[...p.workingDays,day.value]:p.workingDays.filter(v=>v!==day.value)}))}/>{day.label}</label>)}</div></div>
          {doctorError && <p className="error-message">{doctorError}</p>}
          <div className="form-actions"><button type="button" onClick={resetDoctorForm}>Cancel</button><button type="submit" className="primary-btn" disabled={doctorBusy}>{doctorBusy?"Saving…":editingDoctor?"Update Doctor":"Save Doctor"}</button></div>
        </form>}
      </section>

      <div className="appointment-form-container">
        <div className="appointment-form-card">
          <div className="form-heading"><h2>Create Patient Appointment</h2><p>Appointment details are saved in {hospital.name}'s private workspace.</p></div>
          <form onSubmit={bookAppointment} className="appointment-form">
            <h3>Patient Details</h3>
            <div className="form-grid">
              <label>Patient Full Name *<input required value={patient.name} onChange={e=>updatePatient("name",e.target.value)} placeholder="Patient full name"/></label>
              <label>Mobile Number *<input required inputMode="numeric" maxLength="10" value={patient.phone} onChange={e=>updatePatient("phone",e.target.value.replace(/\D/g,"").slice(0,10))} placeholder="10 digit mobile"/></label>
              <label>Email<input type="email" value={patient.email} onChange={e=>updatePatient("email",e.target.value)}/></label>
              <label>Age<input type="number" min="0" max="120" value={patient.age} onChange={e=>updatePatient("age",e.target.value)}/></label>
              <label>Gender<select value={patient.gender} onChange={e=>updatePatient("gender",e.target.value)}><option value="">Select</option><option>Male</option><option>Female</option><option>Other</option><option>Prefer not to say</option></select></label>
              <label>Visit Type<select value={patient.visitType} onChange={e=>updatePatient("visitType",e.target.value)}><option>New</option><option>Follow-up</option><option>Review</option><option>Emergency</option></select></label>
              <label>Appointment Type<select value={patient.appointmentType} onChange={e=>updatePatient("appointmentType",e.target.value)}><option>In-person</option><option>Video Consultation</option><option>Home Visit</option><option>Telephonic</option></select></label>
              <label>Address<input value={patient.address} onChange={e=>updatePatient("address",e.target.value)}/></label>
              <label>City<input value={patient.city} onChange={e=>updatePatient("city",e.target.value)}/></label>
              <label>Emergency Contact<input value={patient.emergencyContact} onChange={e=>updatePatient("emergencyContact",e.target.value)}/></label>
            </div>
            <h3>Appointment & Clinical Details</h3>
            <div className="form-grid">
              <label>Chief Complaint / Reason for Visit *<input required value={patient.chiefComplaint} onChange={e=>updatePatient("chiefComplaint",e.target.value)} placeholder="Reason for appointment"/></label>
              <label>Symptoms<input value={patient.symptoms} onChange={e=>updatePatient("symptoms",e.target.value)}/></label>
              <label>Treatment / Service<select required value={patient.treatment} onChange={e=>updatePatient("treatment",e.target.value)}><option value="">Select treatment</option>{TREATMENTS.map(x=><option key={x}>{x}</option>)}</select></label>
              <label>Patient Reference / Source<select value={patient.reference} onChange={e=>updatePatient("reference",e.target.value)}><option value="">Select source</option>{REFERENCES.map(x=><option key={x}>{x}</option>)}</select></label>
              <label>Clinical Notes / Instructions<textarea value={patient.notes} onChange={e=>updatePatient("notes",e.target.value)}/></label>
            </div>
            <h3>Doctor & Slot</h3>
            <div className="form-grid">
              <label>Hospital Doctor *<select required value={selectedDoctor} onChange={e=>{setSelectedDoctor(e.target.value);setSelectedSlot("");}}><option value="">Select this hospital's doctor</option>{activeDoctors.map(d=><option key={d.id} value={d.id}>{d.name} — {d.specialty}</option>)}</select></label>
              <label>Appointment Date *<input required type="date" min={today()} value={selectedDate} onChange={e=>{setSelectedDate(e.target.value);setSelectedSlot("");}}/></label>
            </div>
            {doctor && <div className="slot-section"><strong>{doctor.name} · {doctor.specialty}</strong><p>{doctorWorksOnDate?`${doctor.startTime} to ${doctor.endTime} · ${doctor.slotDurationMinutes || 15} minute slots`:"Doctor is not available on this weekday."}</p>
              {slots.length>0?<div className="slot-grid">{slots.map(slot=>{const isBooked=bookedSlots.includes(slot);return <button type="button" key={slot} disabled={isBooked} className={`slot ${selectedSlot===slot?"selected":""} ${isBooked?"booked":""}`} onClick={()=>setSelectedSlot(slot)}>{slot}{isBooked&&<small>Booked</small>}</button>;})}</div>:<p>No slots configured for this day. Change the date or update doctor availability.</p>}
            </div>}
            <h3>Billing & Payment</h3>
            <div className="form-grid">
              <label>Treatment Amount (₹) *<input required type="number" min="0" step="0.01" value={patient.amount} onChange={e=>updatePatient("amount",e.target.value)}/></label>
              <label>Consultant Amount (₹)<input type="number" min="0" step="0.01" value={patient.consultantAmount} onChange={e=>updatePatient("consultantAmount",e.target.value)}/></label>
              <label>Payment Status<select value={patient.paymentStatus} onChange={e=>updatePatient("paymentStatus",e.target.value)}><option>Pending</option><option>Paid</option><option>Partially Paid</option><option>Waived</option></select></label>
              <label>Payment Mode<select value={patient.paymentMode} onChange={e=>updatePatient("paymentMode",e.target.value)}><option>Cash</option><option>UPI</option><option>Card</option><option>Bank Transfer</option><option>Insurance</option><option>Other</option></select></label>
            </div>
            <button type="submit" className="primary-btn" disabled={bookingBusy || activeDoctors.length===0}>{bookingBusy?"Saving Appointment…":"Confirm Appointment"}</button>
          </form>
        </div>
      </div>

      {bookingSuccess && <div className="pdf-modal-overlay"><div className="pdf-success-modal">
        <div className="success-icon">✓</div><h2>Appointment Confirmed</h2><p>{bookingSuccess.hospitalName}</p>
        <div className="appointment-summary">
          <div><span>Appointment ID</span><strong>{bookingSuccess.id}</strong></div>
          <div><span>Patient ID</span><strong>{bookingSuccess.patientId}</strong></div>
          <div><span>Patient</span><strong>{bookingSuccess.name}</strong></div>
          <div><span>Doctor</span><strong>{bookingSuccess.doctorName}</strong></div>
          <div><span>Date & Time</span><strong>{bookingSuccess.date} · {bookingSuccess.slot}</strong></div>
          <div><span>Amount</span><strong>₹{bookingSuccess.amount}</strong></div>
        </div>
        <div className="pdf-actions"><button className="pdf-btn" onClick={()=>generatePdf(bookingSuccess)}>Generate PDF</button><button className="print-btn" onClick={()=>printSlip(bookingSuccess)}>Print Slip</button></div>
        <button className="close-success-btn" onClick={()=>setBookingSuccess(null)}>Done</button>
      </div></div>}
    </div>
  );
}
export default Appointment;
