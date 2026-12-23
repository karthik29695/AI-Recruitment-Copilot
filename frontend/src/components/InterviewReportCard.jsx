import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react';
import ScoreBar from './ScoreBar';

/**
 * Shared Interview Report card displaying compiled overall/dimension scores,
 * readiness tier, strengths, improvement areas, ATS sync state, and optional turn breakdown.
 */
export default function InterviewReportCard({ report, turns = null, compact = false }) {
  const [showTurns, setShowTurns] = useState(false);
  if (!report) return null;

  const readinessColors = {
    'Interview Ready': 'bg-emerald-50 text-[#059669] border-emerald-200',
    Promising: 'bg-blue-50 text-[#1D4ED8] border-blue-200',
    'Needs Preparation': 'bg-amber-50 text-[#D97706] border-amber-200',
  };
  const badgeStyle =
    readinessColors[report.readiness_level] || 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]';

  return (
    <div className="rc-panel p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-[#E2E8F0]">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Award className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
            <h3 className="text-[15px] font-semibold text-[#111827]">
              AI Interview Evaluation Report
            </h3>
            <span className={`px-2 py-0.5 rounded-[6px] text-[11px] font-semibold border ${badgeStyle}`}>
              {report.readiness_level || report.status}
            </span>
          </div>
          <p className="text-[12px] text-[#64748B] mt-0.5">
            {report.job_title} • Format: {(report.interview_mode || 'conversational').toUpperCase()} • Difficulty: {report.difficulty} • {report.answered_questions}/{report.total_questions} answered
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {report.ats_status_after && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-[11px] font-medium bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200">
              <RefreshCw className="w-3 h-3" />
              ATS Stage: {report.ats_status_after}
            </span>
          )}
          <div className="px-3 py-1.5 rounded-[8px] bg-[#111827] text-white text-center tabular-nums">
            <span className="text-[10px] text-slate-300 block uppercase tracking-wider">Overall</span>
            <span className="text-[15px] font-semibold">{report.overall_score ?? 0}/100</span>
          </div>
        </div>
      </div>

      {/* Sub-score Progress Bars */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <ScoreBar label="Technical Accuracy" value={report.technical_score ?? 0} tone="blue" />
        <ScoreBar label="Communication Clarity" value={report.communication_score ?? 0} tone="emerald" />
        <ScoreBar label="Problem Solving & Depth" value={report.problem_solving_score ?? 0} tone="purple" />
      </div>

      {/* Summary & Hiring Recommendation */}
      <div className="bg-[#F8FAFC] p-3.5 rounded-[10px] border border-[#E2E8F0] space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[12px]">
          <span className="font-semibold text-[#111827] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>{report.hiring_recommendation}</span>
          </span>
          {report.scoring_engine && (
            <span className="text-[11px] text-[#64748B] font-mono">{report.scoring_engine}</span>
          )}
        </div>
        {report.report_summary && (
          <p className="text-[12px] text-[#64748B] leading-relaxed">{report.report_summary}</p>
        )}
      </div>

      {!compact && (report.strengths?.length > 0 || report.improvement_areas?.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-[10px] bg-emerald-50/40 border border-emerald-200/70 space-y-1.5">
            <div className="text-[12px] font-semibold text-[#059669] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Key Strengths</span>
            </div>
            <ul className="text-[12px] text-[#111827] space-y-1 list-disc pl-4">
              {report.strengths.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ul>
          </div>

          <div className="p-3.5 rounded-[10px] bg-amber-50/40 border border-amber-200/70 space-y-1.5">
            <div className="text-[12px] font-semibold text-[#D97706] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>Focus Areas</span>
            </div>
            <ul className="text-[12px] text-[#111827] space-y-1 list-disc pl-4">
              {report.improvement_areas.map((a, idx) => (
                <li key={idx}>{a}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {Array.isArray(turns) && turns.length > 0 && (
        <div className="pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => setShowTurns((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#2563EB] hover:text-[#1D4ED8]"
          >
            {showTurns ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showTurns ? 'Hide Question-by-Question Evaluation' : `View Question-by-Question Evaluation (${turns.length})`}</span>
          </button>

          {showTurns && (
            <div className="mt-3 space-y-3">
              {turns.map((t) => (
                <div key={t.turn_id} className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#111827]">
                      Q{t.question_index + 1} • {t.category} ({t.difficulty_level})
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] font-semibold text-[#2563EB] tabular-nums">
                      Score: {t.score ?? '—'}/100
                    </span>
                  </div>
                  <p className="text-[#111827] font-medium">{t.question_text}</p>
                  {t.candidate_answer && (
                    <div className="p-2.5 rounded-[8px] bg-white border border-[#E2E8F0] text-[#475569]">
                      <span className="text-[11px] font-semibold text-[#64748B] block mb-0.5">
                        {t.question_type === 'coding' ? 'Submitted Code:' : t.question_type === 'mcq' ? 'Selected Option:' : 'Answer:'}
                      </span>
                      {t.question_type === 'coding' ? (
                        <pre className="text-[11px] font-mono overflow-x-auto text-[#111827] whitespace-pre-wrap">{t.candidate_answer}</pre>
                      ) : (
                        <span>{t.candidate_answer}</span>
                      )}
                    </div>
                  )}
                  {t.execution_result && (
                    <div className="text-[11px] font-medium text-[#2563EB]">
                      Tests Passed: {t.execution_result.passed_count}/{t.execution_result.total_count}
                    </div>
                  )}
                  {t.feedback && (
                    <p className="text-[#64748B]">
                      <strong className="text-[#111827]">Evaluation:</strong> {t.feedback}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
