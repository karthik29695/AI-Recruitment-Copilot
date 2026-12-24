import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react';
import ScoreBar from './ScoreBar';

/**
 * Shared Interview Evaluation Report card (Ocean Blue × Cloud Gray × Papaya).
 */
export default function InterviewReportCard({ report, turns = null, compact = false }) {
  const [showTurns, setShowTurns] = useState(false);
  if (!report) return null;

  const readinessColors = {
    'Interview Ready': 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]',
    Promising: 'bg-[#EAF1F4] text-[#176B87] border-[#D0DFE5]',
    'Needs Preparation': 'bg-[#FBF1E4] text-[#B77932] border-[#EDD8BC]',
  };
  const badgeStyle =
    readinessColors[report.readiness_level] || 'bg-[#F7F9FA] text-[#657780] border-[#DCE5E9]';

  return (
    <div className="rc-panel p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-[#DCE5E9]">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-[15px] font-semibold text-[#20313B]">
              Interview Evaluation Report
            </h3>
            <span className={`px-2 py-0.5 rounded-[6px] text-[11px] font-medium border ${badgeStyle}`}>
              {report.readiness_level || report.status}
            </span>
          </div>
          <p className="text-[12px] text-[#657780] mt-0.5">
            {report.job_title} · {(report.interview_mode || 'conversational').toUpperCase()} · {report.difficulty} · {report.answered_questions}/{report.total_questions} answered
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {report.ats_status_after && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#EAF1F4] text-[#176B87] border border-[#D0DFE5]">
              <RefreshCw className="w-3 h-3" />
              ATS: {report.ats_status_after}
            </span>
          )}
          <div className="px-3 py-1 rounded-[8px] bg-[#EAF1F4] border border-[#DCE5E9] text-right tabular-nums">
            <span className="text-[10px] text-[#657780] block uppercase tracking-wider">Overall</span>
            <span className="text-[15px] font-semibold text-[#176B87]">{report.overall_score ?? 0}/100</span>
          </div>
        </div>
      </div>

      {/* Sub-score Progress Bars */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <ScoreBar label="Technical Accuracy" value={report.technical_score ?? 0} tone="ocean" />
        <ScoreBar label="Communication Clarity" value={report.communication_score ?? 0} tone="success" />
        <ScoreBar label="Problem Solving & Depth" value={report.problem_solving_score ?? 0} tone="papaya" />
      </div>

      {/* Summary & Hiring Recommendation */}
      <div className="bg-[#F7F9FA] p-3.5 rounded-[8px] border border-[#DCE5E9] space-y-1">
        <div className="flex items-center justify-between gap-2 text-[12px]">
          <span className="font-semibold text-[#20313B]">{report.hiring_recommendation}</span>
          {report.scoring_engine && (
            <span className="text-[11px] text-[#657780] font-mono">{report.scoring_engine}</span>
          )}
        </div>
        {report.report_summary && (
          <p className="text-[12px] text-[#657780] leading-relaxed">{report.report_summary}</p>
        )}
      </div>

      {!compact && (report.strengths?.length > 0 || report.improvement_areas?.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 border-t border-[#DCE5E9]">
          <div className="space-y-1.5 pt-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#25836D] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Key Strengths</span>
            </div>
            <ul className="text-[12px] text-[#20313B] space-y-1 list-disc pl-4">
              {report.strengths.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ul>
          </div>

          <div className="space-y-1.5 pt-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#B77932] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>Focus Areas</span>
            </div>
            <ul className="text-[12px] text-[#20313B] space-y-1 list-disc pl-4">
              {report.improvement_areas.map((a, idx) => (
                <li key={idx}>{a}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {Array.isArray(turns) && turns.length > 0 && (
        <div className="pt-2 border-t border-[#DCE5E9]">
          <button
            type="button"
            onClick={() => setShowTurns((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#176B87] hover:text-[#10566F]"
          >
            {showTurns ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showTurns ? 'Hide question evaluation' : `View question evaluation (${turns.length})`}</span>
          </button>

          {showTurns && (
            <div className="mt-3 divide-y divide-[#DCE5E9] border border-[#DCE5E9] rounded-[8px] overflow-hidden">
              {turns.map((t) => (
                <div key={t.turn_id} className="p-3.5 bg-white space-y-2 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#20313B]">
                      Q{t.question_index + 1} · {t.category} ({t.difficulty_level})
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#EAF1F4] font-semibold text-[#176B87] tabular-nums">
                      {t.score ?? '—'}/100
                    </span>
                  </div>
                  <p className="text-[#20313B] font-medium">{t.question_text}</p>
                  {t.candidate_answer && (
                    <div className="p-2.5 rounded-[6px] bg-[#F7F9FA] border border-[#DCE5E9] text-[#657780]">
                      <span className="text-[11px] font-medium text-[#657780] block mb-0.5">
                        {t.question_type === 'coding' ? 'Submitted Code' : t.question_type === 'mcq' ? 'Selected Option' : 'Answer'}
                      </span>
                      {t.question_type === 'coding' ? (
                        <pre className="text-[11px] font-mono overflow-x-auto text-[#20313B] whitespace-pre-wrap">{t.candidate_answer}</pre>
                      ) : (
                        <span className="text-[#20313B]">{t.candidate_answer}</span>
                      )}
                    </div>
                  )}
                  {t.execution_result && (
                    <div className="text-[11px] font-medium text-[#176B87]">
                      Tests passed: {t.execution_result.passed_count}/{t.execution_result.total_count}
                    </div>
                  )}
                  {t.feedback && (
                    <p className="text-[#657780]">
                      <strong className="text-[#20313B]">Evaluation:</strong> {t.feedback}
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
