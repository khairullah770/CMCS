"use client";

import { useEffect, useState } from "react";
import { Dashboard, Login } from "../components/ctms";
import { AuthProvider, useAuth } from "../lib/context/AuthContext";

function AppContent() {
  const { user, logout, isLoading } = useAuth();
  const [loggedIn, setLoggedIn] = useState(false);

  useEffect(() => {
    setLoggedIn(Boolean(user));
  }, [user]);

  // Show loading state while checking authentication
  if (isLoading) {
    return (
      <main className="app-loading" role="status" aria-live="polite">
        Loading CMCS workspace
      </main>
    );
  }

  // If user is authenticated, show dashboard
  if (user && loggedIn) {
    return (
      <Dashboard 
        user={{
          employeeId: user.employeeId,
          email: user.email,
          password: '', // Not needed anymore
          name: user.name,
          firstName: user.firstName,
          role: user.role,
          department: user.department,
        }} 
        onLogout={async () => {
          await logout();
          setLoggedIn(false);
        }}
      />
    );
  }

  // Show login screen
  return <Login onLogin={() => setLoggedIn(true)} />;
}

export default function Home() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
