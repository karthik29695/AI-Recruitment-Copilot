import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Clock } from 'lucide-react';

/**
 * Reusable expandable Job Description & Skills block used across Recruiter, Candidate, and HR portals.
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

  const btnColors = {
    blue: dark
      ? 'text-blue-300 hover:text-blue-200'
      : 'text-blue-600 hover:text-blue-800',
    emerald: 'text-emerald-700 hover:text-emerald-900',
    purple: 'text-purple-700 hover:text-purple-900',
  }[accent] || 'text-blue-600 hover:text-blue-800';

  const visibleSkills = expanded ? skills : skills.slice(0, 5);

  return (
    <div className="space-y-2.5">
      <div>
        <p
          className={`text-xs leading-relaxed whitespace-pre-line ${
            dark ? 'text-slate-300 max-w-3xl' : 'text-slate-600'
          } ${
            !expanded
              ? 'line-clamp-3'
              : 'max-h-72 overflow-y-auto pr-2 rounded-lg p-2.5 border ' +
                (dark
                  ? 'bg-slate-800/70 border-slate-700 text-slate-200'
                  : 'bg-slate-50/80 border-slate-200 text-slate-700')
          }`}
        >
          {safeDesc}
        </p>

        {canExpand && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className={`mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold transition-colors ${btnColors}`}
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
          className={`flex items-center gap-1.5 text-xs ${
            dark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {showExperienceIcon && <Clock className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />}
          <span>
            Experience Required:{' '}
            <strong className={dark ? 'text-slate-200' : 'text-slate-700'}>
              {experience}
            </strong>
          </span>
        </div>
      )}

      {skills.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {dark && (
            <span className="text-xs text-slate-400 font-semibold mr-1">
              Required Skills:
            </span>
          )}
          {visibleSkills.map((s, idx) => (
            <span
              key={idx}
              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                dark
                  ? 'bg-slate-800 border border-slate-700 text-slate-200'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {s}
            </span>
          ))}
          {!expanded && hasExtraSkills && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className={`px-1.5 py-0.5 text-[11px] font-semibold hover:underline ${
                dark ? 'text-blue-300' : 'text-slate-500 hover:text-slate-800'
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
