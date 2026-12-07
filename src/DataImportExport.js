// import React, { useMemo, useState } from "react";
// import { db } from "./firebase";
// import { getClinicContext, getClinicRecords, saveClinicRecord, getHospitalRecords, saveHospitalRecord } from "./firestoreClinic";
// import { readSpreadsheet } from "./importUtils";
// import "./DataImportExport.css";

// const DATASETS = [
//   { id: "patients", label: "Patients" },
//   { id: "appointments", label: "Hospital Appointments" },
//   { id: "doctors", label: "Hospital Doctors" },
//   { id: "employees", label: "Employees" },
//   { id: "employeeAttendance", label: "Employee Attendance" },
//   { id: "bills", label: "Bills / Billing" },
// ];
// const cleanRecord = (record) => {
//   const copy = { ...record };
//   delete copy.firestoreId;
//   delete copy.ownerId;
//   delete copy.createdAt;
//   delete copy.updatedAt;
//   delete copy.id;
//   return copy;
// };
// const stable = (value) => {
//   if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
//   if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
//   return JSON.stringify(value);
// };
// const csvCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
// function download(name, content, type) {
//   const blob = new Blob([content], { type });
//   const url = URL.createObjectURL(blob);
//   const a = document.createElement("a"); a.href = url; a.download = name; a.click();
//   URL.revokeObjectURL(url);
// }
// function toCsv(records) {
//   const fields = Array.from(new Set(records.flatMap((r) => Object.keys(r))));
//   return [fields.map(csvCell).join(","), ...records.map((r) => fields.map((f) => csvCell(typeof r[f] === "object" && r[f] !== null ? JSON.stringify(r[f]) : r[f])).join(","))].join("\r\n");
// }

// const getDatasetRecords = (dataset) => ["appointments","doctors"].includes(dataset) ? getHospitalRecords(dataset) : getClinicRecords(dataset);
// const saveDatasetRecord = (dataset, data, context) => ["appointments","doctors"].includes(dataset)
//   ? saveHospitalRecord(dataset, data.id || null, data)
//   : saveClinicRecord(dataset, data.id || null, data, { context });

// export default function DataImportExport() {
//   const [dataset, setDataset] = useState("patients");
//   const [file, setFile] = useState(null);
//   const [preview, setPreview] = useState([]);
//   const [busy, setBusy] = useState(false);
//   const [message, setMessage] = useState("");
//   const [error, setError] = useState("");
//   const [progress, setProgress] = useState("");
//   const selected = useMemo(() => DATASETS.find((d) => d.id === dataset), [dataset]);

//   const chooseFile = async (nextFile) => {
//     setFile(nextFile || null); setPreview([]); setMessage(""); setError("");
//     if (!nextFile) return;
//     try {
//       const rows = await readSpreadsheet(nextFile);
//       setPreview(rows.slice(0, 5));
//       setProgress(`${rows.length} rows detected`);
//     } catch (e) { setError(e.message || "Could not read this file."); }
//   };

//   const exportSelected = async () => {
//     setBusy(true); setError(""); setMessage("");
//     try {
//       const rows = await getDatasetRecords(dataset);
//       download(`${dataset}-export-${new Date().toISOString().slice(0,10)}.csv`, "\uFEFF" + toCsv(rows), "text/csv;charset=utf-8");
//       setMessage(`${rows.length} ${selected.label} records exported from Firebase.`);
//     } catch (e) { setError(e.message || "Export failed."); }
//     finally { setBusy(false); }
//   };

//   const importSelected = async () => {
//     if (!file) return;
//     setBusy(true); setError(""); setMessage("");
//     try {
//       const rows = await readSpreadsheet(file);
//       if (!rows.length) throw new Error("The selected file has no data rows.");
//       const context = await getClinicContext();
//       const existing = await getDatasetRecords(dataset);
//       const existingSet = new Set(existing.map((r) => stable(cleanRecord(r))));
//       let added = 0, skipped = 0;
//       for (let i = 0; i < rows.length; i++) {
//         const data = cleanRecord(rows[i]);
//         if (!Object.keys(data).length || existingSet.has(stable(data))) { skipped++; continue; }
//         await saveDatasetRecord(dataset, data, context);
//         existingSet.add(stable(data)); added++;
//         if ((i + 1) % 20 === 0) setProgress(`Processed ${i + 1} / ${rows.length}`);
//       }
//       setMessage(`Import complete: ${added} new records added; ${skipped} empty or exact duplicate rows skipped. Existing Firebase records were not replaced or deleted.`);
//       setFile(null); setPreview([]); setProgress("");
//     } catch (e) { setError(e.message || "Import failed."); }
//     finally { setBusy(false); }
//   };

//   const exportBackup = async () => {
//     setBusy(true); setError(""); setMessage("");
//     try {
//       const context = await getClinicContext();
//       const backup = { format: "NISS_MEDICAL_FIRESTORE_BACKUP", version: 1, exportedAt: new Date().toISOString(), projectId: "medical-e6c74", datasets: {} };
//       for (const item of DATASETS) backup.datasets[item.id] = await getDatasetRecords(item.id);
//       backup.clinic = { uid: context.uid, role: context.role };
//       download(`niss-medical-backup-${new Date().toISOString().slice(0,10)}.json`, JSON.stringify(backup, null, 2), "application/json");
//       setMessage("Full JSON backup exported from Firebase.");
//     } catch (e) { setError(e.message || "Backup export failed."); }
//     finally { setBusy(false); }
//   };

//   const restoreBackup = async (backupFile) => {
//     if (!backupFile) return;
//     setBusy(true); setError(""); setMessage("");
//     try {
//       const parsed = JSON.parse(await backupFile.text());
//       if (parsed.format !== "NISS_MEDICAL_FIRESTORE_BACKUP" || !parsed.datasets) throw new Error("This is not a supported NISS Medical backup file.");
//       const context = await getClinicContext();
//       let added = 0, skipped = 0;
//       for (const item of DATASETS) {
//         const rows = Array.isArray(parsed.datasets[item.id]) ? parsed.datasets[item.id] : [];
//         const existing = await getDatasetRecords(item.id);
//         const fingerprints = new Set(existing.map((r) => stable(cleanRecord(r))));
//         for (const row of rows) {
//           const data = cleanRecord(row);
//           const fingerprint = stable(data);
//           if (!Object.keys(data).length || fingerprints.has(fingerprint)) { skipped++; continue; }
//           await saveDatasetRecord(item.id, data, context);
//           fingerprints.add(fingerprint); added++;
//         }
//       }
//       setMessage(`Restore finished: ${added} new records added; ${skipped} duplicates/empty rows skipped. No existing Firebase document was overwritten or deleted.`);
//     } catch (e) { setError(e.message || "Backup restore failed."); }
//     finally { setBusy(false); }
//   };

//   return <main className="data-transfer-page">
//     <div className="data-transfer-heading"><div><span className="data-transfer-eyebrow">FIREBASE DATA TOOLS</span><h1>Import & Export</h1><p>Import records into Firebase or export your existing clinic data for reporting and backup.</p></div></div>
//     <div className="data-transfer-notice"><strong>Data safety:</strong> Imports only add new documents. Exact duplicate rows are skipped. Existing Firebase records are never replaced or deleted by this screen.</div>
//     <section className="data-transfer-card">
//       <h2>Module Import / Export</h2>
//       <label className="data-transfer-label">Select module</label>
//       <select value={dataset} onChange={(e) => { setDataset(e.target.value); setFile(null); setPreview([]); setMessage(""); setError(""); }}>
//         {DATASETS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
//       </select>
//       <div className="data-transfer-actions"><button disabled={busy} onClick={exportSelected}>Export {selected.label} CSV</button><label className="data-transfer-file">Choose CSV / XLSX to Import<input type="file" accept=".csv,.xlsx,.txt" onChange={(e) => chooseFile(e.target.files?.[0])} /></label></div>
//       {file && <div className="data-transfer-preview"><strong>{file.name}</strong><span>{progress}</span><div className="data-transfer-table-wrap"><table><thead><tr>{Object.keys(preview[0] || {}).map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{preview.map((row, i) => <tr key={i}>{Object.keys(preview[0] || {}).map((h) => <td key={h}>{String(row[h] ?? "")}</td>)}</tr>)}</tbody></table></div><button disabled={busy} onClick={importSelected}>Import into Firebase</button></div>}
//     </section>
//     <section className="data-transfer-card">
//       <h2>Full Database Backup & Restore</h2><p>Backup exports all supported modules into one JSON file. Restore adds records that are not already present.</p>
//       <div className="data-transfer-actions"><button disabled={busy} onClick={exportBackup}>Export Full Backup (JSON)</button><label className="data-transfer-file">Restore Backup<input type="file" accept=".json,application/json" onChange={(e) => restoreBackup(e.target.files?.[0])} /></label></div>
//     </section>
//     {busy && <p className="data-transfer-progress">Working… {progress}</p>}
//     {message && <div className="data-transfer-success" role="status">{message}</div>}
//     {error && <div className="data-transfer-error" role="alert">{error}</div>}
//   </main>;
// }




import React, { useMemo, useState } from "react";
import { db } from "./firebase";
import { doc, getDoc, setDoc } from "firebase/firestore";
import {
  getClinicContext,
  getClinicRecords,
  saveClinicRecord,
  getHospitalRecords,
  saveHospitalRecord,
} from "./firestoreClinic";
import { readSpreadsheet } from "./importUtils";
import "./DataImportExport.css";

const DATASETS = [
  { id: "patients", label: "Patients" },
  { id: "appointments", label: "Hospital Appointments" },
  { id: "doctors", label: "Hospital Doctors" },
  { id: "employees", label: "Employees" },
  { id: "employeeAttendance", label: "Employee Attendance" },
  { id: "bills", label: "Bills / Billing" },
  { id: "inventory", label: "Inventory" },
];

const cleanRecord = (record) => {
  const copy = { ...record };
  delete copy.firestoreId;
  delete copy.ownerId;
  delete copy.createdAt;
  delete copy.updatedAt;
  delete copy.id;
  return copy;
};

const stable = (value) => {
  if (Array.isArray(value)) {
    return `[${value.map(stable).join(",")}]`;
  }

  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${stable(value[key])}`
      )
      .join(",")}}`;
  }

  return JSON.stringify(value);
};

const csvCell = (value) =>
  `"${String(value ?? "").replace(/"/g, '""')}"`;

function download(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = name;
  a.click();

  URL.revokeObjectURL(url);
}

function toCsv(records) {
  const fields = Array.from(
    new Set(records.flatMap((record) => Object.keys(record)))
  );

  return [
    fields.map(csvCell).join(","),
    ...records.map((record) =>
      fields
        .map((field) =>
          csvCell(
            typeof record[field] === "object" &&
              record[field] !== null
              ? JSON.stringify(record[field])
              : record[field]
          )
        )
        .join(",")
    ),
  ].join("\r\n");
}

// Hospital inventory document
const getInventoryDocument = async (context) => {
  if (!context?.hospitalId) {
    throw new Error("Hospital ID नहीं मिला.");
  }

  const ref = doc(
    db,
    "hospitals",
    context.hospitalId,
    "inventory",
    "current"
  );

  const snapshot = await getDoc(ref);

  return {
    ref,
    data: snapshot.exists() ? snapshot.data() : {},
    exists: snapshot.exists(),
  };
};

// Read selected module from Firebase
const getDatasetRecords = async (dataset) => {
  if (dataset === "inventory") {
    const context = await getClinicContext();
    const inventory = await getInventoryDocument(context);

    return Array.isArray(inventory.data.items)
      ? inventory.data.items
      : [];
  }

  return ["patients", "appointments", "doctors"].includes(dataset)
    ? getHospitalRecords(dataset)
    : getClinicRecords(dataset);
};

// Save regular module records
const saveDatasetRecord = (dataset, data, context) => {
  if (dataset === "patients") {
    const patientId = String(data.patientId || data["Patient ID"] || "").trim().toUpperCase();
    if (!patientId) throw new Error("Patient import requires a Patient ID column. Export the hospital patient list first so the Patient IDs remain unchanged.");
    return saveHospitalRecord("patients", patientId, {
      ...data,
      id: patientId,
      patientId,
      hospitalId: context.hospitalId,
      ownerId: context.ownerId,
    });
  }
  return ["appointments", "doctors"].includes(dataset)
    ? saveHospitalRecord(dataset, data.id || null, data)
    : saveClinicRecord(dataset, data.id || null, data, { context });
};

// Read Excel/CSV cell without case sensitivity
const readCell = (row, names, fallback = "") => {
  const wanted = names.map((name) => name.toLowerCase());

  const key = Object.keys(row || {}).find((item) =>
    wanted.includes(String(item).trim().toLowerCase())
  );

  return key === undefined ? fallback : row[key];
};

// Convert Excel row into inventory item
const inventoryItemFromRow = (row, index, ownerId) => {
  const name = String(
    readCell(
      row,
      ["Item Name", "Product Name", "Name", "Item", "Product"],
      ""
    )
  ).trim();

  if (!name) return null;

  const rawStock = readCell(
    row,
    [
      "Current Stock",
      "Stock",
      "Quantity",
      "Opening Stock",
      "Available Stock",
    ],
    0
  );

  const stock = Number(rawStock);

  const rawMinimum = readCell(
    row,
    ["Minimum Stock", "Reorder Level", "Min Stock"],
    0
  );

  const minimumStock = Number(rawMinimum);

  const id = String(
    readCell(
      row,
      ["Item ID", "Inventory ID", "SKU", "Code", "ID"],
      `IMP-${Date.now()}-${index + 1}`
    )
  ).trim();

  return {
    id,
    name,
    category:
      String(readCell(row, ["Category", "Type"], "General")).trim() ||
      "General",
    unit:
      String(readCell(row, ["Unit", "UOM"], "Piece")).trim() ||
      "Piece",
    openingStock:
      Number.isFinite(stock) && stock >= 0 ? stock : 0,
    stock:
      Number.isFinite(stock) && stock >= 0 ? stock : 0,
    minimumStock:
      Number.isFinite(minimumStock) && minimumStock >= 0
        ? minimumStock
        : 0,
    ownerId,
  };
};

// Add inventory items without replacing existing records
const saveInventoryItems = async (rows, context) => {
  const { ref, data } = await getInventoryDocument(context);

  const currentItems = Array.isArray(data.items)
    ? data.items
    : [];

  const merged = [...currentItems];

  let added = 0;
  let skipped = 0;

  rows.forEach((row, index) => {
    const item = inventoryItemFromRow(
      row,
      index,
      context.ownerId
    );

    if (!item) {
      skipped++;
      return;
    }

    const duplicate = merged.some(
      (existing) =>
        (existing.id &&
          String(existing.id).trim() === item.id) ||
        String(existing.name || "")
          .trim()
          .toLowerCase() === item.name.toLowerCase()
    );

    if (duplicate) {
      skipped++;
      return;
    }

    merged.push(item);
    added++;
  });

  if (added > 0 || !data.ownerId) {
    await setDoc(
      ref,
      {
        ...data,
        ownerId: context.ownerId,
        hospitalId: context.hospitalId,
        items: merged,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  }

  return { added, skipped };
};

export default function DataImportExport() {
  const [dataset, setDataset] = useState("patients");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");

  const selected = useMemo(
    () => DATASETS.find((item) => item.id === dataset),
    [dataset]
  );

  const chooseFile = async (nextFile) => {
    setFile(nextFile || null);
    setPreview([]);
    setMessage("");
    setError("");

    if (!nextFile) return;

    try {
      const rows = await readSpreadsheet(nextFile);

      setPreview(rows.slice(0, 5));
      setProgress(`${rows.length} rows detected`);
    } catch (e) {
      setError(e.message || "Could not read this file.");
    }
  };

  // Export selected module
  const exportSelected = async () => {
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const rows = await getDatasetRecords(dataset);

      download(
        `${dataset}-export-${new Date()
          .toISOString()
          .slice(0, 10)}.csv`,
        "\uFEFF" + toCsv(rows),
        "text/csv;charset=utf-8"
      );

      setMessage(
        `${rows.length} ${selected.label} records exported from Firebase.`
      );
    } catch (e) {
      setError(e.message || "Export failed.");
    } finally {
      setBusy(false);
    }
  };

  // Import selected module
  const importSelected = async () => {
    if (!file) return;

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const rows = await readSpreadsheet(file);

      if (!rows.length) {
        throw new Error("The selected file has no data rows.");
      }

      const context = await getClinicContext();

      // Special inventory import
      if (dataset === "inventory") {
        const result = await saveInventoryItems(rows, context);

        setMessage(
          `Inventory import complete: ${result.added} new items added; ${result.skipped} blank or duplicate rows skipped. Existing inventory and stock history were preserved.`
        );
      } else {
        const existing = await getDatasetRecords(dataset);

        const existingSet = new Set(
          existing.map((record) =>
            stable(cleanRecord(record))
          )
        );

        let added = 0;
        let skipped = 0;

        for (let i = 0; i < rows.length; i++) {
          const data = cleanRecord(rows[i]);

          if (
            !Object.keys(data).length ||
            existingSet.has(stable(data))
          ) {
            skipped++;
            continue;
          }

          await saveDatasetRecord(dataset, data, context);

          existingSet.add(stable(data));
          added++;

          if ((i + 1) % 20 === 0) {
            setProgress(
              `Processed ${i + 1} / ${rows.length}`
            );
          }
        }

        setMessage(
          `Import complete: ${added} new records added; ${skipped} empty or exact duplicate rows skipped. Existing Firebase records were not replaced or deleted.`
        );
      }

      setFile(null);
      setPreview([]);
      setProgress("");
    } catch (e) {
      setError(e.message || "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  // Full JSON backup
  const exportBackup = async () => {
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const context = await getClinicContext();

      const backup = {
        format: "NISS_MEDICAL_FIRESTORE_BACKUP",
        version: 1,
        exportedAt: new Date().toISOString(),
        projectId: "medical-e6c74",
        datasets: {},
      };

      for (const item of DATASETS) {
        backup.datasets[item.id] = await getDatasetRecords(
          item.id
        );
      }

      backup.clinic = {
        uid: context.uid,
        role: context.role,
      };

      download(
        `niss-medical-backup-${new Date()
          .toISOString()
          .slice(0, 10)}.json`,
        JSON.stringify(backup, null, 2),
        "application/json"
      );

      setMessage("Full JSON backup exported from Firebase.");
    } catch (e) {
      setError(e.message || "Backup export failed.");
    } finally {
      setBusy(false);
    }
  };

  // Restore JSON backup
  const restoreBackup = async (backupFile) => {
    if (!backupFile) return;

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const parsed = JSON.parse(await backupFile.text());

      if (
        parsed.format !== "NISS_MEDICAL_FIRESTORE_BACKUP" ||
        !parsed.datasets
      ) {
        throw new Error(
          "This is not a supported NISS Medical backup file."
        );
      }

      const context = await getClinicContext();

      let added = 0;
      let skipped = 0;

      for (const item of DATASETS) {
        const rows = Array.isArray(parsed.datasets[item.id])
          ? parsed.datasets[item.id]
          : [];

        if (item.id === "inventory") {
          const result = await saveInventoryItems(rows, context);
          added += result.added;
          skipped += result.skipped;
          continue;
        }

        const existing = await getDatasetRecords(item.id);

        const fingerprints = new Set(
          existing.map((record) =>
            stable(cleanRecord(record))
          )
        );

        for (const row of rows) {
          const data = cleanRecord(row);
          const fingerprint = stable(data);

          if (
            !Object.keys(data).length ||
            fingerprints.has(fingerprint)
          ) {
            skipped++;
            continue;
          }

          await saveDatasetRecord(item.id, data, context);

          fingerprints.add(fingerprint);
          added++;
        }
      }

      setMessage(
        `Restore finished: ${added} new records added; ${skipped} duplicates/empty rows skipped. No existing Firebase document was overwritten or deleted.`
      );
    } catch (e) {
      setError(e.message || "Backup restore failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="data-transfer-page">
      <div className="data-transfer-heading">
        <div>
          <span className="data-transfer-eyebrow">
            FIREBASE DATA TOOLS
          </span>

          <h1>Import & Export</h1>

          <p>
            Import records into Firebase or export your existing
            clinic data for reporting and backup.
          </p>
        </div>
      </div>

      <div className="data-transfer-notice">
        <strong>Data safety:</strong> Imports only add new documents.
        Exact duplicate rows are skipped. Existing Firebase records
        are never replaced or deleted by this screen.
      </div>

      <section className="data-transfer-card">
        <h2>Module Import / Export</h2>

        <label className="data-transfer-label">
          Select module
        </label>

        <select
          value={dataset}
          onChange={(e) => {
            setDataset(e.target.value);
            setFile(null);
            setPreview([]);
            setMessage("");
            setError("");
          }}
        >
          {DATASETS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>

        <div className="data-transfer-actions">
          <button disabled={busy} onClick={exportSelected}>
            Export {selected.label} CSV
          </button>

          <label className="data-transfer-file">
            Choose CSV / XLSX to Import
            <input
              type="file"
              accept=".csv,.xlsx,.txt"
              onChange={(e) =>
                chooseFile(e.target.files?.[0])
              }
            />
          </label>
        </div>

        {file && (
          <div className="data-transfer-preview">
            <strong>{file.name}</strong>
            <span>{progress}</span>

            <div className="data-transfer-table-wrap">
              <table>
                <thead>
                  <tr>
                    {Object.keys(preview[0] || {}).map((header) => (
                      <th key={header}>{header}</th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {preview.map((row, index) => (
                    <tr key={index}>
                      {Object.keys(preview[0] || {}).map((header) => (
                        <td key={header}>
                          {String(row[header] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button disabled={busy} onClick={importSelected}>
              Import into Firebase
            </button>
          </div>
        )}
      </section>

      <section className="data-transfer-card">
        <h2>Full Database Backup & Restore</h2>

        <p>
          Backup exports all supported modules into one JSON file.
          Restore adds records that are not already present.
        </p>

        <div className="data-transfer-actions">
          <button disabled={busy} onClick={exportBackup}>
            Export Full Backup (JSON)
          </button>

          <label className="data-transfer-file">
            Restore Backup
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) =>
                restoreBackup(e.target.files?.[0])
              }
            />
          </label>
        </div>
      </section>

      {busy && (
        <p className="data-transfer-progress">
          Working… {progress}
        </p>
      )}

      {message && (
        <div className="data-transfer-success" role="status">
          {message}
        </div>
      )}

      {error && (
        <div className="data-transfer-error" role="alert">
          {error}
        </div>
      )}
    </main>
  );
}
