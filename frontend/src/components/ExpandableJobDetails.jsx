import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Clock } from 'lucide-react';

/**
 * Reusable expandable Job Description & Skills block used across Recruiter, Candidate, and Admin portals.
 */
export default function ExpandableJobDetails({
  description,
  skills = [],
  experience,
  accent = 'blue',
  dark = false,
  showExperienceIcon = false,
}) {
  const [expanded, setExpanded] = useState(false);

  const safeDesc = description || 'Active organizational job requisition.';
  const hasLongDesc = safeDesc.length > 150 || safeDesc.includes('\n');
  const hasExtraSkills = skills.length > 5;
  const canExpand = hasLongDesc || hasExtraSkills;

  const btnColors = dark
    ? 'text-blue-300 hover:text-blue-200'
    : 'text-[#2563EB] hover:text-[#1D4ED8]';

  const visibleSkills = expanded ? skills : skills.slice(0, 5);

  return (
    <div className="space-y-2.5">
      <div>
        <p
          className={`text-[13px] leading-relaxed whitespace-pre-line ${
            dark ? 'text-slate-300 max-w-3xl' : 'text-[#64748B]'
          } ${
            !expanded
              ? 'line-clamp-3'
              : 'max-h-72 overflow-y-auto rc-scroll pr-2 rounded-[8px] p-3 border ' +
                (dark
                  ? 'bg-slate-800/70 border-slate-700 text-slate-200'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#111827]')
          }`}
        >
          {safeDesc}
        </p>

        {canExpand && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className={`mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium transition-colors ${btnColors}`}
          >
            {expanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show Less</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>View Full Job Description</span>
              </>
            )}
          </button>
        )}
      </div>

      {experience && (
        <div
          className={`flex items-center gap-1.5 text-[12px] ${
            dark ? 'text-slate-400' : 'text-[#64748B]'
          }`}
        >
          {showExperienceIcon && (
            <Clock className="w-3.5 h-3.5 text-[#94A3B8] flex-shrink-0" />
          )}
          <span>
            Experience Required:{' '}
            <span className={`font-medium ${dark ? 'text-slate-200' : 'text-[#111827]'}`}>
              {experience}
            </span>
          </span>
        </div>
      )}

      {skills.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {dark && (
            <span className="text-[12px] text-slate-400 font-medium mr-0.5">
              Required Skills:
            </span>
          )}
          {visibleSkills.map((s, idx) => (
            <span
              key={idx}
              className={`px-2 py-0.5 rounded-[6px] text-[11px] font-medium border ${
                dark
                  ? 'bg-slate-800 border-slate-700 text-slate-200'
                  : 'bg-[#F1F5F9] border-[#E2E8F0] text-[#111827]'
              }`}
            >
              {s}
            </span>
          ))}
          {!expanded && hasExtraSkills && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className={`px-1.5 py-0.5 text-[11px] font-medium hover:underline ${
                dark ? 'text-blue-300' : 'text-[#2563EB]'
              }`}
            >
              +{skills.length - 5} more
            </button>
          )}
        </div>
      )}
    </div>
  );
}
