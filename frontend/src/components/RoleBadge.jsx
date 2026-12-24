import React from 'react';
import { ShieldCheck, Briefcase, UserCheck } from 'lucide-react';

/**
 * Unified restrained role indicator — all three roles share the Ocean Blue × Cloud Gray identity.
 */
export default function RoleBadge({ role }) {
  if (role === 'hr' || role === 'admin') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#EAF1F4] text-[#20313B] border border-[#DCE5E9]">
        <ShieldCheck className="w-3.5 h-3.5 text-[#176B87]" strokeWidth={1.75} />
        Admin
      </span>
    );
  }
  if (role === 'recruiter') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#EAF1F4] text-[#176B87] border border-[#DCE5E9]">
        <Briefcase className="w-3.5 h-3.5 text-[#176B87]" strokeWidth={1.75} />
        Talent Recruiter
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#EAF1F4] text-[#20313B] border border-[#DCE5E9]">
      <UserCheck className="w-3.5 h-3.5 text-[#176B87]" strokeWidth={1.75} />
      Job Candidate
    </span>
  );
}
