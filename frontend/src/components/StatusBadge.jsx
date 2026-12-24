import React from 'react';

const STATUS_STYLES = {
  Active: 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]',
  Shortlisted: 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]',
  'Offer Extended': 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]',
  Hired: 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]',
  Approved: 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]',
  Screened: 'bg-[#EAF1F4] text-[#176B87] border-[#D0DFE5]',
  'In Review': 'bg-[#EAF1F4] text-[#176B87] border-[#D0DFE5]',
  'Interview Scheduled': 'bg-[#FFF0E8] text-[#8C4422] border-[#FFD6C0]',
  Applied: 'bg-[#FBF1E4] text-[#B77932] border-[#EDD8BC]',
  Pending: 'bg-[#FBF1E4] text-[#B77932] border-[#EDD8BC]',
  Rejected: 'bg-[#F9EBEB] text-[#C45D5D] border-[#E7CACA]',
  'Not Applied': 'bg-[#F7F9FA] text-[#657780] border-[#DCE5E9]',
};

export default function StatusBadge({ status, className = '' }) {
  const label = status || 'Active';
  const style = STATUS_STYLES[label] || 'bg-[#F7F9FA] text-[#657780] border-[#DCE5E9]';

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[6px] text-[11px] font-medium border whitespace-nowrap ${style} ${className}`}
    >
      {label}
    </span>
  );
}
