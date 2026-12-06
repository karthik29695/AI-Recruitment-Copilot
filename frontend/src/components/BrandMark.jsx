import React from 'react';

export default function BrandMark({ dark = false, compact = false }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`w-8 h-8 rounded-[8px] flex items-center justify-center flex-shrink-0 border ${
          dark
            ? 'bg-[#2563EB] border-blue-500/40 text-white'
            : 'bg-[#111827] border-[#111827] text-white'
        }`}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 20 20"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M4 5.5C4 4.67157 4.67157 4 5.5 4H10.5C12.9853 4 15 6.01472 15 8.5C15 10.9853 12.9853 13 10.5 13H7.5V16H4V5.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M11.5 13L15.5 16"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col min-w-0">
          <span
            className={`text-[14px] font-semibold tracking-tight leading-tight truncate ${
              dark ? 'text-white' : 'text-[#111827]'
            }`}
          >
            Recruitment Copilot
          </span>
          <span
            className={`text-[11px] leading-tight truncate ${
              dark ? 'text-slate-400' : 'text-[#64748B]'
            }`}
          >
            Talent Intelligence
          </span>
        </div>
      )}
    </div>
  );
}
