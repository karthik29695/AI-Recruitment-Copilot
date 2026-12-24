import React from 'react';

/**
 * Compact, restrained linear progress indicator for compatibility, hiring, and assessment scores.
 * Supports optional `label` for sub-score rows.
 */
export default function ScoreBar({
  label = null,
  value,
  max = 100,
  suffix = '%',
  size = 'sm',
  showLabel = true,
  tone = null,
}) {
  const num = Number(value) || 0;
  const pct = Math.max(0, Math.min(100, (num / max) * 100));

  let barColor = 'bg-[#2C829C]';
  let textColor = 'text-[#20313B]';
  if (tone === 'success' || (!tone && pct >= 75)) {
    barColor = 'bg-[#25836D]';
    textColor = 'text-[#25836D]';
  } else if (tone === 'ocean' || tone === 'blue' || (!tone && pct >= 45)) {
    barColor = 'bg-[#176B87]';
    textColor = 'text-[#176B87]';
  } else if (tone === 'papaya') {
    barColor = 'bg-[#FFAB80]';
    textColor = 'text-[#8C4422]';
  } else if (tone === 'warning' || (!tone && pct > 0)) {
    barColor = 'bg-[#B77932]';
    textColor = 'text-[#B77932]';
  }

  if (label) {
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-[#657780] font-medium">{label}</span>
          <span className={`font-semibold tabular-nums ${textColor}`}>
            {num}
            {suffix}
          </span>
        </div>
        <div className={`w-full bg-[#EAF1F4] rounded-full overflow-hidden ${size === 'md' ? 'h-2' : 'h-1.5'}`}>
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 min-w-[80px]">
      <div className={`flex-1 bg-[#EAF1F4] rounded-full overflow-hidden ${size === 'md' ? 'h-2' : 'h-1.5'}`}>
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
