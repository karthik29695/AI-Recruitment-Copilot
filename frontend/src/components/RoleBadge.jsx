import React from 'react';
import { ShieldCheck, Briefcase, UserCheck } from 'lucide-react';

export default function RoleBadge({ role }) {
  if (role === 'hr' || role === 'admin') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[11px] font-medium bg-[#F1F5F9] text-[#111827] border border-[#E2E8F0]">
        <ShieldCheck className="w-3.5 h-3.5 text-[#111827]" strokeWidth={1.75} />
        Admin
      </span>
    );
  }
  if (role === 'recruiter') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[11px] font-medium bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200">
        <Briefcase className="w-3.5 h-3.5 text-[#2563EB]" strokeWidth={1.75} />
        Talent Recruiter
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[11px] font-medium bg-emerald-50 text-[#059669] border border-emerald-200">
      <UserCheck className="w-3.5 h-3.5 text-[#059669]" strokeWidth={1.75} />
      Job Candidate
    </span>
  );
}
