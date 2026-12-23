import React, { useEffect, useState } from 'react';
import { BarChart3, Award, CheckCircle2, Users, Eye, X } from 'lucide-react';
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
      <div className="rc-panel p-6 text-center text-[13px] text-[#64748B]">
        Loading stored interview analytics...
      </div>
    );
  }

  if (!analytics) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rc-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
              Completed Interviews
            </span>
            <CheckCircle2 className="w-4 h-4 text-[#059669]" />
          </div>
          <div className="text-[24px] font-semibold text-[#111827] mt-1.5 tabular-nums">
            {analytics.completed_sessions}
          </div>
          <span className="text-[12px] text-[#64748B]">
            {analytics.in_progress_sessions} in progress
          </span>
        </div>

        <div className="rc-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
              Avg Overall Score
            </span>
            <Award className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div className="text-[24px] font-semibold text-[#2563EB] mt-1.5 tabular-nums">
            {analytics.avg_overall_score}/100
          </div>
          <span className="text-[12px] text-[#64748B]">Persisted rubric composite</span>
        </div>

        <div className="rc-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
              Avg Technical / Depth
            </span>
            <BarChart3 className="w-4 h-4 text-[#94A3B8]" />
          </div>
          <div className="text-[24px] font-semibold text-[#111827] mt-1.5 tabular-nums">
            {analytics.avg_technical_score}%
          </div>
          <span className="text-[12px] text-[#64748B]">
            Problem solving: {analytics.avg_problem_solving_score}%
          </span>
        </div>

        <div className="rc-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
              Interview Ready
            </span>
            <Users className="w-4 h-4 text-[#059669]" />
          </div>
          <div className="text-[24px] font-semibold text-[#059669] mt-1.5 tabular-nums">
            {analytics.readiness_breakdown?.['Interview Ready'] ?? 0}
          </div>
          <span className="text-[12px] text-[#64748B]">
            Promising: {analytics.readiness_breakdown?.Promising ?? 0}
          </span>
        </div>
      </div>

      {/* Role Breakdown & Recent Interview Records */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rc-panel p-5 space-y-3">
          <h3 className="text-[14px] font-semibold text-[#111827] pb-2.5 border-b border-[#E2E8F0]">
            Score Distribution by Role & Difficulty
          </h3>
          {analytics.role_breakdown?.length === 0 ? (
            <p className="text-[12px] text-[#64748B]">
              No completed AI interview sessions yet. Candidates can launch simulations from their portal.
            </p>
          ) : (
            <div className="space-y-2">
              {analytics.role_breakdown.map((r) => (
                <div
                  key={r.job_title}
                  className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between text-[12px]"
                >
                  <div>
                    <div className="font-semibold text-[#111827]">{r.job_title}</div>
                    <div className="text-[11px] text-[#64748B]">{r.sessions} completed</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] font-semibold text-[#2563EB] tabular-nums">
                    {r.avg_score}/100
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap gap-1.5 text-[11px]">
            {Object.entries(analytics.difficulty_breakdown || {}).map(([lvl, cnt]) => (
              <span
                key={lvl}
                className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]"
              >
                {lvl}: <strong>{cnt}</strong>
              </span>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rc-panel p-5 space-y-3">
          <h3 className="text-[14px] font-semibold text-[#111827] pb-2.5 border-b border-[#E2E8F0]">
            Stored Interview Reports & Analytics Ledger
          </h3>
          {analytics.recent_records?.length === 0 ? (
            <p className="text-[12px] text-[#64748B]">
              Completed simulation reports will appear here automatically.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="text-[#64748B] uppercase text-[10px] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2 pr-3">Candidate</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3 text-center">Score</th>
                    <th className="py-2 pr-3 text-center">ATS Stage</th>
                    <th className="py-2 text-right">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {analytics.recent_records.map((rec) => (
                    <tr key={rec.session_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 pr-3 font-medium text-[#111827]">{rec.candidate_name}</td>
                      <td className="py-2.5 pr-3 text-[#64748B]">
                        {rec.job_title} ({rec.difficulty})
                      </td>
                      <td className="py-2.5 pr-3 text-center font-semibold text-[#2563EB] tabular-nums">
                        {rec.overall_score}/100
                      </td>
                      <td className="py-2.5 pr-3 text-center">
                        <span className="px-2 py-0.5 rounded bg-[#EFF6FF] text-[#1D4ED8] text-[11px] font-medium">
                          {rec.ats_status_after || rec.readiness_level}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleInspectSession(rec.session_id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[11px] font-medium text-[#111827]"
                        >
                          <Eye className="w-3 h-3 text-[#2563EB]" />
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
        <div className="fixed inset-0 z-50 bg-[#111827]/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-[14px] max-w-3xl w-full max-h-[88vh] overflow-y-auto rc-scroll shadow-2xl border border-[#E2E8F0] p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <span className="text-[14px] font-semibold text-[#111827]">
                Session #{selectedDetail.report.session_id} — Full Report & Transcript
              </span>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="p-1 rounded hover:bg-[#F1F5F9] text-[#64748B]"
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
