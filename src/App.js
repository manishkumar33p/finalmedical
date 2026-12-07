// import React from "react";
// import { RouterProvider, createBrowserRouter } from "react-router-dom";
// import Home from "./Home/Home";
// import Appointment from "./Appointment/Appointment";
// import AppointmentDetails from "./Appointment/AppointmentDetails";
// import EmployeeAttendance from "./EmployeeAttendance/EmployeeAttendance";
// import Inventory from "./Inventory/Inventory";
// import OwnerDashboard from "./OwnerDashboard/OwnerDashboard";
// import PatientManagement from "./PatientManagement/PatientManagement";

// import ManagementLogin from "./ManagementLogin/ManagementLogin";
// import ProtectedRoute from "./ProtectedRoute";

// import PatientLogin from "./PatientLogin/PatientLogin";
// import PatientDashboard from "./PatientDashboard/PatientDashboard";
// import PatientProtectedRoute from "./PatientProtectedRoute";
// import HospitalManagementDashboard from "./ManagementDashboard/HospitalManagementDashboard";
// import CommonLayout from "./CommonNavbar/CommonLayout";
// import UserManagement from "./UserManagement";
import DataImportExport from "./DataImportExport";

// const router = createBrowserRouter([
//   // =================================
//   // PUBLIC WEBSITE
//   // =================================
//   {
//   path: "/",
//   element: (
//     <CommonLayout>
//       <Home />
//     </CommonLayout>
//   ),
// },
// // Vercel Firebase env update
//   // =================================
//   // MANAGEMENT LOGIN
//   // =================================
//   {
//     path: "/management-login",
//     element: <ManagementLogin />,
//   },

//   // =================================
//   // PROTECTED MANAGEMENT
//   // =================================
//   {
//   path: "/management-dashboard",
//   element: (
//     <CommonLayout>
//       <ProtectedRoute>
//         <HospitalManagementDashboard />
//       </ProtectedRoute>
//     </CommonLayout>
//   ),
// },

//   {
//   path: "/appointment",
//   element: (
//     <CommonLayout>
//       <ProtectedRoute>
//         <Appointment />
//       </ProtectedRoute>
//     </CommonLayout>
//   ),
// },

//  {
//   path: "/appointment-details",
//   element: (
//     <CommonLayout>
//       <ProtectedRoute>
//         <AppointmentDetails />
//       </ProtectedRoute>
//     </CommonLayout>
//   ),
// },

//   {
//   path: "/patient-management",
//   element: (
//     <CommonLayout>
//       <ProtectedRoute>
//         <PatientManagement />
//       </ProtectedRoute>
//     </CommonLayout>
//   ),
// },

//  {
//   path: "/employee-attendance",
//   element: (
//     <CommonLayout>
//       <ProtectedRoute>
//         <EmployeeAttendance />
//       </ProtectedRoute>
//     </CommonLayout>
//   ),
// },

//  {
//   path: "/inventory",
//   element: (
//     <CommonLayout>
//       <ProtectedRoute>
//         <Inventory />
//       </ProtectedRoute>
//     </CommonLayout>
//   ),
// },
//   {
//   path: "/owner-dashboard",
//   element: (
//     <CommonLayout>
//       <ProtectedRoute>
//         <OwnerDashboard />
//       </ProtectedRoute>
//     </CommonLayout>
//   ),
// },

//   // =================================
//   // PATIENT PORTAL LOGIN
//   // =================================
//  {
//   path: "/patient-login",
//   element: (
//     <CommonLayout>
//       <PatientLogin />
//     </CommonLayout>
//   ),
// },

//   // =================================
//   // PROTECTED PATIENT DASHBOARD
//   // =================================
//  {
//   path: "/patient-dashboard",
//   element: (
//     <CommonLayout>
//       <PatientProtectedRoute>
//         <PatientDashboard />
//       </PatientProtectedRoute>
//     </CommonLayout>
//   ),
// },
// ]);


// function App() {
//   return <RouterProvider router={router} />;
// }

// export default App;


import React from "react";
import { RouterProvider, createBrowserRouter } from "react-router-dom";
import Home from "./Home/Home";
import Appointment from "./Appointment/Appointment";
import AppointmentDetails from "./Appointment/AppointmentDetails";
import EmployeeAttendance from "./EmployeeAttendance/EmployeeAttendance";
import Inventory from "./Inventory/Inventory";
import OwnerDashboard from "./OwnerDashboard/OwnerDashboard";
import PatientManagement from "./PatientManagement/PatientManagement";

import ManagementLogin from "./ManagementLogin/ManagementLogin";
import ProtectedRoute from "./ProtectedRoute";

import PatientLogin from "./PatientLogin/PatientLogin";
import PatientDashboard from "./PatientDashboard/PatientDashboard";
import PatientProtectedRoute from "./PatientProtectedRoute";
import HospitalManagementDashboard from "./ManagementDashboard/HospitalManagementDashboard";
import CommonLayout from "./CommonNavbar/CommonLayout";
import UserManagement from "./UserManagement";
// import DataImportExport from "./DataImportExport";

const router = createBrowserRouter([
  // =================================
  // PUBLIC WEBSITE
  // =================================
  {
  path: "/",
  element: <ManagementLogin />,
},
// Vercel Firebase env update
  // =================================
  // MANAGEMENT LOGIN
  // =================================
  {
    path: "/management-login",
    element: <ManagementLogin />,
  },

  // =================================
  // PROTECTED MANAGEMENT
  // =================================
  {
  path: "/management-dashboard",
  element: (
    <ProtectedRoute allowedRoles={["superadmin"]}>
      <HospitalManagementDashboard />
    </ProtectedRoute>
  ),
},

  {
  path: "/appointment",
  element: (
    <CommonLayout>
      <ProtectedRoute allowedRoles={["owner", "employee"]}>
        <Appointment />
      </ProtectedRoute>
    </CommonLayout>
  ),
},

 {
  path: "/appointment-details",
  element: (
    <CommonLayout>
      <ProtectedRoute allowedRoles={["owner", "employee"]}>
        <AppointmentDetails />
      </ProtectedRoute>
    </CommonLayout>
  ),
},

  {
  path: "/patient-management",
  element: (
    <CommonLayout>
      <ProtectedRoute allowedRoles={["owner", "employee"]}>
        <PatientManagement />
      </ProtectedRoute>
    </CommonLayout>
  ),
},

 {
  path: "/employee-attendance",
  element: (
    <CommonLayout>
      <ProtectedRoute allowedRoles={["owner", "employee"]}>
        <EmployeeAttendance />
      </ProtectedRoute>
    </CommonLayout>
  ),
},

 {
  path: "/inventory",
  element: (
    <CommonLayout>
      <ProtectedRoute allowedRoles={["owner", "employee"]}>
        <Inventory />
      </ProtectedRoute>
    </CommonLayout>
  ),
},
  {
  path: "/owner-home",
  element: (
    <CommonLayout>
      <ProtectedRoute allowedRoles={["owner"]}>
        <Home />
      </ProtectedRoute>
    </CommonLayout>
  ),
},

  {
  path: "/owner-dashboard",
  element: (
    <CommonLayout>
      <ProtectedRoute allowedRoles={["owner"]}>
        <OwnerDashboard />
      </ProtectedRoute>
    </CommonLayout>
  ),
},

  { path: "/user-management", element: <CommonLayout><ProtectedRoute><UserManagement /></ProtectedRoute></CommonLayout> },
  { path: "/data-import-export", element: <CommonLayout><ProtectedRoute allowedRoles={["owner", "superadmin"]}><DataImportExport /></ProtectedRoute></CommonLayout> },

  // =================================
  // PATIENT PORTAL LOGIN
  // =================================
 {
  path: "/patient-login",
  element: (
    <CommonLayout>
      <PatientLogin />
    </CommonLayout>
  ),
},

  // =================================
  // PROTECTED PATIENT DASHBOARD
  // =================================
 {
  path: "/patient-dashboard",
  element: (
    <CommonLayout>
      <PatientProtectedRoute>
        <PatientDashboard />
      </PatientProtectedRoute>
    </CommonLayout>
  ),
},
]);


function App() {
  return <RouterProvider router={router} />;
}

export default App;





