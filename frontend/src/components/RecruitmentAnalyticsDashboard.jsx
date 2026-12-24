import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  Users,
  Award,
  Mic,
  FileSpreadsheet,
  Star,
  CheckCircle2,
  Eye,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  getAnalyticsOverviewApi,
  exportAnalyticsCsvApi,
  getSystemStatusApi,
  getFeedbackSummaryApi,
} from '../api/analytics';
import { listVoiceScreeningsApi, getVoiceScreeningApi } from '../api/voice';
import {
  HiringFunnelChart,
  ScoreHistogramChart,
  SkillGapBarChart,
  ModalityBreakdownChart,
  SystemStatusBar,
  FeedbackWidget,
} from './AnalyticsCharts';
import InterviewAnalyticsPanel from './InterviewAnalyticsPanel';
import VoiceScreeningReportCard from './VoiceScreeningReportCard';

/**
 * Unified Milestone 4 Recruitment Copilot Analytics & Reports Dashboard:
 *  - Sub-view 1: Executive Overview, Hiring Funnel, Match Distribution, Role Pipeline & CSV Export
 *  - Sub-view 2: Skill-Gap Analysis, Assessment Modalities & ATS Summary
 *  - Sub-view 3: Interview Analytics & Voice Screening Reports Ledger
 */
export default function RecruitmentAnalyticsDashboard({ refreshTrigger = 0 }) {
  const [subTab, setSubTab] = useState('overview'); // overview | insights | reports
  const [overview, setOverview] = useState(null);
  const [sysStatus, setSysStatus] = useState(null);
  const [fbSummary, setFbSummary] = useState(null);
  const [voiceSessions, setVoiceSessions] = useState([]);
  const [selectedVoiceDetail, setSelectedVoiceDetail] = useState(null);

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    loadAll();
  }, [refreshTrigger]);

  async function loadAll() {
    setLoading(true);
    try {
      const [ov, st, fb, vs] = await Promise.all([
        getAnalyticsOverviewApi(),
        getSystemStatusApi().catch(() => null),
        getFeedbackSummaryApi().catch(() => null),
        listVoiceScreeningsApi().catch(() => []),
      ]);
      setOverview(ov);
      setSysStatus(st);
      setFbSummary(fb);
      setVoiceSessions(vs || []);
    } catch (err) {
      console.warn('Could not load unified analytics:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const csvText = await exportAnalyticsCsvApi();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'recruitment_analytics_report.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.warn('Analytics CSV export failed:', err);
    } finally {
      setExporting(false);
    }
  }

  async function handleInspectVoice(screeningId) {
    try {
      const detail = await getVoiceScreeningApi(screeningId);
      setSelectedVoiceDetail(detail);
    } catch (err) {
      console.warn('Failed to fetch voice screening report:', err);
    }
  }

  if (loading) {
    return (
      <div className="rc-panel p-8 text-center text-[13px] text-[#64748B]">
        Loading unified recruitment analytics...
      </div>
    );
  }

  if (!overview) return null;
  const k = overview.kpis || {};

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white p-1 rounded-[10px] border border-[#E2E8F0]">
          {[
            { id: 'overview', label: 'Executive Funnel' },
            { id: 'insights', label: 'Skill Gaps & Modalities' },
            { id: 'reports', label: 'Interview & Voice Ledger' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-[7px] text-[12px] font-medium transition-colors ${
                subTab === t.id
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#64748B] hover:text-[#111827] hover:bg-[#F8FAFC]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={loadAll} className="rc-btn-secondary h-9 px-3 text-[12px]">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="rc-btn-primary h-9 px-3.5 text-[12px]"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{exporting ? 'Exporting...' : 'Export Analytics CSV'}</span>
          </button>
        </div>
      </div>

      {/* Live System Health Strip */}
      <SystemStatusBar status={sysStatus} />

      {/* SUB-TAB 1: EXECUTIVE OVERVIEW & HIRING FUNNEL */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rc-card p-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-[#64748B]">
                <span>Active Requisitions</span>
                <Briefcase className="w-4 h-4 text-[#2563EB]" />
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1 tabular-nums">
                {k.total_jobs}
              </div>
              <span className="text-[12px] text-[#64748B]">{k.parsed_candidates} resumes parsed</span>
            </div>

            <div className="rc-card p-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-[#64748B]">
                <span>Applications / Match</span>
                <Users className="w-4 h-4 text-[#059669]" />
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1 tabular-nums">
                {k.total_applications}
              </div>
              <span className="text-[12px] text-[#059669] font-medium">
                Avg match: {k.avg_match_score}% • Shortlisted: {k.shortlisted_or_hired}
              </span>
            </div>

            <div className="rc-card p-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-[#64748B]">
                <span>AI Interview &amp; Voice</span>
                <Mic className="w-4 h-4 text-[#7C3AED]" />
              </div>
              <div className="text-[24px] font-semibold text-[#7C3AED] mt-1 tabular-nums">
                {k.completed_interviews + k.completed_voice_screenings}
              </div>
              <span className="text-[12px] text-[#64748B]">
                Interview: {k.avg_interview_score} • Voice: {k.avg_voice_score}
              </span>
            </div>

            <div className="rc-card p-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-[#64748B]">
                <span>User Satisfaction</span>
                <Star className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1 tabular-nums">
                {k.avg_satisfaction_pct != null ? `${k.avg_satisfaction_pct}%` : '—'}
              </div>
              <span className="text-[12px] text-[#64748B]">
                {k.feedback_count > 0
                  ? `${k.avg_rating}/5 from ${k.feedback_count} rating(s)`
                  : 'Submit rating below to track CSAT'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 rc-panel p-5 space-y-3">
              <h3 className="text-[14px] font-semibold text-[#111827] pb-2 border-b border-[#E2E8F0]">
                Hiring Funnel Conversion
              </h3>
              <HiringFunnelChart funnel={overview.hiring_funnel} />
            </div>

            <div className="lg:col-span-6 rc-panel p-5 space-y-3">
              <h3 className="text-[14px] font-semibold text-[#111827] pb-2 border-b border-[#E2E8F0]">
                Candidate–Job Match Score Distribution
              </h3>
              <ScoreHistogramChart distribution={overview.match_score_distribution} />
            </div>
          </div>

          {/* Per-Role Pipeline Velocity Table */}
          <div className="rc-panel p-5 space-y-3">
            <h3 className="text-[14px] font-semibold text-[#111827] pb-2 border-b border-[#E2E8F0]">
              Role-Level Pipeline Performance
            </h3>
            {overview.role_pipeline?.length === 0 ? (
              <p className="text-[12px] text-[#64748B]">Post a job requisition to populate pipeline analytics.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="text-[#64748B] uppercase text-[10px] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="py-2 pr-3">Job Title</th>
                      <th className="py-2 pr-3">Department</th>
                      <th className="py-2 pr-3">Applicants</th>
                      <th className="py-2 pr-3">Avg Match</th>
                      <th className="py-2 pr-3">Interview Avg</th>
                      <th className="py-2 pr-3">Voice Avg</th>
                      <th className="py-2">Shortlisted/Hired</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {overview.role_pipeline.map((r) => (
                      <tr key={r.job_id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2 pr-3 font-semibold text-[#111827]">{r.job_title}</td>
                        <td className="py-2 pr-3 text-[#64748B]">{r.department}</td>
                        <td className="py-2 pr-3 tabular-nums">{r.applicants}</td>
                        <td className="py-2 pr-3 font-medium text-[#2563EB] tabular-nums">{r.avg_match_score}%</td>
                        <td className="py-2 pr-3 tabular-nums">
                          {r.avg_interview_score != null ? `${r.avg_interview_score}/100` : '—'}
                        </td>
                        <td className="py-2 pr-3 tabular-nums">
                          {r.avg_voice_score != null ? `${r.avg_voice_score}/100` : '—'}
                        </td>
                        <td className="py-2 font-semibold text-[#059669] tabular-nums">{r.shortlisted_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <FeedbackWidget category="dashboard" onSubmitted={loadAll} />
        </div>
      )}

      {/* SUB-TAB 2: SKILL GAPS, MODALITIES & ATS SUMMARY */}
      {subTab === 'insights' && (
        <div className="space-y-6">
          <div className="rc-panel p-5 space-y-4">
            <h3 className="text-[14px] font-semibold text-[#111827] pb-2 border-b border-[#E2E8F0]">
              Skill-Gap Intelligence Across Evaluated Candidates
            </h3>
            <SkillGapBarChart
              matched={overview.top_matched_skills}
              missing={overview.top_missing_skills}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 rc-panel p-5 space-y-3">
              <h3 className="text-[14px] font-semibold text-[#111827] pb-2 border-b border-[#E2E8F0] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#2563EB]" />
                <span>Assessment Modality Comparison</span>
              </h3>
              <ModalityBreakdownChart modalities={overview.assessment_modalities} />
            </div>

            <div className="lg:col-span-5 rc-panel p-5 space-y-3 text-[12px]">
              <h3 className="text-[14px] font-semibold text-[#111827] pb-2 border-b border-[#E2E8F0] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                <span>ATS Integration Health</span>
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[10px] uppercase text-[#64748B] font-semibold">Total Sync Events</div>
                  <div className="text-[20px] font-bold text-[#111827] tabular-nums">
                    {overview.ats_summary?.total_events ?? 0}
                  </div>
                </div>
                <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[10px] uppercase text-[#64748B] font-semibold">Success Rate</div>
                  <div className="text-[20px] font-bold text-[#059669] tabular-nums">
                    {overview.ats_summary?.success_rate_pct ?? 100}%
                  </div>
                </div>
              </div>
              <div className="text-[#475569] space-y-1">
                <p>Outbound: <strong>{overview.ats_summary?.outbound_events ?? 0}</strong> • Inbound: <strong>{overview.ats_summary?.inbound_events ?? 0}</strong></p>
                <p>Last 24h events: <strong>{overview.ats_summary?.recent_24h_events ?? 0}</strong></p>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(overview.ats_summary?.active_providers || []).map((p) => (
                  <span key={p} className="px-2 py-0.5 rounded bg-emerald-50 text-[#059669] border border-emerald-200 text-[11px] font-medium capitalize">
                    {p.replace('_', ' ')}
                  </span>
                ))}
              </div>
              {fbSummary?.recent_comments?.length > 0 && (
                <div className="pt-3 border-t border-[#E2E8F0] space-y-1.5">
                  <div className="font-semibold text-[#111827] text-[12px]">Recent User Feedback</div>
                  {fbSummary.recent_comments.slice(0, 3).map((fc, i) => (
                    <div key={i} className="p-2 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[11px]">
                      <span className="font-semibold text-amber-600">{fc.rating}/5</span> • <span className="capitalize">{fc.role}</span>
                      {fc.comment ? ` — ${fc.comment}` : ''}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: INTERVIEW & VOICE SCREENING REPORTS LEDGER */}
      {subTab === 'reports' && (
        <div className="space-y-6">
          <InterviewAnalyticsPanel refreshTrigger={refreshTrigger} />

          <div className="rc-panel p-5 space-y-3">
            <h3 className="text-[14px] font-semibold text-[#111827] pb-2 border-b border-[#E2E8F0] flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#7C3AED]" />
              <span>Voice Screening Reports Ledger ({voiceSessions.length})</span>
            </h3>
            {voiceSessions.length === 0 ? (
              <p className="text-[12px] text-[#64748B]">
                No voice screening sessions yet. Candidates can launch Voice Screening from their portal.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="text-[#64748B] uppercase text-[10px] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="py-2 pr-3">Candidate</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Technical</th>
                      <th className="py-2 pr-3">Communication</th>
                      <th className="py-2 pr-3">Confidence</th>
                      <th className="py-2 pr-3">Overall</th>
                      <th className="py-2 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {voiceSessions.map((vs) => (
                      <tr key={vs.screening_id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2 pr-3 font-medium text-[#111827]">{vs.candidate_name}</td>
                        <td className="py-2 pr-3 text-[#475569]">{vs.job_title}</td>
                        <td className="py-2 pr-3 tabular-nums">{vs.technical_knowledge_score ?? '—'}</td>
                        <td className="py-2 pr-3 tabular-nums">{vs.communication_skill_score ?? '—'}</td>
                        <td className="py-2 pr-3 tabular-nums">{vs.confidence_score ?? '—'}</td>
                        <td className="py-2 pr-3 font-semibold text-[#7C3AED] tabular-nums">
                          {vs.overall_score != null ? `${vs.overall_score}/100` : '—'}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleInspectVoice(vs.screening_id)}
                            className="inline-flex items-center gap-1 text-[#2563EB] font-medium hover:underline"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {selectedVoiceDetail && (
            <div className="space-y-2">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedVoiceDetail(null)}
                  className="rc-btn-secondary h-7 px-2.5 text-[11px]"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close Report</span>
                </button>
              </div>
              <VoiceScreeningReportCard
                report={selectedVoiceDetail.report}
                turns={selectedVoiceDetail.turns}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
