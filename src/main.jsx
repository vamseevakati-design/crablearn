import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import ErrorBoundary from "./ErrorBoundary";
import "../Sample.css";
import "./premium.css";
import "./push.css";
import "./admin-edit.css";
import "./admin-refresh.css";
import "./password-otp.css";
import "./zero-cost-auth.css";
import "flag-icons/css/flag-icons.min.css";
import "./auth-clean.css";
import "./workspace.css";
import "./classroom.css";
import "./meeting.css";
import "./admin-clean.css";
import "./typography.css";
import "./forms.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
