import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import DashboardShell from '../../components/DashboardShell';
import ExpandableJobDetails from '../../components/ExpandableJobDetails';
import StatusBadge from '../../components/StatusBadge';
import ScoreBar from '../../components/ScoreBar';
import InterviewReportCard from '../../components/InterviewReportCard';
import VoiceScreeningReportCard from '../../components/VoiceScreeningReportCard';
import RecruitmentAnalyticsDashboard from '../../components/RecruitmentAnalyticsDashboard';
import AssessmentBuilderPanel from '../../components/AssessmentBuilderPanel';
import AssessmentLeaderboardPanel from '../../components/AssessmentLeaderboardPanel';
import { PipelineJourneyStepper, SystemStatusBar } from '../../components/AnalyticsCharts';
import ATSIntegrationPanel from '../../components/ATSIntegrationPanel';
import {
  getAnalyticsOverviewApi,
  getCandidateConsolidatedReportApi,
  getSystemStatusApi,
} from '../../api/analytics';
import { syncMatchToATSApi } from '../../api/ats';
import {
  getHRAnalyticsApi,
  getHRRequisitionsApi,
  getHRCandidatesApi,
  updateHRCandidateStatusApi,
  deleteHRRequisitionApi,
  postHRRequisitionApi,
  uploadHRJDApi,
  getHRCandidateAnalysisApi,
} from '../../api/hr';
import {
  Users,
  CheckCircle2,
  Briefcase,
  Award,
  Search,
  Check,
  X,
  ShieldCheck,
  AlertCircle,
  Trash2,
  PlusCircle,
  FileUp,
  FileText,
  GraduationCap,
  BookmarkCheck,
  FolderGit2,
  Github,
  ExternalLink,
  BookOpen,
  HelpCircle,
  Eye,
  ArrowRight,
  Activity,
  BarChart3,
  Link2,
  Download,
  Printer,
} from 'lucide-react';

export default function HRDashboard() {
  const { user } = useAuth();

  // Tab State: 'dashboard' | 'requisitions' | 'approvals'
  const [activeTab, setActiveTab] = useState('dashboard');

  // Analytics State
  const [analytics, setAnalytics] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);
  const [copilotOverview, setCopilotOverview] = useState(null);
  const [systemStatus, setSystemStatus] = useState(null);
  const [assessmentSubTab, setAssessmentSubTab] = useState('builder');

  // Requisitions State
  const [requisitions, setRequisitions] = useState([]);
  const [loadingReqs, setLoadingReqs] = useState(false);
  const [reqSearch, setReqSearch] = useState('');
  const [reqDeptFilter, setReqDeptFilter] = useState('All');
  const [confirmDeleteJobId, setConfirmDeleteJobId] = useState(null);
  const [deletingJobId, setDeletingJobId] = useState(null);

  // Candidates / Approvals State
  const [candidates, setCandidates] = useState([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [candSearch, setCandSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [reqJobFilter, setReqJobFilter] = useState('All');
  const [updatingMatchId, setUpdatingMatchId] = useState(null);
  const [notification, setNotification] = useState(null);

  // Admin Candidate Dossier & Resume Modal State
  const [dossierRow, setDossierRow] = useState(null);
  const [dossierData, setDossierData] = useState(null);
  const [loadingDossier, setLoadingDossier] = useState(false);
  const [dossierError, setDossierError] = useState(null);

  // Admin Post Job / Upload JD Modal State
  const [showPostModal, setShowPostModal] = useState(false);
  const [postMode, setPostMode] = useState('form'); // 'form' | 'jd'
  const [postingJob, setPostingJob] = useState(false);
  const [jobForm, setJobForm] = useState({
    job_title: '',
    department: 'Engineering',
    required_skills: '',
    experience_required: '3+ years',
    job_description: '',
  });
  const [jdFile, setJdFile] = useState(null);
  const [jdRawText, setJdRawText] = useState('');

  useEffect(() => {
    loadAllData();
  }, []);

  async function loadAllData() {
    await Promise.all([loadAnalytics(), loadRequisitions(), loadCandidates(), loadCopilotTelemetry()]);
  }

  async function loadCopilotTelemetry() {
    try {
      const [ov, st] = await Promise.all([
        getAnalyticsOverviewApi().catch(() => null),
        getSystemStatusApi().catch(() => null),
      ]);
      if (ov) setCopilotOverview(ov);
      if (st) setSystemStatus(st);
    } catch {}
  }

  async function handleExportCandidateReport(jobId, candidateId, candName) {
    try {
      const report = await getCandidateConsolidatedReportApi(jobId, candidateId);
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(candName || 'candidate').toLowerCase().replace(/\s+/g, '_')}_evaluation_report.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.warn('Report export failed:', err);
    }
  }

  const handlePipelineNav = (tabKey) => {
    if (tabKey === 'jobs_posted') setActiveTab('requisitions');
    else if (tabKey === 'applicants_matching') setActiveTab('approvals');
    else setActiveTab(tabKey);
  };

  async function loadAnalytics() {
    setLoadingAnalytics(true);
    try {
      const data = await getHRAnalyticsApi();
      setAnalytics(data);
    } catch (err) {
      console.warn('Could not load HR analytics:', err);
    } finally {
      setLoadingAnalytics(false);
    }
  }

  async function loadRequisitions() {
    setLoadingReqs(true);
    try {
      const data = await getHRRequisitionsApi();
      setRequisitions(data || []);
    } catch (err) {
      console.warn('Could not load HR requisitions:', err);
    } finally {
      setLoadingReqs(false);
    }
  }

  async function loadCandidates() {
    setLoadingCandidates(true);
    try {
      const data = await getHRCandidatesApi();
      setCandidates(data || []);
    } catch (err) {
      console.warn('Could not load HR candidates:', err);
    } finally {
      setLoadingCandidates(false);
    }
  }

  async function handleStatusUpdate(matchId, newStatus, candidateName) {
    setUpdatingMatchId(matchId);
    setNotification(null);

    try {
      await updateHRCandidateStatusApi(matchId, newStatus);
      setDossierData((prev) =>
        prev && dossierRow?.match_id === matchId ? { ...prev, status: newStatus } : prev
      );
      setNotification({
        type: 'success',
        message: `Updated status for ${candidateName} to '${newStatus}' successfully.`,
      });
      await loadCandidates();
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.message || `Failed to update status for ${candidateName}.`,
      });
    } finally {
      setUpdatingMatchId(null);
    }
  }

  async function handleOpenDossier(candRow) {
    setDossierRow(candRow);
    setDossierData(null);
    setDossierError(null);
    setLoadingDossier(true);
    try {
      const data = await getHRCandidateAnalysisApi(candRow.job_id, candRow.candidate_id);
      setDossierData(data);
    } catch (err) {
      setDossierError(err.message || 'Failed to load candidate dossier and resume details.');
    } finally {
      setLoadingDossier(false);
    }
  }

  async function handleSyncMatchToATS(matchId, candidateName) {
    setUpdatingMatchId(matchId);
    setNotification(null);
    try {
      const logs = await syncMatchToATSApi(matchId);
      setNotification({
        type: 'success',
        message: `Synchronized ${candidateName} to ${Array.isArray(logs) ? logs.length : 1} ATS connector(s).`,
      });
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.message || `Failed to sync ${candidateName} to ATS.`,
      });
    } finally {
      setUpdatingMatchId(null);
    }
  }

  async function handleDeleteRequisition(jobId, jobTitle) {
    setDeletingJobId(jobId);
    setNotification(null);
    try {
      await deleteHRRequisitionApi(jobId);
      setConfirmDeleteJobId(null);
      setNotification({
        type: 'success',
        message: `Requisition '${jobTitle}' has been permanently removed from the database.`,
      });
      await loadAllData();
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.message || `Failed to remove requisition '${jobTitle}'.`,
      });
    } finally {
      setDeletingJobId(null);
    }
  }

  async function handlePostJobSubmit(e) {
    e.preventDefault();
    if (!jobForm.job_title.trim() || !jobForm.required_skills.trim()) {
      setNotification({
        type: 'error',
        message: 'Please provide both a job title and required skills.',
      });
      return;
    }

    setPostingJob(true);
    setNotification(null);
    try {
      const created = await postHRRequisitionApi({
        ...jobForm,
        company: user?.company_or_institution || analytics?.organization || undefined,
      });
      setShowPostModal(false);
      setJobForm({
        job_title: '',
        department: 'Engineering',
        required_skills: '',
        experience_required: '3+ years',
        job_description: '',
      });
      setNotification({
        type: 'success',
        message: `Job requisition '${created.job_title}' posted successfully.`,
      });
      setActiveTab('requisitions');
      await loadAllData();
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.message || 'Failed to post job requisition.',
      });
    } finally {
      setPostingJob(false);
    }
  }

  async function handleUploadJDSubmit(e) {
    e.preventDefault();
    if (!jdFile && !jdRawText.trim()) {
      setNotification({
        type: 'error',
        message: 'Please select a JD document (.pdf, .docx, .txt) or paste job description text.',
      });
      return;
    }

    setPostingJob(true);
    setNotification(null);
    try {
      const created = await uploadHRJDApi({ file: jdFile, rawText: jdRawText });
      setShowPostModal(false);
      setJdFile(null);
      setJdRawText('');
      setNotification({
        type: 'success',
        message: `Parsed & posted requisition '${created.job_title}' with ${
          created.required_skills?.length || 0
        } extracted skills.`,
      });
      setActiveTab('requisitions');
      await loadAllData();
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.message || 'Failed to parse and post JD.',
      });
    } finally {
      setPostingJob(false);
    }
  }

  // Filtered Requisitions
  const reqDepts = ['All', ...new Set(requisitions.map((r) => r.department).filter(Boolean))];
  const filteredReqs = requisitions.filter((r) => {
    const matchesSearch =
      (r.job_title || '').toLowerCase().includes(reqSearch.toLowerCase()) ||
      (r.department || '').toLowerCase().includes(reqSearch.toLowerCase()) ||
      (r.required_skills || '').toLowerCase().includes(reqSearch.toLowerCase());
    const matchesDept = reqDeptFilter === 'All' || r.department === reqDeptFilter;
    return matchesSearch && matchesDept;
  });

  // Filtered Candidates
  const filteredCandidates = candidates
    .filter((c) => {
      const matchesSearch =
        (c.name || '').toLowerCase().includes(candSearch.toLowerCase()) ||
        (c.job_title || '').toLowerCase().includes(candSearch.toLowerCase()) ||
        (c.email || '').toLowerCase().includes(candSearch.toLowerCase());
      const matchesStatus = statusFilter === 'All' || c.status === statusFilter;
      const matchesJob =
        reqJobFilter === 'All' || String(c.job_id) === String(reqJobFilter);
      return matchesSearch && matchesStatus && matchesJob;
    })
    .sort(
      (a, b) =>
        (b.hiring_score ?? 0) - (a.hiring_score ?? 0) ||
        (b.match_score ?? 0) - (a.match_score ?? 0)
    );

  const totalReqs = analytics?.total_requisitions ?? requisitions.length;
  const reqsSub = analytics?.requisitions_sub ?? 'Requisitions pipeline';
  const activeRecruiters = analytics?.active_recruiters ?? 0;
  const recruitersSub = analytics?.recruiters_sub ?? 'Recruiting team';
  const accuracy = analytics?.screening_accuracy ?? 'Ready';
  const accuracySub = analytics?.accuracy_sub ?? 'Resume parsing active';
  const atsStatus = analytics?.ats_status ?? 'Online';
  const atsSub = analytics?.ats_sub ?? 'Connected to system';
  const organizationName =
    analytics?.organization || user?.company_or_institution || 'Corporate Admin';

  // Real data summaries for Organization Overview
  const stageOrder = ['Applied', 'Screened', 'In Review', 'Interview Scheduled', 'Shortlisted', 'Offer Extended', 'Hired', 'Rejected'];
  const stageCounts = stageOrder.map((stage) => ({
    stage,
    count: candidates.filter((c) => c.status === stage).length,
  }));
  const totalEvaluated = candidates.length;

  const deptSummaryMap = requisitions.reduce((acc, req) => {
    const dept = req.department || 'General';
    if (!acc[dept]) {
      acc[dept] = { department: dept, roles: 0, applicants: 0 };
    }
    acc[dept].roles += 1;
    acc[dept].applicants += req.applicants_count || 0;
    return acc;
  }, {});
  const deptSummary = Object.values(deptSummaryMap);

  const navItems = [
    { id: 'dashboard', label: 'Admin Dashboard', icon: ShieldCheck },
    {
      id: 'requisitions',
      label: 'Job Requisitions',
      icon: Briefcase,
      count: requisitions.length,
    },
    {
      id: 'approvals',
      label: 'Ranking & Approvals',
      icon: Users,
      count: candidates.length,
    },
    { id: 'assessments', label: 'Assessments & Board', icon: Award },
    { id: 'interview_analytics', label: 'Analytics & Reports', icon: BarChart3 },
    { id: 'ats_integrations', label: 'ATS Integrations', icon: Link2 },
  ];

  return (
    <DashboardShell
      portalLabel="Admin Operations"
      navSectionLabel="Organization Control"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      pageTitle={`Welcome back, ${user?.full_name || 'Admin'}`}
      pageSubtitle={`Organization: ${organizationName} • Requisition oversight, candidate ranking & hiring approvals`}
      headerActions={
        <>
          <div className="inline-flex items-center gap-2 h-9 px-3 rounded-[8px] bg-white border border-[#E2E8F0] text-[12px] font-medium text-[#111827]">
            <span className="w-2 h-2 rounded-full bg-[#059669]" />
            <span>Platform Active</span>
            <span className="text-[#94A3B8]">•</span>
            <span className="text-[#64748B]">{atsStatus}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              setPostMode('form');
              setShowPostModal(true);
            }}
            className="rc-btn-primary"
          >
            <PlusCircle className="w-4 h-4" strokeWidth={1.75} />
            <span>Post New Requisition</span>
          </button>
        </>
      }
    >
      {/* Global Notification */}
      {notification && (
        <div
          className={`p-3.5 rounded-[10px] text-[13px] flex items-center justify-between gap-3 border ${
            notification.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#059669]'
              : 'bg-red-50 border-red-200 text-[#DC2626]'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{notification.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotification(null)}
            className="p-1 rounded hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: EXECUTIVE / ORGANIZATION OVERVIEW                                  */}
      {/* ========================================================================= */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {/* Metrics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rc-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Total Headcount Requisitions
                </span>
                <Briefcase className="w-4 h-4 text-[#94A3B8]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1.5 tabular-nums">
                {loadingAnalytics ? '—' : totalReqs}
              </div>
              <span className="text-[12px] text-[#059669] font-medium mt-0.5 inline-block">
                {reqsSub}
              </span>
            </div>

            <div className="rc-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Active Recruiters
                </span>
                <Users className="w-4 h-4 text-[#94A3B8]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1.5 tabular-nums">
                {loadingAnalytics ? '—' : activeRecruiters}
              </div>
              <span className="text-[12px] text-[#64748B] mt-0.5 inline-block">
                {recruitersSub}
              </span>
            </div>

            <div className="rc-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Screening Accuracy
                </span>
                <Award className="w-4 h-4 text-[#94A3B8]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1.5 tabular-nums">
                {loadingAnalytics ? '—' : accuracy}
              </div>
              <span className="text-[12px] text-[#059669] font-medium mt-0.5 inline-block">
                {accuracySub}
              </span>
            </div>

            <div className="rc-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  ATS Synchronization
                </span>
                <Activity className="w-4 h-4 text-[#059669]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1.5">
                {loadingAnalytics ? '—' : atsStatus}
              </div>
              <span className="text-[12px] text-[#64748B] mt-0.5 inline-block">
                {atsSub}
              </span>
            </div>
          </div>

          {/* Live System Health & 11-Step End-to-End Pipeline Stepper */}
          <SystemStatusBar status={systemStatus} />
          <PipelineJourneyStepper
            workflowCounts={copilotOverview?.workflow_counts || {}}
            onNavigate={handlePipelineNav}
          />

          {/* Organization Overview Grid (Real Data Only) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left (7 Cols): Recruitment Activity & Department Breakdown */}
            <div className="lg:col-span-7 space-y-6">
              {/* Candidate Screening Pipeline Distribution */}
              <section className="rc-panel p-6 space-y-4">
                <div className="flex items-center justify-between pb-3.5 border-b border-[#E2E8F0]">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[#111827]">
                      Candidate Evaluation Statistics
                    </h2>
                    <p className="text-[12px] text-[#64748B]">
                      Real-time distribution across {totalEvaluated} candidate evaluations
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('approvals')}
                    className="text-[12px] font-medium text-[#2563EB] hover:text-[#1D4ED8] inline-flex items-center gap-1"
                  >
                    <span>Approval Queue</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {loadingCandidates ? (
                  <div className="py-6 text-[12px] text-[#64748B]">
                    Loading evaluation statistics...
                  </div>
                ) : totalEvaluated === 0 ? (
                  <div className="py-6 text-[13px] text-[#64748B]">
                    No candidate evaluations recorded yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {stageCounts.map(({ stage, count }) => {
                      const pct =
                        totalEvaluated > 0
                          ? Math.round((count / totalEvaluated) * 100)
                          : 0;
                      return (
                        <div key={stage} className="space-y-1">
                          <div className="flex items-center justify-between text-[12px]">
                            <div className="flex items-center gap-2">
                              <StatusBadge status={stage} />
                            </div>
                            <span className="text-[#111827] font-medium tabular-nums">
                              {count}{' '}
                              <span className="text-[#64748B] font-normal">({pct}%)</span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                stage === 'Shortlisted' || stage === 'Offer Extended'
                                  ? 'bg-[#059669]'
                                  : stage === 'Rejected'
                                  ? 'bg-[#DC2626]'
                                  : stage === 'Applied'
                                  ? 'bg-[#D97706]'
                                  : 'bg-[#2563EB]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Department Requisition Summary Table */}
              <section className="rc-panel overflow-hidden">
                <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[#111827]">
                      Requisitions by Department
                    </h2>
                    <p className="text-[12px] text-[#64748B]">
                      Headcount distribution across {organizationName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('requisitions')}
                    className="text-[12px] font-medium text-[#2563EB] hover:text-[#1D4ED8] inline-flex items-center gap-1"
                  >
                    <span>Manage All</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {deptSummary.length === 0 ? (
                  <div className="py-8 px-6 text-center text-[13px] text-[#64748B]">
                    No active requisitions posted yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="rc-table">
                      <thead>
                        <tr>
                          <th>Department</th>
                          <th className="text-center">Open Requisitions</th>
                          <th className="text-center">Applicants</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {deptSummary.map((row) => (
                          <tr key={row.department}>
                            <td className="font-medium text-[#111827]">{row.department}</td>
                            <td className="text-center tabular-nums font-medium">
                              {row.roles}
                            </td>
                            <td className="text-center tabular-nums font-medium">
                              {row.applicants}
                            </td>
                            <td>
                              <StatusBadge status="Active" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>

            {/* Right (5 Cols): Organization Governance & System Status */}
            <div className="lg:col-span-5 space-y-6">
              <section className="rc-panel p-6 space-y-4">
                <div className="pb-3.5 border-b border-[#E2E8F0]">
                  <h2 className="text-[15px] font-semibold text-[#111827]">
                    Administrative Control Center
                  </h2>
                  <p className="text-[12px] text-[#64748B] mt-0.5">
                    Organization-wide recruitment governance for {organizationName}
                  </p>
                </div>

                <p className="text-[13px] text-[#64748B] leading-relaxed">
                  Oversee recruitment operations across departments. Publish or retire job requisitions, audit AI-ranked candidate dossiers, and issue final shortlisting, offer, or rejection decisions.
                </p>

                <div className="divide-y divide-[#E2E8F0] border-t border-[#E2E8F0]">
                  <div className="py-3 flex items-start gap-3">
                    <Briefcase className="w-4 h-4 text-[#2563EB] mt-0.5 flex-shrink-0" strokeWidth={1.75} />
                    <div>
                      <div className="text-[13px] font-semibold text-[#111827]">
                        Requisition Oversight
                      </div>
                      <p className="text-[12px] text-[#64748B] mt-0.5">
                        Track active positions and applicant volumes across departments.
                      </p>
                    </div>
                  </div>

                  <div className="py-3 flex items-start gap-3">
                    <Award className="w-4 h-4 text-[#2563EB] mt-0.5 flex-shrink-0" strokeWidth={1.75} />
                    <div>
                      <div className="text-[13px] font-semibold text-[#111827]">
                        Standardized Scoring
                      </div>
                      <p className="text-[12px] text-[#64748B] mt-0.5">
                        Audit compatibility scores and hiring indices before final approval.
                      </p>
                    </div>
                  </div>

                  <div className="py-3 flex items-start gap-3">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] mt-0.5 flex-shrink-0" strokeWidth={1.75} />
                    <div>
                      <div className="text-[13px] font-semibold text-[#111827]">
                        Approval Workflow
                      </div>
                      <p className="text-[12px] text-[#64748B] mt-0.5">
                        Shortlist qualified candidates, extend offers, or close evaluations.
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Compact Platform Status Panel */}
              <section className="rc-panel p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">
                    System Status
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#059669]">
                    <span className="w-2 h-2 rounded-full bg-[#059669]" />
                    {atsStatus}
                  </span>
                </div>
                <div className="divide-y divide-[#E2E8F0] text-[12px]">
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[#64748B]">ATS Synchronization</span>
                    <span className="font-medium text-[#111827]">{atsSub}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[#64748B]">Screening Engine</span>
                    <span className="font-medium text-[#111827]">{accuracySub}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[#64748B]">Organization Scope</span>
                    <span className="font-medium text-[#111827]">{organizationName}</span>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: JOB REQUISITIONS                                                   */}
      {/* ========================================================================= */}
      {activeTab === 'requisitions' && (
        <div className="space-y-5">
          {/* Search & Department Filters */}
          <div className="rc-panel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search requisitions by title, department, or required skills..."
                value={reqSearch}
                onChange={(e) => setReqSearch(e.target.value)}
                className="rc-input pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                {reqDepts.map((dept) => (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setReqDeptFilter(dept)}
                    className={`px-3 py-1.5 rounded-[8px] text-[12px] font-medium whitespace-nowrap transition-colors ${
                      reqDeptFilter === dept
                        ? 'bg-[#111827] text-white'
                        : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#111827] hover:bg-[#E2E8F0]/60'
                    }`}
                  >
                    {dept}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setPostMode('form');
                  setShowPostModal(true);
                }}
                className="rc-btn-primary flex-shrink-0"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Create Requisition</span>
              </button>
            </div>
          </div>

          {/* Requisitions Table */}
          {loadingReqs ? (
            <div className="rc-panel py-14 text-center text-[#64748B]">
              <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-[13px] font-medium">Loading organization requisitions...</p>
            </div>
          ) : filteredReqs.length === 0 ? (
            <div className="rc-panel p-12 text-center space-y-2">
              <Briefcase className="w-8 h-8 text-[#94A3B8] mx-auto" strokeWidth={1.5} />
              <h3 className="font-semibold text-[#111827] text-[15px]">
                No Requisitions Found
              </h3>
              <p className="text-[13px] text-[#64748B] max-w-md mx-auto">
                No active job requisitions currently match your filter criteria.
              </p>
            </div>
          ) : (
            <div className="rc-panel overflow-hidden">
              <div className="overflow-x-auto">
                <table className="rc-table">
                  <thead>
                    <tr>
                      <th className="w-20">Req ID</th>
                      <th className="min-w-[300px]">Requisition & Description</th>
                      <th>Company & Dept</th>
                      <th className="text-center">Applicants</th>
                      <th>Created</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReqs.map((req) => {
                      const skills = (req.required_skills || '')
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean);

                      return (
                        <tr key={req.job_id} className="align-top">
                          <td className="py-4 text-[12px] font-mono text-[#64748B]">
                            #{req.job_id}
                          </td>
                          <td className="py-4">
                            <div className="font-semibold text-[#111827] text-[14px] mb-1.5">
                              {req.job_title}
                            </div>
                            <ExpandableJobDetails
                              description={
                                req.job_description ||
                                'Active organizational requisition managed by talent acquisition.'
                              }
                              skills={skills}
                              experience={req.experience_required}
                            />
                          </td>
                          <td className="py-4">
                            <div className="flex flex-col items-start gap-1.5">
                              {req.company && (
                                <span className="text-[11px] font-medium text-[#111827] bg-[#F1F5F9] px-2 py-0.5 rounded-[6px] border border-[#E2E8F0]">
                                  {req.company}
                                </span>
                              )}
                              <span className="text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] px-2 py-0.5 rounded-[6px] border border-blue-200">
                                {req.department || 'Engineering'}
                              </span>
                            </div>
                          </td>
                          <td className="py-4 text-center">
                            <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-[6px] bg-[#F1F5F9] border border-[#E2E8F0] text-[12px] font-semibold text-[#111827] tabular-nums">
                              {req.applicants_count}
                            </span>
                          </td>
                          <td className="py-4 text-[12px] text-[#64748B] whitespace-nowrap">
                            {req.created_at
                              ? new Date(req.created_at).toLocaleDateString()
                              : 'Recently'}
                          </td>
                          <td className="py-4 text-right whitespace-nowrap">
                            {confirmDeleteJobId === req.job_id ? (
                              <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 px-2 py-1 rounded-[8px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteRequisition(req.job_id, req.job_title)
                                  }
                                  disabled={deletingJobId === req.job_id}
                                  className="px-2 py-0.5 rounded-[6px] bg-[#DC2626] hover:bg-red-700 text-white text-[11px] font-medium transition-colors disabled:opacity-50"
                                >
                                  {deletingJobId === req.job_id ? 'Removing...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteJobId(null)}
                                  disabled={deletingJobId === req.job_id}
                                  className="px-2 py-0.5 rounded-[6px] bg-white hover:bg-[#F8FAFC] text-[#111827] border border-[#E2E8F0] text-[11px] font-medium"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteJobId(req.job_id)}
                                title="Remove job requisition"
                                className="rc-btn-destructive h-8 px-2.5 text-[12px]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: CANDIDATE RANKING & APPROVALS                                      */}
      {/* ========================================================================= */}
      {activeTab === 'approvals' && (
        <div className="space-y-5">
          {/* Search & Status Filters */}
          <div className="rc-panel p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search candidates by name, email, or applied role..."
                value={candSearch}
                onChange={(e) => setCandSearch(e.target.value)}
                className="rc-input pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {requisitions.length > 0 && (
                <select
                  value={reqJobFilter}
                  onChange={(e) => setReqJobFilter(e.target.value)}
                  className="h-9 px-3 rounded-[8px] text-[12px] font-medium border border-[#E2E8F0] bg-[#F8FAFC] text-[#111827] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
                >
                  <option value="All">All Requisitions</option>
                  {requisitions.map((r) => (
                    <option key={r.job_id} value={String(r.job_id)}>
                      {r.job_title}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
                {[
                  'All',
                  'Applied',
                  'Screened',
                  'Shortlisted',
                  'Offer Extended',
                  'Hired',
                  'Rejected',
                ].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1.5 rounded-[8px] text-[12px] font-medium whitespace-nowrap transition-colors ${
                      statusFilter === st
                        ? 'bg-[#111827] text-white'
                        : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#111827] hover:bg-[#E2E8F0]/60'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Candidate Approvals Table */}
          {loadingCandidates ? (
            <div className="rc-panel py-14 text-center text-[#64748B]">
              <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-[13px] font-medium">Loading candidate approval pool...</p>
            </div>
          ) : filteredCandidates.length === 0 ? (
            <div className="rc-panel p-12 text-center space-y-2">
              <Users className="w-8 h-8 text-[#94A3B8] mx-auto" strokeWidth={1.5} />
              <h3 className="font-semibold text-[#111827] text-[15px]">
                No Candidates Found
              </h3>
              <p className="text-[13px] text-[#64748B] max-w-md mx-auto">
                No candidate applications currently match your filter criteria.
              </p>
            </div>
          ) : (
            <div className="rc-panel overflow-hidden">
              <div className="overflow-x-auto">
                <table className="rc-table">
                  <thead>
                    <tr>
                      <th className="w-14 text-center">Rank</th>
                      <th>Candidate</th>
                      <th>Applied Role & Dept</th>
                      <th className="min-w-[130px]">Compatibility</th>
                      <th className="text-center">Hiring Score</th>
                      <th className="text-center">Status</th>
                      <th className="text-right">Admin Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCandidates.map((cand, idx) => {
                      const isUpdating = updatingMatchId === cand.match_id;

                      return (
                        <tr key={cand.match_id}>
                          <td className="text-center">
                            <span
                              className={`inline-flex items-center justify-center w-7 h-7 rounded-[6px] text-[12px] font-semibold tabular-nums border ${
                                idx === 0
                                  ? 'bg-amber-50 text-[#D97706] border-amber-200'
                                  : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]'
                              }`}
                            >
                              #{idx + 1}
                            </span>
                          </td>

                          <td>
                            <button
                              type="button"
                              onClick={() => handleOpenDossier(cand)}
                              className="text-left group"
                            >
                              <div className="font-semibold text-[#111827] group-hover:text-[#2563EB] text-[13px] transition-colors">
                                {cand.name}
                              </div>
                            </button>
                            <div className="text-[#64748B] text-[11px]">{cand.email}</div>
                            {cand.education && (
                              <div className="text-[#94A3B8] text-[11px] mt-0.5 truncate max-w-xs">
                                {cand.education}
                              </div>
                            )}
                          </td>

                          <td>
                            <div className="font-medium text-[#111827] text-[13px]">
                              {cand.job_title}
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              {cand.company && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#F1F5F9] text-[#111827] border border-[#E2E8F0]">
                                  {cand.company}
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200">
                                {cand.department}
                              </span>
                            </div>
                          </td>

                          <td>
                            <ScoreBar value={cand.match_score} />
                          </td>

                          <td className="text-center">
                            <span className="inline-block px-2 py-0.5 rounded-[6px] text-[12px] font-semibold bg-[#F8FAFC] text-[#111827] border border-[#E2E8F0] tabular-nums">
                              {cand.hiring_score}/100
                            </span>
                          </td>

                          <td className="text-center">
                            <StatusBadge status={cand.status} />
                          </td>

                          <td className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenDossier(cand)}
                                title="View candidate resume, certifications, projects, and skill gap"
                                className="rc-btn-secondary h-7 px-2.5 text-[11px]"
                              >
                                <Eye className="w-3 h-3 text-[#64748B]" />
                                <span>Dossier</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSyncMatchToATS(cand.match_id, cand.name)}
                                disabled={isUpdating}
                                title="Sync candidate profile & interview report to ATS"
                                className="h-7 px-2 rounded-[6px] bg-white hover:bg-[#EFF6FF] text-[#2563EB] font-medium text-[11px] border border-[#E2E8F0] disabled:opacity-40 transition-colors"
                              >
                                <Link2 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusUpdate(cand.match_id, 'Shortlisted', cand.name)
                                }
                                disabled={isUpdating || cand.status === 'Shortlisted'}
                                className="h-7 px-2.5 rounded-[6px] bg-emerald-50 hover:bg-emerald-100 text-[#059669] font-medium text-[11px] border border-emerald-200 disabled:opacity-40 transition-colors"
                              >
                                Shortlist
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusUpdate(
                                    cand.match_id,
                                    'Offer Extended',
                                    cand.name
                                  )
                                }
                                disabled={isUpdating || cand.status === 'Offer Extended'}
                                className="h-7 px-2.5 rounded-[6px] bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] font-medium text-[11px] border border-blue-200 disabled:opacity-40 transition-colors"
                              >
                                Offer
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusUpdate(cand.match_id, 'Rejected', cand.name)
                                }
                                disabled={isUpdating || cand.status === 'Rejected'}
                                className="h-7 px-2.5 rounded-[6px] bg-red-50 hover:bg-red-100 text-[#DC2626] font-medium text-[11px] border border-red-200 disabled:opacity-40 transition-colors"
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: INTERVIEW ANALYTICS DATA STORAGE                                   */}
      {/* ========================================================================= */}
      {activeTab === 'assessments' && (
        <div className="space-y-5">
          <div className="flex items-center gap-1.5 bg-white p-1 rounded-[10px] border border-[#E2E8F0] w-fit">
            <button
              type="button"
              onClick={() => setAssessmentSubTab('builder')}
              className={`px-3.5 py-1.5 rounded-[7px] text-[12px] font-medium ${
                assessmentSubTab === 'builder' ? 'bg-[#2563EB] text-white' : 'text-[#64748B] hover:bg-[#F8FAFC]'
              }`}
            >
              Assessment Builder
            </button>
            <button
              type="button"
              onClick={() => setAssessmentSubTab('leaderboard')}
              className={`px-3.5 py-1.5 rounded-[7px] text-[12px] font-medium ${
                assessmentSubTab === 'leaderboard' ? 'bg-[#2563EB] text-white' : 'text-[#64748B] hover:bg-[#F8FAFC]'
              }`}
            >
              Ranked Leaderboard
            </button>
          </div>
          {assessmentSubTab === 'builder' ? (
            <AssessmentBuilderPanel jobs={requisitions} />
          ) : (
            <AssessmentLeaderboardPanel jobs={requisitions} onStatusChanged={loadCandidates} />
          )}
        </div>
      )}

      {activeTab === 'interview_analytics' && <RecruitmentAnalyticsDashboard />}

      {/* ========================================================================= */}
      {/* TAB 5: ATS INTEGRATIONS                                                   */}
      {/* ========================================================================= */}
      {activeTab === 'ats_integrations' && (
        <ATSIntegrationPanel
          jobs={requisitions}
          candidates={candidates}
          onDataSynced={loadAllData}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADMIN POST JOB REQUISITION / UPLOAD JD                             */}
      {/* ========================================================================= */}
      {showPostModal && (
        <div className="fixed inset-0 z-50 bg-[#111827]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[14px] max-w-lg w-full shadow-xl border border-[#E2E8F0] overflow-hidden">
            <div className="px-6 py-4 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between">
              <h3 className="font-semibold text-[#111827] flex items-center gap-2 text-[15px]">
                <PlusCircle className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                <span>Post New Job Requisition</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                className="p-1.5 text-[#64748B] hover:text-[#111827] rounded-[8px] hover:bg-[#F1F5F9] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 pt-3 flex gap-4 border-b border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setPostMode('form')}
                className={`pb-2.5 text-[12px] font-semibold border-b-2 transition-colors ${
                  postMode === 'form'
                    ? 'border-[#2563EB] text-[#1D4ED8]'
                    : 'border-transparent text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Structured Job Form
              </button>
              <button
                type="button"
                onClick={() => setPostMode('jd')}
                className={`pb-2.5 text-[12px] font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                  postMode === 'jd'
                    ? 'border-[#2563EB] text-[#1D4ED8]'
                    : 'border-transparent text-[#64748B] hover:text-[#111827]'
                }`}
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Upload JD (PDF / DOCX / Text)</span>
              </button>
            </div>

            {postMode === 'form' ? (
              <form onSubmit={handlePostJobSubmit} className="p-6 space-y-4">
                <div>
                  <label className="rc-label">
                    Job Title <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Senior ML Platform Engineer"
                    value={jobForm.job_title}
                    onChange={(e) =>
                      setJobForm({ ...jobForm, job_title: e.target.value })
                    }
                    className="rc-input"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="rc-label">Department</label>
                    <input
                      type="text"
                      placeholder="e.g. AI & Data"
                      value={jobForm.department}
                      onChange={(e) =>
                        setJobForm({ ...jobForm, department: e.target.value })
                      }
                      className="rc-input"
                    />
                  </div>
                  <div>
                    <label className="rc-label">Experience Required</label>
                    <input
                      type="text"
                      placeholder="e.g. 3+ years"
                      value={jobForm.experience_required}
                      onChange={(e) =>
                        setJobForm({ ...jobForm, experience_required: e.target.value })
                      }
                      className="rc-input"
                    />
                  </div>
                </div>

                <div>
                  <label className="rc-label">
                    Required Skills <span className="text-[#DC2626]">*</span>{' '}
                    <span className="text-[#64748B] font-normal">(comma separated)</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Python, FastAPI, SQL, Machine Learning"
                    value={jobForm.required_skills}
                    onChange={(e) =>
                      setJobForm({ ...jobForm, required_skills: e.target.value })
                    }
                    className="rc-input"
                  />
                </div>

                <div>
                  <label className="rc-label">Job Description</label>
                  <textarea
                    rows={3}
                    placeholder="Describe responsibilities, qualifications, and team context..."
                    value={jobForm.job_description}
                    onChange={(e) =>
                      setJobForm({ ...jobForm, job_description: e.target.value })
                    }
                    className="rc-textarea resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPostModal(false)}
                    className="rc-btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={postingJob}
                    className="rc-btn-primary"
                  >
                    {postingJob ? 'Posting...' : 'Publish Job'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleUploadJDSubmit} className="p-6 space-y-4">
                <div>
                  <label className="rc-label">
                    Upload JD Document (.pdf, .docx, .txt)
                  </label>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    onChange={(e) => setJdFile(e.target.files?.[0] || null)}
                    className="block w-full text-[12px] text-[#64748B] file:mr-3 file:py-1.5 file:px-3 file:rounded-[6px] file:border-0 file:text-[12px] file:font-medium file:bg-[#EFF6FF] file:text-[#1D4ED8] hover:file:bg-blue-100 border border-[#E2E8F0] rounded-[8px] p-1.5"
                  />
                </div>

                <div>
                  <label className="rc-label">Or Paste Raw Job Description</label>
                  <textarea
                    rows={4}
                    placeholder="Paste job description text here if not uploading a file..."
                    value={jdRawText}
                    onChange={(e) => setJdRawText(e.target.value)}
                    className="rc-textarea resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPostModal(false)}
                    className="rc-btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={postingJob}
                    className="rc-btn-primary"
                  >
                    {postingJob ? 'Parsing & Publishing...' : 'Upload & Publish'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADMIN CANDIDATE DOSSIER & RESUME VIEWER                            */}
      {/* ========================================================================= */}
      {dossierRow && (
        <div className="fixed inset-0 z-50 bg-[#111827]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[14px] max-w-4xl w-full max-h-[90vh] flex flex-col shadow-xl border border-[#E2E8F0] overflow-hidden">
            <div className="px-6 py-4 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-[#111827] text-[15px] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                  <span>Candidate Dossier & Resume Details</span>
                </h3>
                <p className="text-[12px] text-[#64748B] mt-0.5">
                  Requisition:{' '}
                  <strong className="font-medium text-[#111827]">
                    {dossierRow.job_title}
                  </strong>{' '}
                  ({dossierRow.department})
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDossierRow(null);
                  setDossierData(null);
                  setDossierError(null);
                }}
                className="p-1.5 text-[#64748B] hover:text-[#111827] rounded-[8px] hover:bg-[#F1F5F9] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto rc-scroll space-y-5 flex-1">
              {loadingDossier ? (
                <div className="py-16 text-center text-[13px] text-[#64748B]">
                  <div className="w-7 h-7 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                  Loading stored candidate dossier from database...
                </div>
              ) : dossierError ? (
                <div className="p-4 rounded-[10px] bg-red-50 border border-red-200 text-[13px] text-[#DC2626] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{dossierError}</span>
                </div>
              ) : (
                dossierData && (
                  <>
                    {/* Profile Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E2E8F0] gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-[19px] font-semibold text-[#111827]">
                            {dossierData.candidate.name}
                          </h4>
                          <span className="px-2.5 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200">
                            {dossierData.recommendation}
                          </span>
                        </div>
                        <p className="text-[12px] text-[#64748B] mt-1">
                          {dossierData.candidate.email} •{' '}
                          {dossierData.candidate.phone || 'Phone not provided'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-start">
                        <button
                          type="button"
                          onClick={() =>
                            handleExportCandidateReport(
                              dossierData.job_id,
                              dossierData.candidate.candidate_id,
                              dossierData.candidate.name
                            )
                          }
                          className="rc-btn-secondary h-8 px-2.5 text-[11px]"
                          title="Download consolidated Candidate Evaluation Report (JSON)"
                        >
                          <Download className="w-3.5 h-3.5 text-[#059669]" />
                          <span>Report</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="rc-btn-secondary h-8 px-2.5 text-[11px]"
                          title="Print / Save dossier as PDF"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#64748B]" />
                        </button>
                        <div className="inline-flex items-center gap-2 bg-[#F8FAFC] px-3 py-1.5 rounded-[8px] border border-[#E2E8F0]">
                          <FileText className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                          <span className="text-[12px] font-medium text-[#111827]">
                            {dossierData.candidate.resume_path || 'Resume.pdf'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Top Scores */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3 bg-[#F8FAFC] rounded-[10px] border border-[#E2E8F0]">
                        <span className="text-[11px] text-[#64748B] block mb-1">
                          Compatibility
                        </span>
                        <ScoreBar value={dossierData.match_score} size="md" />
                      </div>
                      <div className="p-3 bg-[#F8FAFC] rounded-[10px] border border-[#E2E8F0]">
                        <span className="text-[11px] text-[#64748B] block">
                          Hiring Score
                        </span>
                        <div className="text-[16px] font-semibold text-[#111827] mt-0.5 tabular-nums">
                          {dossierData.hiring_score}/100
                        </div>
                      </div>
                      <div className="p-3 bg-[#F8FAFC] rounded-[10px] border border-[#E2E8F0]">
                        <span className="text-[11px] text-[#64748B] block">
                          Experience
                        </span>
                        <div className="text-[14px] font-semibold text-[#111827] mt-1">
                          {dossierData.candidate.experience || 'N/A'}
                        </div>
                      </div>
                      <div className="p-3 bg-[#F8FAFC] rounded-[10px] border border-[#E2E8F0]">
                        <span className="text-[11px] text-[#64748B] block mb-1">
                          Status
                        </span>
                        <StatusBadge status={dossierData.status} />
                      </div>
                    </div>

                    {/* Sub-score Breakdown */}
                    {(dossierData.skill_match_score != null ||
                      dossierData.semantic_similarity != null) && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {dossierData.skill_match_score != null && (
                          <div className="px-3 py-1.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#64748B] flex items-center justify-between">
                            <span>Skill Match</span>
                            <strong className="text-[#111827] tabular-nums">
                              {dossierData.skill_match_score}%
                            </strong>
                          </div>
                        )}
                        {dossierData.experience_match_score != null && (
                          <div className="px-3 py-1.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#64748B] flex items-center justify-between">
                            <span>Exp Match</span>
                            <strong className="text-[#111827] tabular-nums">
                              {dossierData.experience_match_score}%
                            </strong>
                          </div>
                        )}
                        {dossierData.semantic_similarity != null && (
                          <div className="px-3 py-1.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#64748B] flex items-center justify-between">
                            <span>Vector Fit</span>
                            <strong className="text-[#111827] tabular-nums">
                              {dossierData.semantic_similarity}%
                            </strong>
                          </div>
                        )}
                        {dossierData.scoring_engine && (
                          <div className="px-3 py-1.5 rounded-[8px] bg-[#F1F5F9] border border-[#E2E8F0] text-[11px] text-[#64748B] font-medium truncate flex items-center justify-center">
                            {dossierData.scoring_engine}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Education */}
                    {dossierData.candidate.education && (
                      <div className="flex items-center gap-2 text-[13px] text-[#111827] bg-[#F8FAFC] p-3 rounded-[8px] border border-[#E2E8F0]">
                        <GraduationCap
                          className="w-4 h-4 text-[#2563EB] flex-shrink-0"
                          strokeWidth={1.75}
                        />
                        <span>
                          <span className="text-[#64748B]">Education:</span>{' '}
                          <span className="font-medium">
                            {dossierData.candidate.education}
                          </span>
                        </span>
                      </div>
                    )}

                    {/* Parsed Resume Skills */}
                    {dossierData.candidate.skills && (
                      <div className="bg-[#F8FAFC] p-3.5 rounded-[10px] border border-[#E2E8F0] space-y-2">
                        <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider block">
                          Extracted Resume Skills
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {dossierData.candidate.skills
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .map((skill, sIdx) => (
                              <span
                                key={sIdx}
                                className="px-2 py-0.5 rounded-[6px] bg-white border border-[#E2E8F0] text-[12px] font-medium text-[#111827]"
                              >
                                {skill}
                              </span>
                            ))}
                        </div>
                      </div>
                    )}

                    {/* Certifications */}
                    {dossierData.candidate.certifications && (
                      <div className="bg-[#F8FAFC] p-3.5 rounded-[10px] border border-[#E2E8F0] space-y-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                          <BookmarkCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                          <span>Accredited Certifications</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {dossierData.candidate.certifications
                            .split(';')
                            .map((c) => c.trim())
                            .filter(Boolean)
                            .map((cert, cIdx) => (
                              <span
                                key={cIdx}
                                className="px-2 py-0.5 rounded-[6px] bg-white border border-[#E2E8F0] text-[#111827] text-[12px] font-medium"
                              >
                                {cert}
                              </span>
                            ))}
                        </div>
                      </div>
                    )}

                    {/* Portfolio Projects */}
                    {dossierData.candidate.projects &&
                      (() => {
                        let projs = [];
                        try {
                          const parsed = JSON.parse(dossierData.candidate.projects);
                          projs = Array.isArray(parsed) ? parsed : [parsed];
                        } catch {
                          projs = dossierData.candidate.projects
                            .split(';')
                            .map((p) => ({ title: p.trim(), link: null, highlights: [] }));
                        }
                        projs = projs.filter((p) => (typeof p === 'object' ? p?.title : p));
                        if (projs.length === 0) return null;

                        return (
                          <div className="bg-[#F8FAFC] p-3.5 rounded-[10px] border border-[#E2E8F0] space-y-2.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                              <FolderGit2 className="w-3.5 h-3.5 text-[#2563EB]" />
                              <span>Portfolio Projects ({projs.length})</span>
                            </div>
                            <div className="space-y-2">
                              {projs.map((p, pIdx) => {
                                const isObj = typeof p === 'object' && p !== null;
                                const title = isObj ? p.title : p;
                                const link = isObj ? p.link : null;
                                const highlights = isObj
                                  ? p.highlights || (p.description ? [p.description] : [])
                                  : [];
                                return (
                                  <div
                                    key={pIdx}
                                    className="bg-white p-3 rounded-[8px] border border-[#E2E8F0] text-[12px] space-y-1.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="font-semibold text-[#111827]">
                                        {title}
                                      </span>
                                      {link && (
                                        <a
                                          href={
                                            link.startsWith('http')
                                              ? link
                                              : `https://${link}`
                                          }
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-[11px] text-[#111827] bg-[#F8FAFC] hover:bg-[#F1F5F9] px-2 py-0.5 rounded-[6px] border border-[#E2E8F0] font-medium transition-colors flex-shrink-0"
                                        >
                                          <Github className="w-3 h-3 text-[#64748B]" />
                                          <span>Demo / Repo</span>
                                          <ExternalLink className="w-2.5 h-2.5 text-[#94A3B8]" />
                                        </a>
                                      )}
                                    </div>
                                    {highlights.length > 0 && (
                                      <ul className="pl-4 space-y-0.5 text-[#64748B] list-disc">
                                        {highlights.slice(0, 3).map((h, hIdx) => (
                                          <li key={hIdx} className="leading-relaxed">
                                            {h}
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                    {/* Skill Gap Analysis */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-3.5 rounded-[10px] bg-emerald-50/40 border border-emerald-200/80">
                        <span className="text-[12px] font-semibold text-[#059669] flex items-center gap-1.5 mb-2">
                          <Check className="w-3.5 h-3.5" />
                          Matched Required Skills ({dossierData.matched_skills.length})
                        </span>
                        {dossierData.matched_skills.length === 0 ? (
                          <p className="text-[12px] text-[#64748B]">
                            No direct required skill matches.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {dossierData.matched_skills.map((skill, sIdx) => (
                              <span
                                key={sIdx}
                                className="px-2 py-0.5 bg-white border border-emerald-200 text-[#059669] rounded-[6px] text-[12px] font-medium"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="p-3.5 rounded-[10px] bg-amber-50/40 border border-amber-200/80">
                        <span className="text-[12px] font-semibold text-[#D97706] flex items-center gap-1.5 mb-2">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Missing Competencies ({dossierData.missing_skills.length})
                        </span>
                        {dossierData.missing_skills.length === 0 ? (
                          <p className="text-[12px] text-[#059669] font-medium">
                            100% Skill Coverage — no gaps identified.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {dossierData.missing_skills.map((skill, sIdx) => (
                              <span
                                key={sIdx}
                                className="px-2 py-0.5 bg-white border border-amber-200 text-[#D97706] rounded-[6px] text-[12px] font-medium"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Evaluation Summary & Upskilling Notes */}
                    {dossierData.recommendation_notes && (
                      <div className="bg-[#F8FAFC] p-3.5 rounded-[10px] border border-[#E2E8F0] space-y-1.5">
                        <div className="flex items-center gap-2 text-[12px] font-semibold text-[#111827]">
                          <BookOpen className="w-4 h-4 text-[#2563EB]" />
                          <span>Evaluation Summary & Upskilling Notes</span>
                        </div>
                        <p className="text-[13px] text-[#64748B] leading-relaxed">
                          {dossierData.recommendation_notes}
                        </p>
                      </div>
                    )}

                    {/* Persisted AI Interview & Voice Screening Reports */}
                    {dossierData.latest_interview_report && (
                      <InterviewReportCard report={dossierData.latest_interview_report} compact={false} />
                    )}
                    {dossierData.latest_voice_screening && (
                      <VoiceScreeningReportCard report={dossierData.latest_voice_screening} />
                    )}
                    {dossierData.latest_official_assessment && (
                      <div className="bg-[#EFF6FF]/60 p-3.5 rounded-[10px] border border-blue-200 space-y-2 text-[12px]">
                        <div className="flex items-center justify-between font-semibold text-[#111827]">
                          <span>Official Assessment — {dossierData.latest_official_assessment.title}</span>
                          <span className="text-[#2563EB] tabular-nums">{dossierData.latest_official_assessment.overall_score}%</span>
                        </div>
                        <p className="text-[#475569]">{dossierData.latest_official_assessment.summary}</p>
                      </div>
                    )}

                    {/* Stored Interview Prep Questions */}
                    {dossierData.questions?.length > 0 && (
                      <div className="bg-[#F8FAFC] p-3.5 rounded-[10px] border border-[#E2E8F0] space-y-2.5">
                        <div className="flex items-center gap-2 text-[12px] font-semibold text-[#111827]">
                          <HelpCircle className="w-4 h-4 text-[#2563EB]" />
                          <span>
                            Role-Specific Interview Questions ({dossierData.questions.length})
                          </span>
                        </div>
                        <div className="space-y-2">
                          {dossierData.questions.map((q, qIdx) => (
                            <div
                              key={qIdx}
                              className="bg-white p-3 rounded-[8px] border border-[#E2E8F0] text-[12px] space-y-1.5"
                            >
                              <div className="flex items-center gap-2 text-[11px]">
                                <span className="px-1.5 py-0.5 rounded bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200 font-medium">
                                  {q.category}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#64748B]">
                                  {q.difficulty_level}
                                </span>
                                <span className="text-[#64748B] ml-auto">
                                  {q.response_time}
                                </span>
                              </div>
                              <p className="text-[#111827] leading-relaxed font-medium">
                                {q.question_text}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )
              )}
            </div>

            <div className="px-6 py-3.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleStatusUpdate(dossierRow.match_id, 'Shortlisted', dossierRow.name)
                  }
                  disabled={
                    updatingMatchId === dossierRow.match_id ||
                    (dossierData?.status || dossierRow.status) === 'Shortlisted'
                  }
                  className="h-8 px-3 rounded-[8px] bg-[#059669] hover:bg-emerald-700 text-white font-medium text-[12px] disabled:opacity-40 transition-colors"
                >
                  Shortlist
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleStatusUpdate(
                      dossierRow.match_id,
                      'Offer Extended',
                      dossierRow.name
                    )
                  }
                  disabled={
                    updatingMatchId === dossierRow.match_id ||
                    (dossierData?.status || dossierRow.status) === 'Offer Extended'
                  }
                  className="rc-btn-primary h-8 px-3 text-[12px]"
                >
                  Extend Offer
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleStatusUpdate(dossierRow.match_id, 'Hired', dossierRow.name)
                  }
                  disabled={
                    updatingMatchId === dossierRow.match_id ||
                    (dossierData?.status || dossierRow.status) === 'Hired'
                  }
                  className="h-8 px-3 rounded-[8px] bg-[#111827] hover:bg-slate-800 text-white font-medium text-[12px] disabled:opacity-40 transition-colors"
                >
                  Final Select (Hire)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleStatusUpdate(dossierRow.match_id, 'Rejected', dossierRow.name)
                  }
                  disabled={
                    updatingMatchId === dossierRow.match_id ||
                    (dossierData?.status || dossierRow.status) === 'Rejected'
                  }
                  className="rc-btn-destructive h-8 px-3 text-[12px]"
                >
                  Reject
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDossierRow(null);
                  setDossierData(null);
                  setDossierError(null);
                }}
                className="rc-btn-secondary h-8 px-3.5 text-[12px]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
