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
      <div className="rc-panel p-8 text-center text-[13px] text-[#657780]">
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
        <div className="inline-flex items-center gap-1 bg-white p-1 rounded-[10px] border border-[#DCE5E9]">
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
                  ? 'bg-[#EAF1F4] text-[#176B87] font-semibold'
                  : 'text-[#657780] hover:text-[#20313B] hover:bg-[#F7F9FA]'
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
          <div className="rc-metric-strip grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
            <div className="px-5 py-4">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[#657780]">
                <span>Active Requisitions</span>
                <Briefcase className="w-3.5 h-3.5 text-[#91A0A8]" />
              </div>
              <div className="text-[22px] font-semibold text-[#20313B] mt-1 tabular-nums">
                {k.total_jobs}
              </div>
              <span className="text-[12px] text-[#657780]">{k.parsed_candidates} resumes parsed</span>
            </div>

            <div className="px-5 py-4">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[#657780]">
                <span>Applications / Match</span>
                <Users className="w-3.5 h-3.5 text-[#91A0A8]" />
              </div>
              <div className="text-[22px] font-semibold text-[#20313B] mt-1 tabular-nums">
                {k.total_applications}
              </div>
              <span className="text-[12px] text-[#25836D] font-medium">
                Avg match: {k.avg_match_score}% · Shortlisted: {k.shortlisted_or_hired}
              </span>
            </div>

            <div className="px-5 py-4">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[#657780]">
                <span>AI Interview &amp; Voice</span>
                <Mic className="w-3.5 h-3.5 text-[#91A0A8]" />
              </div>
              <div className="text-[22px] font-semibold text-[#176B87] mt-1 tabular-nums">
                {k.completed_interviews + k.completed_voice_screenings}
              </div>
              <span className="text-[12px] text-[#657780]">
                Interview: {k.avg_interview_score} · Voice: {k.avg_voice_score}
              </span>
            </div>

            <div className="px-5 py-4">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[#657780]">
                <span>User Satisfaction</span>
                <Star className="w-3.5 h-3.5 text-[#FFAB80]" />
              </div>
              <div className="text-[22px] font-semibold text-[#20313B] mt-1 tabular-nums">
                {k.avg_satisfaction_pct != null ? `${k.avg_satisfaction_pct}%` : '—'}
              </div>
              <span className="text-[12px] text-[#657780]">
                {k.feedback_count > 0
                  ? `${k.avg_rating}/5 from ${k.feedback_count} rating(s)`
                  : 'Submit rating below to track CSAT'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 rc-panel p-5 space-y-3">
              <h3 className="text-[14px] font-semibold text-[#20313B] pb-2.5 border-b border-[#DCE5E9]">
                Hiring Funnel Conversion
              </h3>
              <HiringFunnelChart funnel={overview.hiring_funnel} />
            </div>

            <div className="lg:col-span-6 rc-panel p-5 space-y-3">
              <h3 className="text-[14px] font-semibold text-[#20313B] pb-2.5 border-b border-[#DCE5E9]">
                Candidate–Job Match Score Distribution
              </h3>
              <ScoreHistogramChart distribution={overview.match_score_distribution} />
            </div>
          </div>

          {/* Per-Role Pipeline Velocity Table */}
          <div className="rc-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE5E9]">
              <h3 className="text-[14px] font-semibold text-[#20313B]">
                Role-Level Pipeline Performance
              </h3>
            </div>
            {overview.role_pipeline?.length === 0 ? (
              <p className="p-5 text-[12px] text-[#657780]">Post a job requisition to populate pipeline analytics.</p>
            ) : (
              <div className="overflow-x-auto rc-scroll">
                <table className="rc-table text-[12px]">
                  <thead>
                    <tr>
                      <th>Job Title</th>
                      <th>Department</th>
                      <th>Applicants</th>
                      <th>Avg Match</th>
                      <th>Interview Avg</th>
                      <th>Voice Avg</th>
                      <th>Shortlisted/Hired</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.role_pipeline.map((r) => (
                      <tr key={r.job_id}>
                        <td className="font-semibold text-[#20313B]">{r.job_title}</td>
                        <td className="text-[#657780]">{r.department}</td>
                        <td className="tabular-nums">{r.applicants}</td>
                        <td className="font-medium text-[#176B87] tabular-nums">{r.avg_match_score}%</td>
                        <td className="tabular-nums">
                          {r.avg_interview_score != null ? `${r.avg_interview_score}/100` : '—'}
                        </td>
                        <td className="tabular-nums">
                          {r.avg_voice_score != null ? `${r.avg_voice_score}/100` : '—'}
                        </td>
                        <td className="font-semibold text-[#25836D] tabular-nums">{r.shortlisted_count}</td>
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
            <h3 className="text-[14px] font-semibold text-[#20313B] pb-2.5 border-b border-[#DCE5E9]">
              Skill-Gap Intelligence Across Evaluated Candidates
            </h3>
            <SkillGapBarChart
              matched={overview.top_matched_skills}
              missing={overview.top_missing_skills}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 rc-panel p-5 space-y-3">
              <h3 className="text-[14px] font-semibold text-[#20313B] pb-2.5 border-b border-[#DCE5E9] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#176B87]" />
                <span>Assessment Modality Comparison</span>
              </h3>
              <ModalityBreakdownChart modalities={overview.assessment_modalities} />
            </div>

            <div className="lg:col-span-5 rc-panel p-5 space-y-4 text-[12px]">
              <h3 className="text-[14px] font-semibold text-[#20313B] pb-2.5 border-b border-[#DCE5E9] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#25836D]" />
                <span>ATS Integration Health</span>
              </h3>
              <div className="grid grid-cols-2 divide-x divide-[#DCE5E9] border border-[#DCE5E9] rounded-[10px] bg-[#F7F9FA]">
                <div className="px-4 py-3">
                  <div className="text-[11px] uppercase tracking-wider text-[#657780] font-medium">Total Sync Events</div>
                  <div className="text-[20px] font-semibold text-[#20313B] tabular-nums mt-0.5">
                    {overview.ats_summary?.total_events ?? 0}
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] uppercase tracking-wider text-[#657780] font-medium">Success Rate</div>
                  <div className="text-[20px] font-semibold text-[#25836D] tabular-nums mt-0.5">
                    {overview.ats_summary?.success_rate_pct ?? 100}%
                  </div>
                </div>
              </div>
              <div className="text-[#657780] space-y-1">
                <p>Outbound: <strong className="text-[#20313B]">{overview.ats_summary?.outbound_events ?? 0}</strong> · Inbound: <strong className="text-[#20313B]">{overview.ats_summary?.inbound_events ?? 0}</strong></p>
                <p>Last 24h events: <strong className="text-[#20313B]">{overview.ats_summary?.recent_24h_events ?? 0}</strong></p>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(overview.ats_summary?.active_providers || []).map((p) => (
                  <span key={p} className="px-2 py-0.5 rounded-[6px] bg-[#E8F4F0] text-[#25836D] border border-[#CBE4DC] text-[11px] font-medium capitalize">
                    {p.replace('_', ' ')}
                  </span>
                ))}
              </div>
              {fbSummary?.recent_comments?.length > 0 && (
                <div className="pt-3 border-t border-[#DCE5E9] space-y-2">
                  <div className="font-semibold text-[#20313B] text-[12px]">Recent User Feedback</div>
                  <div className="divide-y divide-[#DCE5E9]">
                    {fbSummary.recent_comments.slice(0, 3).map((fc, i) => (
                      <div key={i} className="py-2 text-[12px] text-[#657780]">
                        <span className="font-semibold text-[#8C4422]">{fc.rating}/5</span> · <span className="capitalize text-[#20313B]">{fc.role}</span>
                        {fc.comment ? ` — ${fc.comment}` : ''}
                      </div>
                    ))}
                  </div>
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

          <div className="rc-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE5E9] flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#176B87]" />
              <h3 className="text-[14px] font-semibold text-[#20313B]">
                Voice Screening Reports Ledger ({voiceSessions.length})
              </h3>
            </div>
            {voiceSessions.length === 0 ? (
              <p className="p-5 text-[12px] text-[#657780]">
                No voice screening sessions yet. Candidates can launch Voice Screening from their portal.
              </p>
            ) : (
              <div className="overflow-x-auto rc-scroll">
                <table className="rc-table text-[12px]">
                  <thead>
                    <tr>
                      <th>Candidate</th>
                      <th>Role</th>
                      <th>Technical</th>
                      <th>Communication</th>
                      <th>Confidence</th>
                      <th>Overall</th>
                      <th className="text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {voiceSessions.map((vs) => (
                      <tr key={vs.screening_id}>
                        <td className="font-medium text-[#20313B]">{vs.candidate_name}</td>
                        <td className="text-[#657780]">{vs.job_title}</td>
                        <td className="tabular-nums">{vs.technical_knowledge_score ?? '—'}</td>
                        <td className="tabular-nums">{vs.communication_skill_score ?? '—'}</td>
                        <td className="tabular-nums">{vs.confidence_score ?? '—'}</td>
                        <td className="font-semibold text-[#176B87] tabular-nums">
                          {vs.overall_score != null ? `${vs.overall_score}/100` : '—'}
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => handleInspectVoice(vs.screening_id)}
                            className="inline-flex items-center gap-1 text-[#176B87] font-medium hover:text-[#10566F] hover:underline"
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
                  className="rc-btn-secondary h-8 px-2.5 text-[12px]"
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
