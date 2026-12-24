import React from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import AuthPage from './pages/AuthPage';
import HRDashboard from './pages/hr/HRDashboard';
import RecruiterDashboard from './pages/recruiter/RecruiterDashboard';
import CandidateDashboard from './pages/candidate/CandidateDashboard';

function MainLayout() {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F9FA] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-6 h-6 border-2 border-[#176B87] border-t-transparent rounded-full animate-spin" />
          <p className="text-[13px] font-medium text-[#657780]">
            Loading Recruitment Copilot...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthPage />;
  }

  return (
    <>
      {(user.role === 'hr' || user.role === 'admin') && <HRDashboard />}
      {user.role === 'recruiter' && <RecruiterDashboard />}
      {user.role === 'candidate' && <CandidateDashboard />}
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainLayout />
    </AuthProvider>
  );
}
