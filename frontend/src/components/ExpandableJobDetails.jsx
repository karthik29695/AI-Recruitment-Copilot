import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Clock } from 'lucide-react';

/**
 * Reusable compact expandable Job Description & Skills block used across all portals.
 */
export default function ExpandableJobDetails({
  description,
  skills = [],
  experience,
  showExperienceIcon = false,
  compact = false,
  maxSkills = 4,
}) {
  const [expanded, setExpanded] = useState(false);

  const safeDesc = description || 'Active organizational job requisition.';
  const hasLongDesc = safeDesc.length > 130 || safeDesc.includes('\n');
  const hasExtraSkills = skills.length > maxSkills;
  const canExpand = hasLongDesc || hasExtraSkills;

  const visibleSkills = expanded ? skills : skills.slice(0, maxSkills);

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div>
        <p
          className={`${compact ? 'text-[12px]' : 'text-[13px]'} leading-relaxed whitespace-pre-line text-[#657780] ${
            !expanded
              ? compact ? 'line-clamp-2' : 'line-clamp-2'
              : 'max-h-64 overflow-y-auto rc-scroll pr-2 rounded-[8px] p-3 border bg-[#F7F9FA] border-[#DCE5E9] text-[#20313B]'
          }`}
        >
          {safeDesc}
        </p>

        {canExpand && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-[#176B87] hover:text-[#10566F] transition-colors"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show less</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>View full description</span>
              </>
            )}
          </button>
        )}
      </div>

      {experience && (
        <div className="flex items-center gap-1.5 text-[12px] text-[#657780]">
          {showExperienceIcon && (
            <Clock className="w-3.5 h-3.5 text-[#91A0A8] flex-shrink-0" strokeWidth={1.75} />
          )}
          <span>
            Experience:{' '}
            <span className="font-medium text-[#20313B]">{experience}</span>
          </span>
        </div>
      )}

      {skills.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {visibleSkills.map((s, idx) => (
            <span
              key={idx}
              className="px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#EAF1F4]/70 border border-[#DCE5E9] text-[#20313B]"
            >
              {s}
            </span>
          ))}
          {!expanded && hasExtraSkills && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="px-1.5 py-0.5 text-[11px] font-medium text-[#176B87] hover:underline"
            >
              +{skills.length - maxSkills} more
            </button>
          )}
        </div>
      )}
    </div>
  );
}
