import React from 'react';

/**
 * Compact, restrained linear progress indicator for compatibility and hiring scores.
 */
export default function ScoreBar({ value, max = 100, suffix = '%', size = 'sm', showLabel = true }) {
  const num = Number(value) || 0;
  const pct = Math.max(0, Math.min(100, (num / max) * 100));

  let barColor = 'bg-[#64748B]';
  let textColor = 'text-[#111827]';
  if (pct >= 70) {
    barColor = 'bg-[#059669]';
    textColor = 'text-[#059669]';
  } else if (pct >= 45) {
    barColor = 'bg-[#2563EB]';
    textColor = 'text-[#1D4ED8]';
  } else if (pct > 0) {
    barColor = 'bg-[#D97706]';
    textColor = 'text-[#D97706]';
  }

  return (
    <div className="flex items-center gap-2 min-w-[84px]">
      <div className={`flex-1 bg-[#F1F5F9] rounded-full overflow-hidden ${size === 'md' ? 'h-2' : 'h-1.5'}`}>
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && (
        <span className={`text-[12px] font-semibold tabular-nums whitespace-nowrap ${textColor}`}>
          {num}
          {suffix}
        </span>
      )}
    </div>
  );
}
