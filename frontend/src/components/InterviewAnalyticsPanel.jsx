import React, { useEffect, useState } from 'react';
import { Eye, X } from 'lucide-react';
import { getInterviewAnalyticsApi, getInterviewSessionApi } from '../api/interview';
import InterviewReportCard from './InterviewReportCard';

export default function InterviewAnalyticsPanel({ refreshTrigger = 0 }) {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedDetail, setSelectedDetail] = useState(null);

  useEffect(() => {
    loadAnalytics();
  }, [refreshTrigger]);

  async function loadAnalytics() {
    setLoading(true);
    try {
      const res = await getInterviewAnalyticsApi();
      setAnalytics(res);
    } catch (err) {
      console.warn('Could not load interview analytics:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleInspectSession(sessionId) {
    try {
      const detail = await getInterviewSessionApi(sessionId);
      setSelectedDetail(detail);
    } catch (err) {
      console.warn('Failed to load session transcript:', err);
    }
  }

  if (loading) {
    return (
      <div className="rc-panel p-6 text-center text-[13px] text-[#657780]">
        Loading stored interview analytics...
      </div>
    );
  }

  if (!analytics) return null;

  return (
    <div className="space-y-5">
      {/* Compact Metric Summary Strip */}
      <div className="rc-metric-strip grid-cols-2 lg:grid-cols-4">
        <div className="px-4 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#657780]">
            Completed Interviews
          </div>
          <div className="text-[22px] font-semibold text-[#20313B] mt-1 tabular-nums">
            {analytics.completed_sessions}
          </div>
          <span className="text-[11px] text-[#91A0A8]">
            {analytics.in_progress_sessions} in progress
          </span>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#657780]">
            Avg Overall Score
          </div>
          <div className="text-[22px] font-semibold text-[#176B87] mt-1 tabular-nums">
            {analytics.avg_overall_score}/100
          </div>
          <span className="text-[11px] text-[#91A0A8]">Persisted rubric composite</span>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#657780]">
            Avg Technical
          </div>
          <div className="text-[22px] font-semibold text-[#20313B] mt-1 tabular-nums">
            {analytics.avg_technical_score}%
          </div>
          <span className="text-[11px] text-[#91A0A8]">
            Problem solving: {analytics.avg_problem_solving_score}%
          </span>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#657780]">
            Interview Ready
          </div>
          <div className="text-[22px] font-semibold text-[#25836D] mt-1 tabular-nums">
            {analytics.readiness_breakdown?.['Interview Ready'] ?? 0}
          </div>
          <span className="text-[11px] text-[#91A0A8]">
            Promising: {analytics.readiness_breakdown?.Promising ?? 0}
          </span>
        </div>
      </div>

      {/* Role Breakdown & Recent Interview Records */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 rc-panel p-5 space-y-3">
          <h3 className="text-[14px] font-semibold text-[#20313B] pb-2.5 border-b border-[#DCE5E9]">
            Score Distribution by Role &amp; Difficulty
          </h3>
          {analytics.role_breakdown?.length === 0 ? (
            <p className="text-[12px] text-[#657780]">
              No completed official interview sessions yet.
            </p>
          ) : (
            <div className="divide-y divide-[#DCE5E9]">
              {analytics.role_breakdown.map((r) => (
                <div
                  key={r.job_title}
                  className="py-2.5 flex items-center justify-between text-[12px]"
                >
                  <div>
                    <div className="font-medium text-[#20313B]">{r.job_title}</div>
                    <div className="text-[11px] text-[#91A0A8]">{r.sessions} completed</div>
                  </div>
                  <span className="px-2 py-0.5 rounded-[6px] bg-[#EAF1F4] font-semibold text-[#176B87] tabular-nums">
                    {r.avg_score}/100
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2.5 border-t border-[#DCE5E9] flex flex-wrap gap-1.5 text-[11px]">
            {Object.entries(analytics.difficulty_breakdown || {}).map(([lvl, cnt]) => (
              <span
                key={lvl}
                className="px-2 py-0.5 rounded-[6px] bg-[#F7F9FA] text-[#657780] border border-[#DCE5E9]"
              >
                {lvl}: <strong className="text-[#20313B]">{cnt}</strong>
              </span>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rc-panel overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE5E9]">
            <h3 className="text-[14px] font-semibold text-[#20313B]">
              Interview Reports Ledger
            </h3>
          </div>
          {analytics.recent_records?.length === 0 ? (
            <p className="p-5 text-[12px] text-[#657780]">
              Completed official simulation reports will appear here automatically.
            </p>
          ) : (
            <div className="overflow-x-auto rc-scroll">
              <table className="rc-table text-[12px]">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Role</th>
                    <th className="text-center">Score</th>
                    <th className="text-center">Stage</th>
                    <th className="text-right">Report</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.recent_records.map((rec) => (
                    <tr key={rec.session_id}>
                      <td className="font-medium text-[#20313B]">{rec.candidate_name}</td>
                      <td className="text-[#657780]">
                        {rec.job_title} ({rec.difficulty})
                      </td>
                      <td className="text-center font-semibold text-[#176B87] tabular-nums">
                        {rec.overall_score}/100
                      </td>
                      <td className="text-center">
                        <span className="px-2 py-0.5 rounded-[6px] bg-[#EAF1F4] text-[#176B87] text-[11px] font-medium">
                          {rec.ats_status_after || rec.readiness_level}
                        </span>
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => handleInspectSession(rec.session_id)}
                          className="rc-btn-tertiary h-7 px-2 text-[#176B87]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {selectedDetail && (
        <div className="fixed inset-0 z-50 bg-[#20313B]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[12px] max-w-3xl w-full max-h-[88vh] overflow-y-auto rc-scroll shadow-popover border border-[#DCE5E9] p-5 space-y-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-[#DCE5E9]">
              <span className="text-[14px] font-semibold text-[#20313B]">
                Session #{selectedDetail.report.session_id} — Report &amp; Transcript
              </span>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="p-1 rounded-[6px] hover:bg-[#EAF1F4] text-[#657780]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <InterviewReportCard report={selectedDetail.report} turns={selectedDetail.turns} />
          </div>
        </div>
      )}
    </div>
  );
}
