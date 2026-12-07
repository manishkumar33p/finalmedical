import React, { useEffect, useMemo, useState } from "react";
import { watchHospitalRecords, updateHospitalRecord, saveHospitalRecord } from "../firestoreClinic";
import "./AppointmentDetails.css";

function AppointmentDetails() {
  const [appointments,setAppointments] = useState([]);
  const [doctors,setDoctors] = useState([]);
  const [search,setSearch] = useState("");
  const [dateFilter,setDateFilter] = useState("");
  const [selected,setSelected] = useState(null);
  const [reschedule,setReschedule] = useState(null);
  const [newDate,setNewDate] = useState("");
  const [newSlot,setNewSlot] = useState("");
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(true);

  useEffect(() => {
    let loaded = 0;
    const done = () => { loaded += 1; if (loaded >= 2) setLoading(false); };
    const stopA = watchHospitalRecords("appointments",items=>{setAppointments(items);done();},e=>{setError(e.message);done();});
    const stopD = watchHospitalRecords("doctors",items=>{setDoctors(items);done();},e=>{setError(e.message);done();});
    return ()=>{stopA();stopD();};
  },[]);

  const filtered = useMemo(()=>{
    const q=search.trim().toLowerCase();
    return appointments.filter(a=>(!dateFilter || a.date===dateFilter) && (!q ||
      [a.id,a.patientId,a.name,a.phone,a.email,a.doctorName,a.treatment,a.chiefComplaint].some(v=>String(v||"").toLowerCase().includes(q))))
      .sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
  },[appointments,search,dateFilter]);

  const changeStatus = async (appointment,status) => {
    try {
      await updateHospitalRecord("appointments",appointment.id,{status});
      const oldSlotKey = `${appointment.doctorId}_${appointment.date}_${String(appointment.slot||"").replace(/[^a-z0-9]/gi,"")}`;
      await saveHospitalRecord("slotBookings",oldSlotKey,{status,appointmentId:appointment.id,doctorId:appointment.doctorId,date:appointment.date,slot:appointment.slot});
      setSelected(old=>old?.id===appointment.id?{...old,status}:old);
    } catch(e) { alert(`Appointment update failed: ${e.code||e.message}`); }
  };

  const openReschedule = appointment => {
    setReschedule(appointment);
    setNewDate(appointment.date || "");
    setNewSlot("");
  };
  const availableRescheduleSlots = (() => {
    if (!reschedule || !newDate) return [];
    const doctor = doctors.find(item=>item.id===reschedule.doctorId);
    if (!doctor || doctor.active===false) return [];
    const day = new Date(`${newDate}T00:00:00`).getDay();
    if (!(doctor.workingDays||[]).map(Number).includes(day)) return [];
    const toMin = value => { const [h,m]=String(value||"09:00").split(":").map(Number); return h*60+m; };
    const format = t => `${String(Math.floor(t/60)%12||12).padStart(2,"0")}:${String(t%60).padStart(2,"0")} ${Math.floor(t/60)>=12?"PM":"AM"}`;
    const duration=Math.max(5,Number(doctor.slotDurationMinutes)||15), slots=[];
    for(let t=toMin(doctor.startTime);t+duration<=toMin(doctor.endTime);t+=duration) slots.push(format(t));
    return slots.filter(slot=>!appointments.some(a=>a.id!==reschedule.id&&a.doctorId===doctor.id&&a.date===newDate&&a.slot===slot&&a.status!=="Cancelled"));
  })();
  const confirmReschedule = async () => {
    if (!reschedule || !newDate || !newSlot) return alert("Date और नया slot चुनें।");
    const oldKey=`${reschedule.doctorId}_${reschedule.date}_${String(reschedule.slot||"").replace(/[^a-z0-9]/gi,"")}`;
    const newKey=`${reschedule.doctorId}_${newDate}_${String(newSlot).replace(/[^a-z0-9]/gi,"")}`;
    try {
      if (oldKey!==newKey) await saveHospitalRecord("slotBookings",oldKey,{status:"Cancelled",appointmentId:reschedule.id,doctorId:reschedule.doctorId,date:reschedule.date,slot:reschedule.slot});
      await saveHospitalRecord("slotBookings",newKey,{hospitalId:reschedule.hospitalId,ownerId:reschedule.ownerId,doctorId:reschedule.doctorId,date:newDate,slot:newSlot,appointmentId:reschedule.id,status:"Confirmed"});
      await updateHospitalRecord("appointments",reschedule.id,{date:newDate,slot:newSlot,status:"Confirmed",rescheduledAt:new Date().toISOString()});
      setSelected(old=>old?.id===reschedule.id?{...old,date:newDate,slot:newSlot,status:"Confirmed"}:old);
      setReschedule(null);setNewDate("");setNewSlot("");
    } catch(e) { alert(`Reschedule failed: ${e.code||e.message}`); }
  };

  const formatDate = value => {
    if(!value) return "-";
    const [y,m,d]=value.split("-").map(Number);
    return new Date(y,m-1,d).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});
  };

  return <div className="appointment-details-page">
    <header className="appointment-details-header"><div><h1>Hospital Appointment Records</h1><p>Showing appointments stored in this hospital's own workspace.</p></div></header>
    {error && <p className="error-message">{error}</p>}
    <div className="appointment-details-filters">
      <input placeholder="Search ID, patient, phone, doctor…" value={search} onChange={e=>setSearch(e.target.value)}/>
      <input type="date" value={dateFilter} onChange={e=>setDateFilter(e.target.value)}/>
      <button type="button" onClick={()=>{setSearch("");setDateFilter("");}}>Clear</button>
    </div>
    <div className="appointment-details-stats">
      <article><small>Total</small><strong>{appointments.length}</strong></article>
      <article><small>Confirmed</small><strong>{appointments.filter(a=>a.status==="Confirmed").length}</strong></article>
      <article><small>Cancelled</small><strong>{appointments.filter(a=>a.status==="Cancelled").length}</strong></article>
    </div>
    {loading?<p>Loading hospital appointments…</p>:filtered.length===0?<p>No appointments found for this hospital.</p>:
      <div className="appointment-table-wrap"><table className="appointment-table"><thead><tr><th>Appointment ID</th><th>Patient</th><th>Doctor</th><th>Date & Time</th><th>Amount</th><th>Status</th><th>Details</th></tr></thead><tbody>
      {filtered.map(a=><tr key={a.id}><td>{a.id}<small>{a.patientId}</small></td><td>{a.name}<small>{a.phone}</small></td><td>{a.doctorName}<small>{a.doctorSpecialty}</small></td><td>{formatDate(a.date)}<small>{a.slot}</small></td><td>₹{Number(a.amount||0).toLocaleString("en-IN")}</td><td><span className={`appointment-status ${String(a.status||"").toLowerCase()}`}>{a.status||"Confirmed"}</span></td><td><button type="button" onClick={()=>setSelected(a)}>View</button></td></tr>)}
      </tbody></table></div>}
    {selected && <div className="modal-overlay" onClick={()=>setSelected(null)}><div className="appointment-detail-modal" onClick={e=>e.stopPropagation()}>
      <div className="modal-header"><div><h2>Appointment Details</h2><p>{selected.id}</p></div><button type="button" onClick={()=>setSelected(null)}>×</button></div>
      <div className="appointment-detail-grid">
        {[
          ["Hospital",selected.hospitalName],["Patient ID",selected.patientId],["Patient Name",selected.name],["Mobile",selected.phone],
          ["Email",selected.email],["Age / Gender",`${selected.age||"-"} / ${selected.gender||"-"}`],["Visit Type",selected.visitType],
          ["Appointment Type",selected.appointmentType],["Doctor",selected.doctorName],["Specialty",selected.doctorSpecialty],
          ["Date",formatDate(selected.date)],["Time",selected.slot],["Chief Complaint",selected.chiefComplaint],
          ["Symptoms",selected.symptoms],["Treatment",selected.treatment],["Clinical Notes",selected.notes],
          ["Reference",selected.reference],["Treatment Amount",`₹${selected.amount||0}`],
          ["Consultant Amount",`₹${selected.consultantAmount||0}`],["Payment Status",selected.paymentStatus],
          ["Payment Mode",selected.paymentMode],["Status",selected.status]
        ].map(([label,value])=><div key={label}><small>{label}</small><strong>{value||"-"}</strong></div>)}
      </div>
      <div className="appointment-detail-actions">
        {selected.status!=="Cancelled" && <button type="button" onClick={()=>openReschedule(selected)}>Reschedule</button>}
        {selected.status!=="Cancelled" && <button type="button" className="modal-cancel" onClick={()=>changeStatus(selected,"Cancelled")}>Cancel Appointment</button>}
        {selected.status==="Cancelled" && <button type="button" className="primary-btn" onClick={()=>changeStatus(selected,"Confirmed")}>Reconfirm</button>}
        <button type="button" onClick={()=>setSelected(null)}>Close</button>
      </div>
      <small>{doctors.length} doctor profiles configured for this hospital.</small>
      {reschedule && <div className="reschedule-panel">
        <h3>Reschedule Appointment</h3>
        <label>New Date <input type="date" min={new Date().toISOString().slice(0,10)} value={newDate} onChange={e=>{setNewDate(e.target.value);setNewSlot("");}} /></label>
        <div className="slot-grid">{availableRescheduleSlots.map(slot=><button type="button" key={slot} className={newSlot===slot?"selected":""} onClick={()=>setNewSlot(slot)}>{slot}</button>)}</div>
        {!availableRescheduleSlots.length && <p>No available slot for this doctor on selected date.</p>}
        <div className="appointment-detail-actions"><button type="button" onClick={()=>setReschedule(null)}>Close</button><button type="button" className="primary-btn" disabled={!newSlot} onClick={confirmReschedule}>Confirm Reschedule</button></div>
      </div>}
    </div></div>}
  </div>;
}
export default AppointmentDetails;
