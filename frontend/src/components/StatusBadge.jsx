import React from 'react';

const STATUS_STYLES = {
  Active: 'bg-emerald-50 text-[#059669] border-emerald-200',
  Shortlisted: 'bg-emerald-50 text-[#059669] border-emerald-200',
  'Offer Extended': 'bg-emerald-50 text-[#059669] border-emerald-200',
  Approved: 'bg-emerald-50 text-[#059669] border-emerald-200',
  Screened: 'bg-blue-50 text-[#1D4ED8] border-blue-200',
  'In Review': 'bg-blue-50 text-[#1D4ED8] border-blue-200',
  Applied: 'bg-amber-50 text-[#D97706] border-amber-200',
  Pending: 'bg-amber-50 text-[#D97706] border-amber-200',
  Rejected: 'bg-red-50 text-[#DC2626] border-red-200',
  'Not Applied': 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]',
};

export default function StatusBadge({ status, className = '' }) {
  const label = status || 'Active';
  const style = STATUS_STYLES[label] || 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]';

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[6px] text-[11px] font-medium border whitespace-nowrap ${style} ${className}`}
    >
      {label}
    </span>
  );
}
