import React, { useState } from 'react';
import { Star, ChevronRight } from 'lucide-react';
import { submitFeedbackApi } from '../api/analytics';

/**
 * Compact continuous horizontal 11-stage recruitment pipeline strip.
 * Single white surface with subtle vertical dividers (no 11 separate cards).
 */
export function PipelineJourneyStepper({ workflowCounts = {}, onNavigate = null }) {
  const steps = [
    { key: 'job_descriptions', label: 'Job Desc', tab: 'jobs_posted' },
    { key: 'resumes_uploaded', label: 'Uploaded', tab: 'applicants_matching' },
    { key: 'resumes_parsed', label: 'Parsed', tab: 'applicants_matching' },
    { key: 'skills_extracted', label: 'Skills', tab: 'interview_analytics' },
    { key: 'candidates_matched', label: 'Matched', tab: 'applicants_matching' },
    { key: 'shortlisted', label: 'Shortlisted', tab: 'applicants_matching' },
    { key: 'interview_questions', label: 'Questions', tab: 'applicants_matching' },
    { key: 'voice_screenings', label: 'Voice', tab: 'interview_analytics' },
    { key: 'ai_evaluations', label: 'Evaluated', tab: 'interview_analytics' },
    { key: 'dashboard_reports', label: 'Reports', tab: 'interview_analytics' },
    { key: 'final_selected', label: 'Selected', tab: 'ats_integrations', emphasize: true },
  ];

  // Highlight the furthest populated stage subtly with papaya indicator
  const lastActiveIdx = steps.reduce((acc, s, i) => ((workflowCounts[s.key] ?? 0) > 0 ? i : acc), -1);

  return (
    <section className="rc-panel overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[#DCE5E9] flex items-center justify-between gap-2 bg-[#F7F9FA]/70">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[#657780]">
            Hiring Pipeline Flow
          </h3>
          <span className="text-[11px] text-[#91A0A8] hidden sm:inline">
            11-stage live progression — click any stage to navigate
          </span>
        </div>
        {lastActiveIdx >= 0 && (
          <span className="rc-papaya-pill hidden sm:inline-flex">
            Current: {steps[lastActiveIdx].label}
          </span>
        )}
      </div>

      <div className="overflow-x-auto rc-scroll">
        <div className="flex items-stretch min-w-max lg:min-w-0 divide-x divide-[#DCE5E9]">
          {steps.map((s, idx) => {
            const val = workflowCounts[s.key] ?? 0;
            const isCurrent = idx === lastActiveIdx;
            const isPopulated = val > 0;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => onNavigate && onNavigate(s.tab)}
                className={`relative flex-1 min-w-[92px] px-3 py-3 text-left transition-colors hover:bg-[#EAF1F4]/50 ${
                  isCurrent ? 'bg-[#FFF0E8]/40' : 'bg-white'
                }`}
                title={`Open ${s.label}`}
              >
                {isCurrent && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-0 h-[2px] bg-[#FFAB80]"
                  />
                )}
                {!isCurrent && isPopulated && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-0 h-[2px] bg-[#176B87]/35"
                  />
                )}
                <div className="flex items-center justify-between text-[10px] text-[#91A0A8] tabular-nums">
                  <span>{String(idx + 1).padStart(2, '0')}</span>
                  {idx < steps.length - 1 && (
                    <ChevronRight className="w-3 h-3 text-[#C4D2D8]" />
                  )}
                </div>
                <div
                  className={`text-[18px] font-semibold tabular-nums leading-tight mt-0.5 ${
                    isCurrent
                      ? 'text-[#176B87]'
                      : isPopulated
                      ? 'text-[#20313B]'
                      : 'text-[#91A0A8]'
                  }`}
                >
                  {val}
                </div>
                <div className="text-[11px] font-medium text-[#657780] truncate mt-0.5">
                  {s.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/**
 * Horizontal Hiring Funnel Bar Chart (Ocean Blue × Cloud Gray × Papaya).
 */
export function HiringFunnelChart({ funnel = [] }) {
  const maxVal = Math.max(1, ...funnel.map((f) => f.count || 0));
  const colorForStage = (stage) => {
    if (stage === 'Hired' || stage === 'Offer Extended') return 'bg-[#25836D]';
    if (stage === 'Shortlisted') return 'bg-[#176B87]';
    if (stage === 'Interview Scheduled') return 'bg-[#FFAB80]';
    if (stage === 'Rejected') return 'bg-[#C45D5D]';
    return 'bg-[#2C829C]/75';
  };

  return (
    <div className="space-y-2.5">
      {funnel.map((row) => {
        const widthPct = Math.round(((row.count || 0) / maxVal) * 100);
        return (
          <div key={row.stage} className="space-y-1">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-[#20313B]">{row.stage}</span>
              <span className="text-[#657780] tabular-nums">
                <strong className="text-[#20313B] font-semibold">{row.count}</strong> ({row.pct_of_total}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#EAF1F4] overflow-hidden">
              <div
                className={`h-full rounded-full ${colorForStage(row.stage)} transition-all`}
                style={{ width: `${row.count > 0 ? Math.max(widthPct, 4) : 0}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Vertical SVG Histogram for Candidate-Job Match Score Buckets.
 */
export function ScoreHistogramChart({ distribution = [] }) {
  const maxCount = Math.max(1, ...distribution.map((d) => d.count || 0));
  const fills = ['#C45D5D', '#B77932', '#2C829C', '#176B87'];

  return (
    <div className="w-full">
      <svg viewBox="0 0 360 170" className="w-full h-44">
        <line x1="20" y1="132" x2="340" y2="132" stroke="#DCE5E9" strokeWidth="1" />
        {distribution.map((d, idx) => {
          const barW = 54;
          const gap = 28;
          const x = 28 + idx * (barW + gap);
          const barH = Math.round(((d.count || 0) / maxCount) * 104);
          const y = 132 - barH;
          return (
            <g key={d.bucket}>
              <rect x={x} y={28} width={barW} height={104} rx={4} fill="#EAF1F4" fillOpacity="0.65" />
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={4}
                fill={fills[idx % fills.length]}
              />
              <text
                x={x + barW / 2}
                y={Math.max(y - 6, 18)}
                textAnchor="middle"
                fontSize="12"
                fontWeight="600"
                fill="#20313B"
              >
                {d.count}
              </text>
              <text
                x={x + barW / 2}
                y={152}
                textAnchor="middle"
                fontSize="11"
                fill="#657780"
              >
                {d.bucket}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Ranked Matched vs Missing Skill Gap Bar Chart.
 */
export function SkillGapBarChart({ matched = [], missing = [] }) {
  const maxM = Math.max(1, ...matched.map((x) => x.count));
  const maxMiss = Math.max(1, ...missing.map((x) => x.count));

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 divide-y md:divide-y-0 md:divide-x divide-[#DCE5E9]">
      <div className="space-y-2.5">
        <h4 className="text-[11px] font-semibold text-[#25836D] uppercase tracking-wider">
          Top Matched Competencies
        </h4>
        {matched.length === 0 ? (
          <p className="text-[12px] text-[#657780]">No matched skill reports yet.</p>
        ) : (
          matched.slice(0, 7).map((item) => (
            <div key={item.skill} className="space-y-1">
              <div className="flex justify-between text-[12px]">
                <span className="text-[#20313B] font-medium truncate pr-2">{item.skill}</span>
                <span className="text-[#25836D] font-semibold tabular-nums">{item.count}</span>
              </div>
              <div className="h-1.5 rounded-full bg-[#E8F4F0] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#25836D]"
                  style={{ width: `${Math.round((item.count / maxM) * 100)}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>

      <div className="space-y-2.5 pt-4 md:pt-0 md:pl-6">
        <h4 className="text-[11px] font-semibold text-[#B77932] uppercase tracking-wider">
          Top Skill Gaps Across Candidates
        </h4>
        {missing.length === 0 ? (
          <p className="text-[12px] text-[#657780]">No skill gap reports yet.</p>
        ) : (
          missing.slice(0, 7).map((item) => (
            <div key={item.skill} className="space-y-1">
              <div className="flex justify-between text-[12px]">
                <span className="text-[#20313B] font-medium truncate pr-2">{item.skill}</span>
                <span className="text-[#B77932] font-semibold tabular-nums">{item.count}</span>
              </div>
              <div className="h-1.5 rounded-full bg-[#FBF1E4] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#B77932]"
                  style={{ width: `${Math.round((item.count / maxMiss) * 100)}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/**
 * Assessment Modality Score Comparison Chart (Open-Ended, MCQ, Coding, Voice Screening).
 */
export function ModalityBreakdownChart({ modalities = [] }) {
  const palette = {
    conversational: 'bg-[#176B87]',
    mcq: 'bg-[#2C829C]',
    coding: 'bg-[#25836D]',
    voice_screening: 'bg-[#FFAB80]',
  };

  return (
    <div className="divide-y divide-[#DCE5E9]">
      {modalities.map((m) => (
        <div key={m.key} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-[#20313B]">{m.modality}</span>
            <span className="text-[#657780] tabular-nums">
              {m.count} completed · <strong className="text-[#20313B]">{m.avg_score}/100</strong>
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#EAF1F4] overflow-hidden">
            <div
              className={`h-full rounded-full ${palette[m.key] || 'bg-[#176B87]'}`}
              style={{ width: `${Math.max(0, Math.min(100, m.avg_score || 0))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Compact technical status strip from GET /api/v1/system/status (single inline row, zero cards).
 */
export function SystemStatusBar({ status }) {
  if (!status) return null;
  const healthy = status.status === 'online';
  return (
    <div className="bg-white border border-[#DCE5E9] rounded-[8px] px-3.5 py-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#657780]">
      <span className="inline-flex items-center gap-1.5 font-medium text-[#20313B]">
        <span className={`w-1.5 h-1.5 rounded-full ${healthy ? 'bg-[#25836D]' : 'bg-[#B77932]'}`} />
        API {status.status}
      </span>
      <span className="hidden sm:inline text-[#DCE5E9]">|</span>
      <span>
        DB: <strong className="text-[#20313B] font-medium uppercase">{status.database_dialect}</strong>
      </span>
      <span className="hidden sm:inline text-[#DCE5E9]">|</span>
      <span className="tabular-nums">
        Index: <strong className="text-[#20313B] font-medium">{status.vector_store_candidates}</strong> candidates,{' '}
        <strong className="text-[#20313B] font-medium">{status.vector_store_jobs}</strong> jobs
      </span>
      <span className="hidden sm:inline text-[#DCE5E9]">|</span>
      <span>
        LLM: <strong className="text-[#20313B] font-medium">{status.llm_provider}</strong>
      </span>
      <span className="hidden sm:inline text-[#DCE5E9]">|</span>
      <span>
        ATS: <strong className="text-[#20313B] font-medium">{status.active_ats_connectors} active</strong>
      </span>
      <span className="ml-auto">
        Rate limit: <strong className="text-[#20313B] font-medium">{status.rate_limiting_enabled ? 'Enabled' : 'Off'}</strong>
      </span>
    </div>
  );
}

/**
 * Real User Satisfaction (1-5 Star CSAT) Feedback Widget — strictly persisted in DB.
 */
export function FeedbackWidget({ category = 'overall', onSubmitted = null }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [doneMsg, setDoneMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!rating) return;
    setSubmitting(true);
    setErrMsg('');
    try {
      const res = await submitFeedbackApi({ rating, category, comment });
      setDoneMsg(res.message || 'Feedback recorded.');
      setRating(0);
      setComment('');
      if (onSubmitted) onSubmitted();
    } catch (err) {
      setErrMsg(err.message || 'Could not submit feedback.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white border border-[#DCE5E9] rounded-[10px] px-4 py-3 space-y-2.5 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-[#20313B]">Rate your experience</span>
        <div className="flex items-center gap-0.5">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onMouseEnter={() => setHover(star)}
              onMouseLeave={() => setHover(0)}
              onClick={() => {
                setRating(star);
                setDoneMsg('');
              }}
              aria-label={`Rate ${star} stars`}
              className="p-0.5"
            >
              <Star
                className={`w-4 h-4 ${
                  star <= (hover || rating) ? 'fill-[#FFAB80] text-[#D97A4D]' : 'text-[#C4D2D8]'
                }`}
              />
            </button>
          ))}
        </div>
      </div>

      {rating > 0 && (
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            placeholder="Optional comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="rc-input h-8 text-[12px] flex-1"
          />
          <button type="submit" disabled={submitting} className="rc-btn-primary h-8 px-3 text-[12px]">
            {submitting ? 'Sending...' : 'Submit rating'}
          </button>
        </div>
      )}

      {doneMsg && <p className="text-[11px] font-medium text-[#25836D]">{doneMsg}</p>}
      {errMsg && <p className="text-[11px] font-medium text-[#C45D5D]">{errMsg}</p>}
    </form>
  );
}
