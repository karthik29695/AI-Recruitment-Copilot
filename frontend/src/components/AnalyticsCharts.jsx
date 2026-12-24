import React, { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Cpu,
  ShieldCheck,
  Sparkles,
  Star,
  ArrowRight,
  Link2,
} from 'lucide-react';
import { submitFeedbackApi } from '../api/analytics';

/**
 * Interactive 11-Step End-to-End Recruitment Copilot Pipeline Stepper
 * Maps directly to Milestone 4 workflow:
 * Job Description -> Resume Upload -> Parsing -> Skills -> Matching -> Shortlisting ->
 * Interview Questions -> Voice Screening -> AI Evaluation -> Recruiter Dashboard -> Final Selection
 */
export function PipelineJourneyStepper({ workflowCounts = {}, onNavigate = null }) {
  const steps = [
    { key: 'job_descriptions', label: 'Job Desc', tab: 'jobs_posted' },
    { key: 'resumes_uploaded', label: 'Resume Upload', tab: 'applicants_matching' },
    { key: 'resumes_parsed', label: 'Parsing', tab: 'applicants_matching' },
    { key: 'skills_extracted', label: 'Skills', tab: 'interview_analytics' },
    { key: 'candidates_matched', label: 'Matching', tab: 'applicants_matching' },
    { key: 'shortlisted', label: 'Shortlisting', tab: 'applicants_matching' },
    { key: 'interview_questions', label: 'Questions', tab: 'applicants_matching' },
    { key: 'voice_screenings', label: 'Voice Screen', tab: 'interview_analytics' },
    { key: 'ai_evaluations', label: 'AI Evaluation', tab: 'interview_analytics' },
    { key: 'dashboard_reports', label: 'Dashboard', tab: 'interview_analytics' },
    { key: 'final_selected', label: 'Final Select', tab: 'ats_integrations' },
  ];

  return (
    <section className="rc-panel p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
        <div>
          <h3 className="text-[14px] font-semibold text-[#111827]">
            End-to-End Recruitment Copilot Pipeline
          </h3>
          <p className="text-[11px] text-[#64748B]">
            Live workflow telemetry from Job Description to Final Selection — click any stage to jump in.
          </p>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[#059669] border border-emerald-200 text-[10px] font-semibold">
          11-Stage Integrated Flow
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-11 gap-2">
        {steps.map((s, idx) => {
          const val = workflowCounts[s.key] ?? 0;
          const active = val > 0;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => onNavigate && onNavigate(s.tab)}
              className={`relative p-2.5 rounded-[8px] border text-left transition-colors group ${
                active
                  ? 'bg-[#EFF6FF]/60 border-blue-200 hover:bg-[#EFF6FF]'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] hover:bg-slate-100'
              }`}
              title={`Open ${s.label}`}
            >
              <div className="flex items-center justify-between text-[10px] text-[#64748B] font-semibold mb-1">
                <span>{idx + 1}</span>
                {idx < steps.length - 1 && (
                  <ArrowRight className="w-2.5 h-2.5 text-[#CBD5E1] hidden lg:block" />
                )}
              </div>
              <div className="text-[16px] font-bold text-[#111827] tabular-nums leading-tight">
                {val}
              </div>
              <div className="text-[10px] font-medium text-[#475569] truncate mt-0.5">
                {s.label}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Horizontal Hiring Funnel Bar Chart (pure Tailwind/SVG, zero dependencies).
 */
export function HiringFunnelChart({ funnel = [] }) {
  const maxVal = Math.max(1, ...funnel.map((f) => f.count || 0));
  const colorForStage = (stage) => {
    if (stage === 'Hired') return 'bg-[#059669]';
    if (stage === 'Offer Extended') return 'bg-emerald-500';
    if (stage === 'Shortlisted') return 'bg-[#2563EB]';
    if (stage === 'Rejected') return 'bg-[#DC2626]';
    return 'bg-blue-400';
  };

  return (
    <div className="space-y-2.5">
      {funnel.map((row) => {
        const widthPct = Math.round(((row.count || 0) / maxVal) * 100);
        return (
          <div key={row.stage} className="space-y-1">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-[#334155]">{row.stage}</span>
              <span className="text-[#64748B] tabular-nums">
                <strong className="text-[#111827]">{row.count}</strong> ({row.pct_of_total}%)
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#F1F5F9] overflow-hidden">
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
  const fills = ['#DC2626', '#D97706', '#2563EB', '#059669'];

  return (
    <div className="w-full">
      <svg viewBox="0 0 360 170" className="w-full h-44">
        {distribution.map((d, idx) => {
          const barW = 54;
          const gap = 28;
          const x = 28 + idx * (barW + gap);
          const barH = Math.round(((d.count || 0) / maxCount) * 110);
          const y = 132 - barH;
          return (
            <g key={d.bucket}>
              <rect x={x} y={22} width={barW} height={110} rx={6} fill="#F1F5F9" />
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={6}
                fill={fills[idx % fills.length]}
              />
              <text
                x={x + barW / 2}
                y={Math.max(y - 6, 15)}
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
                fill="#111827"
              >
                {d.count}
              </text>
              <text
                x={x + barW / 2}
                y={152}
                textAnchor="middle"
                fontSize="11"
                fill="#64748B"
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
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="space-y-2.5">
        <h4 className="text-[12px] font-semibold text-[#059669] uppercase tracking-wider">
          Top Matched Skills
        </h4>
        {matched.length === 0 ? (
          <p className="text-[12px] text-[#64748B]">No matched skill reports yet.</p>
        ) : (
          matched.slice(0, 7).map((item) => (
            <div key={item.skill} className="space-y-1">
              <div className="flex justify-between text-[12px]">
                <span className="text-[#111827] font-medium truncate pr-2">{item.skill}</span>
                <span className="text-[#059669] font-semibold tabular-nums">{item.count}</span>
              </div>
              <div className="h-2 rounded-full bg-emerald-50 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#059669]"
                  style={{ width: `${Math.round((item.count / maxM) * 100)}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>

      <div className="space-y-2.5">
        <h4 className="text-[12px] font-semibold text-[#D97706] uppercase tracking-wider">
          Top Skill Gaps Across Candidates
        </h4>
        {missing.length === 0 ? (
          <p className="text-[12px] text-[#64748B]">No skill gap reports yet.</p>
        ) : (
          missing.slice(0, 7).map((item) => (
            <div key={item.skill} className="space-y-1">
              <div className="flex justify-between text-[12px]">
                <span className="text-[#111827] font-medium truncate pr-2">{item.skill}</span>
                <span className="text-[#D97706] font-semibold tabular-nums">{item.count}</span>
              </div>
              <div className="h-2 rounded-full bg-amber-50 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#D97706]"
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
    conversational: 'bg-[#2563EB]',
    mcq: 'bg-[#0891B2]',
    coding: 'bg-[#059669]',
    voice_screening: 'bg-[#7C3AED]',
  };

  return (
    <div className="space-y-3">
      {modalities.map((m) => (
        <div key={m.key} className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-semibold text-[#111827]">{m.modality}</span>
            <span className="text-[#64748B] tabular-nums">
              {m.count} completed • <strong className="text-[#111827]">{m.avg_score}/100</strong>
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
            <div
              className={`h-full rounded-full ${palette[m.key] || 'bg-[#2563EB]'}`}
              style={{ width: `${Math.max(0, Math.min(100, m.avg_score || 0))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Compact live runtime status pills from GET /api/v1/system/status (safe: zero secrets exposed).
 */
export function SystemStatusBar({ status }) {
  if (!status) return null;
  return (
    <div className="rc-panel px-4 py-2.5 flex flex-wrap items-center gap-3 text-[11px] text-[#475569]">
      <span className="inline-flex items-center gap-1.5 font-semibold text-[#059669]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        API {status.status}
      </span>
      <span className="inline-flex items-center gap-1">
        <Database className="w-3.5 h-3.5 text-[#64748B]" />
        DB: <strong className="text-[#111827] uppercase">{status.database_dialect}</strong>
      </span>
      <span className="inline-flex items-center gap-1">
        <Cpu className="w-3.5 h-3.5 text-[#64748B]" />
        FAISS: <strong className="text-[#111827] tabular-nums">{status.vector_store_candidates}</strong> cands /{' '}
        <strong className="text-[#111827] tabular-nums">{status.vector_store_jobs}</strong> jobs
      </span>
      <span className="inline-flex items-center gap-1">
        <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
        LLM: <strong className="text-[#111827]">{status.llm_provider}</strong>
      </span>
      <span className="inline-flex items-center gap-1">
        <Link2 className="w-3.5 h-3.5 text-[#059669]" />
        ATS Active: <strong className="text-[#111827]">{status.active_ats_connectors}</strong>
      </span>
      <span className="inline-flex items-center gap-1 ml-auto">
        <ShieldCheck className="w-3.5 h-3.5 text-[#64748B]" />
        Rate Limit: <strong className="text-[#111827]">{status.rate_limiting_enabled ? 'On' : 'Off'}</strong>
      </span>
    </div>
  );
}

/**
 * Real User Satisfaction (1-5 Star CSAT) Feedback Widget — strictly persisted in DB, zero hardcoded ratings.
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
      setDoneMsg(res.message || 'Thank you for your feedback!');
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
    <form onSubmit={handleSubmit} className="rc-panel p-4 space-y-2.5 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[#111827]">Rate Your Recruitment Copilot Experience</span>
        <div className="flex items-center gap-1">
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
                  star <= (hover || rating) ? 'fill-amber-400 text-amber-400' : 'text-[#CBD5E1]'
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
            placeholder="Optional comment (what worked well or could improve?)"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="rc-input h-8 text-[12px] flex-1"
          />
          <button type="submit" disabled={submitting} className="rc-btn-primary h-8 px-3 text-[12px]">
            {submitting ? 'Sending...' : 'Submit Rating'}
          </button>
        </div>
      )}

      {doneMsg && <p className="text-[11px] font-medium text-[#059669]">{doneMsg}</p>}
      {errMsg && <p className="text-[11px] font-medium text-[#DC2626]">{errMsg}</p>}
    </form>
  );
}
