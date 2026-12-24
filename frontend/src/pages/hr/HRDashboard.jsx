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
import ATSIntegrationPanel from '../../components/ATSIntegrationPanel';
import {
  getCandidateConsolidatedReportApi,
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
    await Promise.all([loadAnalytics(), loadRequisitions(), loadCandidates()]);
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
      pageTitle="Organization Control Center"
      pageSubtitle={`${organizationName} · Requisition oversight, candidate ranking & hiring approvals`}
      headerActions={
        <>
          <div className="inline-flex items-center gap-2 h-9 px-3 rounded-[8px] bg-white border border-[#DCE5E9] text-[12px] font-medium text-[#20313B]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#25836D]" />
            <span>Platform Active</span>
            <span className="text-[#C4D2D8]">|</span>
            <span className="text-[#657780]">{atsStatus}</span>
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
              ? 'bg-[#E8F4F0] border-[#CBE4DC] text-[#25836D]'
              : 'bg-[#F9EBEB] border-[#E7CACA] text-[#C45D5D]'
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
          {/* Grouped Metrics Strip */}
          <div className="rc-metric-strip grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
            <div className="px-5 py-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#657780] uppercase tracking-wider">
                  Headcount Requisitions
                </span>
                <Briefcase className="w-3.5 h-3.5 text-[#91A0A8]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#20313B] mt-1 tabular-nums">
                {loadingAnalytics ? '—' : totalReqs}
              </div>
              <span className="text-[12px] text-[#25836D] font-medium mt-0.5 inline-block">
                {reqsSub}
              </span>
            </div>

            <div className="px-5 py-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#657780] uppercase tracking-wider">
                  Active Recruiters
                </span>
                <Users className="w-3.5 h-3.5 text-[#91A0A8]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#20313B] mt-1 tabular-nums">
                {loadingAnalytics ? '—' : activeRecruiters}
              </div>
              <span className="text-[12px] text-[#657780] mt-0.5 inline-block">
                {recruitersSub}
              </span>
            </div>

            <div className="px-5 py-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#657780] uppercase tracking-wider">
                  Screening Accuracy
                </span>
                <Award className="w-3.5 h-3.5 text-[#91A0A8]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#20313B] mt-1 tabular-nums">
                {loadingAnalytics ? '—' : accuracy}
              </div>
              <span className="text-[12px] text-[#25836D] font-medium mt-0.5 inline-block">
                {accuracySub}
              </span>
            </div>

            <div className="px-5 py-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#657780] uppercase tracking-wider">
                  ATS Synchronization
                </span>
                <Activity className="w-3.5 h-3.5 text-[#25836D]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#20313B] mt-1">
                {loadingAnalytics ? '—' : atsStatus}
              </div>
              <span className="text-[12px] text-[#657780] mt-0.5 inline-block">
                {atsSub}
              </span>
            </div>
          </div>

          {/* Organization Overview Grid (Real Data Only) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left (7 Cols): Recruitment Activity & Department Breakdown */}
            <div className="lg:col-span-7 space-y-6">
              {/* Candidate Screening Pipeline Distribution */}
              <section className="rc-panel p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#DCE5E9]">
                  <div>
                    <h2 className="text-[14px] font-semibold text-[#20313B]">
                      Candidate Evaluation Statistics
                    </h2>
                    <p className="text-[12px] text-[#657780]">
                      Distribution across {totalEvaluated} candidate evaluations
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('approvals')}
                    className="text-[12px] font-medium text-[#176B87] hover:text-[#10566F] inline-flex items-center gap-1"
                  >
                    <span>Approval Queue</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {loadingCandidates ? (
                  <div className="py-6 text-[12px] text-[#657780]">
                    Loading evaluation statistics...
                  </div>
                ) : totalEvaluated === 0 ? (
                  <div className="py-6 text-[13px] text-[#657780]">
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
                            <StatusBadge status={stage} />
                            <span className="text-[#20313B] font-medium tabular-nums">
                              {count}{' '}
                              <span className="text-[#657780] font-normal">({pct}%)</span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-[#EAF1F4] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                stage === 'Shortlisted' || stage === 'Offer Extended' || stage === 'Hired'
                                  ? 'bg-[#25836D]'
                                  : stage === 'Rejected'
                                  ? 'bg-[#C45D5D]'
                                  : stage === 'Applied'
                                  ? 'bg-[#FFAB80]'
                                  : 'bg-[#176B87]'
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
                <div className="px-5 py-3.5 border-b border-[#DCE5E9] flex items-center justify-between">
                  <div>
                    <h2 className="text-[14px] font-semibold text-[#20313B]">
                      Requisitions by Department
                    </h2>
                    <p className="text-[12px] text-[#657780]">
                      Headcount distribution across {organizationName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('requisitions')}
                    className="text-[12px] font-medium text-[#176B87] hover:text-[#10566F] inline-flex items-center gap-1"
                  >
                    <span>Manage All</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {deptSummary.length === 0 ? (
                  <div className="py-8 px-6 text-center text-[13px] text-[#657780]">
                    No active requisitions posted yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto rc-scroll">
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
                            <td className="font-medium text-[#20313B]">{row.department}</td>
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
              <section className="rc-panel p-5 space-y-4">
                <div className="pb-3 border-b border-[#DCE5E9]">
                  <h2 className="text-[14px] font-semibold text-[#20313B]">
                    Governance Responsibilities
                  </h2>
                  <p className="text-[12px] text-[#657780] mt-0.5">
                    Organization-wide oversight for {organizationName}
                  </p>
                </div>

                <div className="divide-y divide-[#DCE5E9]">
                  <div className="py-3 first:pt-0 flex items-start gap-3">
                    <Briefcase className="w-4 h-4 text-[#176B87] mt-0.5 flex-shrink-0" strokeWidth={1.75} />
                    <div>
                      <div className="text-[13px] font-semibold text-[#20313B]">
                        Requisition Oversight
                      </div>
                      <p className="text-[12px] text-[#657780] mt-0.5">
                        Track active positions and applicant volumes across departments.
                      </p>
                    </div>
                  </div>

                  <div className="py-3 flex items-start gap-3">
                    <Award className="w-4 h-4 text-[#176B87] mt-0.5 flex-shrink-0" strokeWidth={1.75} />
                    <div>
                      <div className="text-[13px] font-semibold text-[#20313B]">
                        Standardized Scoring
                      </div>
                      <p className="text-[12px] text-[#657780] mt-0.5">
                        Audit compatibility scores and hiring indices before final approval.
                      </p>
                    </div>
                  </div>

                  <div className="py-3 last:pb-0 flex items-start gap-3">
                    <CheckCircle2 className="w-4 h-4 text-[#25836D] mt-0.5 flex-shrink-0" strokeWidth={1.75} />
                    <div>
                      <div className="text-[13px] font-semibold text-[#20313B]">
                        Approval Workflow
                      </div>
                      <p className="text-[12px] text-[#657780] mt-0.5">
                        Shortlist qualified candidates, extend offers, or close evaluations.
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Compact Platform Status Panel */}
              <section className="rc-panel p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[#DCE5E9]">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#657780]">
                    System Status
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#25836D]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#25836D]" />
                    {atsStatus}
                  </span>
                </div>
                <div className="divide-y divide-[#DCE5E9] text-[12px]">
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[#657780]">ATS Synchronization</span>
                    <span className="font-medium text-[#20313B]">{atsSub}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[#657780]">Screening Engine</span>
                    <span className="font-medium text-[#20313B]">{accuracySub}</span>
                  </div>
                  <div className="py-2 last:pb-0 flex items-center justify-between">
                    <span className="text-[#657780]">Organization Scope</span>
                    <span className="font-medium text-[#20313B]">{organizationName}</span>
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
          <div className="rc-panel px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#91A0A8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search requisitions by title, department, or required skills..."
                value={reqSearch}
                onChange={(e) => setReqSearch(e.target.value)}
                className="rc-input pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
                {reqDepts.map((dept) => (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setReqDeptFilter(dept)}
                    className={`px-3 h-8 rounded-[8px] text-[12px] font-medium whitespace-nowrap transition-colors ${
                      reqDeptFilter === dept
                        ? 'bg-[#EAF1F4] text-[#176B87] font-semibold'
                        : 'text-[#657780] hover:text-[#20313B] hover:bg-[#F7F9FA]'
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
                className="rc-btn-primary h-8 text-[12px] flex-shrink-0"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Create Requisition</span>
              </button>
            </div>
          </div>

          {/* Requisitions Table */}
          {loadingReqs ? (
            <div className="rc-panel py-14 text-center text-[#657780]">
              <div className="w-6 h-6 border-2 border-[#176B87] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-[13px] font-medium">Loading organization requisitions...</p>
            </div>
          ) : filteredReqs.length === 0 ? (
            <div className="rc-panel p-12 text-center space-y-2">
              <Briefcase className="w-8 h-8 text-[#91A0A8] mx-auto" strokeWidth={1.5} />
              <h3 className="font-semibold text-[#20313B] text-[15px]">
                No Requisitions Found
              </h3>
              <p className="text-[13px] text-[#657780] max-w-md mx-auto">
                No active job requisitions currently match your filter criteria.
              </p>
            </div>
          ) : (
            <div className="rc-panel overflow-hidden">
              <div className="overflow-x-auto rc-scroll">
                <table className="rc-table">
                  <thead>
                    <tr>
                      <th className="w-20">Req ID</th>
                      <th className="min-w-[300px]">Requisition &amp; Description</th>
                      <th>Company &amp; Dept</th>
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
                          <td className="py-3 text-[12px] font-mono text-[#657780]">
                            #{req.job_id}
                          </td>
                          <td className="py-3">
                            <div className="font-semibold text-[#20313B] text-[13.5px] mb-1">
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
                          <td className="py-3">
                            <div className="flex flex-col items-start gap-1">
                              {req.company && (
                                <span className="rc-tag">
                                  {req.company}
                                </span>
                              )}
                              <span className="text-[11px] font-medium text-[#176B87] bg-[#EAF1F4] px-2 py-0.5 rounded-[6px] border border-[#DCE5E9]">
                                {req.department || 'Engineering'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 text-center">
                            <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-[6px] bg-[#F7F9FA] border border-[#DCE5E9] text-[12px] font-semibold text-[#20313B] tabular-nums">
                              {req.applicants_count}
                            </span>
                          </td>
                          <td className="py-3 text-[12px] text-[#657780] whitespace-nowrap">
                            {req.created_at
                              ? new Date(req.created_at).toLocaleDateString()
                              : 'Recently'}
                          </td>
                          <td className="py-3 text-right whitespace-nowrap">
                            {confirmDeleteJobId === req.job_id ? (
                              <div className="inline-flex items-center gap-1.5 bg-[#F9EBEB] border border-[#E7CACA] px-2 py-1 rounded-[8px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteRequisition(req.job_id, req.job_title)
                                  }
                                  disabled={deletingJobId === req.job_id}
                                  className="px-2 py-0.5 rounded-[6px] bg-[#C45D5D] hover:bg-[#AD4B4B] text-white text-[11px] font-medium transition-colors disabled:opacity-50"
                                >
                                  {deletingJobId === req.job_id ? 'Removing...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteJobId(null)}
                                  disabled={deletingJobId === req.job_id}
                                  className="px-2 py-0.5 rounded-[6px] bg-white hover:bg-[#F7F9FA] text-[#20313B] border border-[#DCE5E9] text-[11px] font-medium"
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
          <div className="rc-panel px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#91A0A8] absolute left-3 top-1/2 -translate-y-1/2" />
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
                  className="rc-input h-8 w-auto px-2.5 text-[12px] font-medium"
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
                    className={`px-2.5 h-8 rounded-[8px] text-[12px] font-medium whitespace-nowrap transition-colors ${
                      statusFilter === st
                        ? 'bg-[#EAF1F4] text-[#176B87] font-semibold'
                        : 'text-[#657780] hover:text-[#20313B] hover:bg-[#F7F9FA]'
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
            <div className="rc-panel py-14 text-center text-[#657780]">
              <div className="w-6 h-6 border-2 border-[#176B87] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-[13px] font-medium">Loading candidate approval pool...</p>
            </div>
          ) : filteredCandidates.length === 0 ? (
            <div className="rc-panel p-12 text-center space-y-2">
              <Users className="w-8 h-8 text-[#91A0A8] mx-auto" strokeWidth={1.5} />
              <h3 className="font-semibold text-[#20313B] text-[15px]">
                No Candidates Found
              </h3>
              <p className="text-[13px] text-[#657780] max-w-md mx-auto">
                No candidate applications currently match your filter criteria.
              </p>
            </div>
          ) : (
            <div className="rc-panel overflow-hidden">
              <div className="overflow-x-auto rc-scroll">
                <table className="rc-table">
                  <thead>
                    <tr>
                      <th className="w-14 text-center">Rank</th>
                      <th>Candidate</th>
                      <th>Applied Role &amp; Dept</th>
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
                                  ? 'bg-[#FFF0E8] text-[#8C4422] border-[#FFD6C0]'
                                  : 'bg-[#F7F9FA] text-[#657780] border-[#DCE5E9]'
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
                              <div className="font-semibold text-[#20313B] group-hover:text-[#176B87] text-[13px] transition-colors">
                                {cand.name}
                              </div>
                            </button>
                            <div className="text-[#657780] text-[11px]">{cand.email}</div>
                            {cand.education && (
                              <div className="text-[#91A0A8] text-[11px] mt-0.5 truncate max-w-xs">
                                {cand.education}
                              </div>
                            )}
                          </td>

                          <td>
                            <div className="font-medium text-[#20313B] text-[13px]">
                              {cand.job_title}
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              {cand.company && (
                                <span className="rc-tag text-[10px]">
                                  {cand.company}
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-[5px] text-[10px] font-medium bg-[#EAF1F4] text-[#176B87] border border-[#DCE5E9]">
                                {cand.department}
                              </span>
                            </div>
                          </td>

                          <td>
                            <ScoreBar value={cand.match_score} />
                          </td>

                          <td className="text-center">
                            <span className="inline-block px-2 py-0.5 rounded-[6px] text-[12px] font-semibold bg-[#F7F9FA] text-[#20313B] border border-[#DCE5E9] tabular-nums">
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
                                <Eye className="w-3 h-3 text-[#657780]" />
                                <span>Dossier</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSyncMatchToATS(cand.match_id, cand.name)}
                                disabled={isUpdating}
                                title="Sync candidate profile & interview report to ATS"
                                className="h-7 px-2 rounded-[6px] bg-white hover:bg-[#EAF1F4] text-[#176B87] font-medium text-[11px] border border-[#DCE5E9] disabled:opacity-40 transition-colors"
                              >
                                <Link2 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusUpdate(cand.match_id, 'Shortlisted', cand.name)
                                }
                                disabled={isUpdating || cand.status === 'Shortlisted'}
                                className="h-7 px-2.5 rounded-[6px] bg-[#E8F4F0] hover:bg-[#D7EAE3] text-[#25836D] font-medium text-[11px] border border-[#CBE4DC] disabled:opacity-40 transition-colors"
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
                                className="h-7 px-2.5 rounded-[6px] bg-[#EAF1F4] hover:bg-[#DDE7EC] text-[#176B87] font-medium text-[11px] border border-[#DCE5E9] disabled:opacity-40 transition-colors"
                              >
                                Offer
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusUpdate(cand.match_id, 'Rejected', cand.name)
                                }
                                disabled={isUpdating || cand.status === 'Rejected'}
                                className="h-7 px-2.5 rounded-[6px] bg-[#F9EBEB] hover:bg-[#F2DDDD] text-[#C45D5D] font-medium text-[11px] border border-[#E7CACA] disabled:opacity-40 transition-colors"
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
      {/* TAB 4: ASSESSMENTS & BOARD                                                */}
      {/* ========================================================================= */}
      {activeTab === 'assessments' && (
        <div className="space-y-5">
          <div className="inline-flex items-center gap-1 bg-white p-1 rounded-[10px] border border-[#DCE5E9]">
            <button
              type="button"
              onClick={() => setAssessmentSubTab('builder')}
              className={`px-3.5 py-1.5 rounded-[7px] text-[12px] font-medium transition-colors ${
                assessmentSubTab === 'builder' ? 'bg-[#EAF1F4] text-[#176B87] font-semibold' : 'text-[#657780] hover:bg-[#F7F9FA] hover:text-[#20313B]'
              }`}
            >
              Assessment Builder
            </button>
            <button
              type="button"
              onClick={() => setAssessmentSubTab('leaderboard')}
              className={`px-3.5 py-1.5 rounded-[7px] text-[12px] font-medium transition-colors ${
                assessmentSubTab === 'leaderboard' ? 'bg-[#EAF1F4] text-[#176B87] font-semibold' : 'text-[#657780] hover:bg-[#F7F9FA] hover:text-[#20313B]'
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
        <div className="fixed inset-0 z-50 bg-[#20313B]/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[12px] max-w-lg w-full shadow-popover border border-[#DCE5E9] overflow-hidden">
            <div className="px-6 py-4 bg-[#F7F9FA] border-b border-[#DCE5E9] flex items-center justify-between">
              <h3 className="font-semibold text-[#20313B] flex items-center gap-2 text-[15px]">
                <PlusCircle className="w-4 h-4 text-[#176B87]" strokeWidth={1.75} />
                <span>Post New Job Requisition</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                className="p-1.5 text-[#657780] hover:text-[#20313B] rounded-[8px] hover:bg-[#EAF1F4] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 pt-3 flex gap-4 border-b border-[#DCE5E9]">
              <button
                type="button"
                onClick={() => setPostMode('form')}
                className={`pb-2.5 text-[12px] font-semibold border-b-2 transition-colors ${
                  postMode === 'form'
                    ? 'border-[#176B87] text-[#176B87]'
                    : 'border-transparent text-[#657780] hover:text-[#20313B]'
                }`}
              >
                Structured Job Form
              </button>
              <button
                type="button"
                onClick={() => setPostMode('jd')}
                className={`pb-2.5 text-[12px] font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                  postMode === 'jd'
                    ? 'border-[#176B87] text-[#176B87]'
                    : 'border-transparent text-[#657780] hover:text-[#20313B]'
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
                    Job Title <span className="text-[#C45D5D]">*</span>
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
                    Required Skills <span className="text-[#C45D5D]">*</span>{' '}
                    <span className="text-[#657780] font-normal">(comma separated)</span>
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
                    className="block w-full text-[12px] text-[#657780] file:mr-3 file:py-1.5 file:px-3 file:rounded-[6px] file:border-0 file:text-[12px] file:font-medium file:bg-[#EAF1F4] file:text-[#176B87] hover:file:bg-[#DDE7EC] border border-[#DCE5E9] rounded-[8px] p-1.5"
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
        <div className="fixed inset-0 z-50 bg-[#20313B]/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[12px] max-w-4xl w-full max-h-[90vh] flex flex-col shadow-popover border border-[#DCE5E9] overflow-hidden">
            <div className="px-6 py-4 bg-[#F7F9FA] border-b border-[#DCE5E9] flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-[#20313B] text-[15px] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#176B87]" strokeWidth={1.75} />
                  <span>Candidate Dossier &amp; Resume Details</span>
                </h3>
                <p className="text-[12px] text-[#657780] mt-0.5">
                  Requisition:{' '}
                  <strong className="font-medium text-[#20313B]">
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
                className="p-1.5 text-[#657780] hover:text-[#20313B] rounded-[8px] hover:bg-[#EAF1F4] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto rc-scroll space-y-5 flex-1">
              {loadingDossier ? (
                <div className="py-16 text-center text-[13px] text-[#657780]">
                  <div className="w-7 h-7 border-2 border-[#176B87] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                  Loading stored candidate dossier from database...
                </div>
              ) : dossierError ? (
                <div className="p-4 rounded-[10px] bg-[#F9EBEB] border border-[#E7CACA] text-[13px] text-[#C45D5D] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{dossierError}</span>
                </div>
              ) : (
                dossierData && (
                  <>
                    {/* Profile Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#DCE5E9] gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-[19px] font-semibold text-[#20313B]">
                            {dossierData.candidate.name}
                          </h4>
                          <span className="px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#EAF1F4] text-[#176B87] border border-[#DCE5E9]">
                            {dossierData.recommendation}
                          </span>
                        </div>
                        <p className="text-[12px] text-[#657780] mt-1">
                          {dossierData.candidate.email} ·{' '}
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
                          <Download className="w-3.5 h-3.5 text-[#25836D]" />
                          <span>Report</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="rc-btn-secondary h-8 px-2.5 text-[11px]"
                          title="Print / Save dossier as PDF"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#657780]" />
                        </button>
                        <div className="inline-flex items-center gap-1.5 bg-[#F7F9FA] px-2.5 py-1.5 rounded-[8px] border border-[#DCE5E9]">
                          <FileText className="w-3.5 h-3.5 text-[#176B87]" strokeWidth={1.75} />
                          <span className="text-[12px] font-medium text-[#20313B]">
                            {dossierData.candidate.resume_path || 'Resume.pdf'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Grouped Score Strip */}
                    <div className="rc-metric-strip grid-cols-2 sm:grid-cols-4">
                      <div className="px-4 py-3">
                        <span className="text-[11px] text-[#657780] block mb-1">
                          Compatibility
                        </span>
                        <ScoreBar value={dossierData.match_score} size="md" />
                      </div>
                      <div className="px-4 py-3">
                        <span className="text-[11px] text-[#657780] block">
                          Hiring Score
                        </span>
                        <div className="text-[16px] font-semibold text-[#20313B] mt-0.5 tabular-nums">
                          {dossierData.hiring_score}/100
                        </div>
                      </div>
                      <div className="px-4 py-3">
                        <span className="text-[11px] text-[#657780] block">
                          Experience
                        </span>
                        <div className="text-[13px] font-semibold text-[#20313B] mt-1">
                          {dossierData.candidate.experience || 'N/A'}
                        </div>
                      </div>
                      <div className="px-4 py-3">
                        <span className="text-[11px] text-[#657780] block mb-1">
                          Status
                        </span>
                        <StatusBadge status={dossierData.status} />
                      </div>
                    </div>

                    {/* Sub-score Inline Strip */}
                    {(dossierData.skill_match_score != null ||
                      dossierData.semantic_similarity != null) && (
                      <div className="flex flex-wrap items-center divide-x divide-[#DCE5E9] text-[11px] text-[#657780] border-b border-[#DCE5E9] pb-3">
                        {dossierData.skill_match_score != null && (
                          <span className="pr-3.5">
                            Skill Match <strong className="text-[#20313B] tabular-nums ml-1">{dossierData.skill_match_score}%</strong>
                          </span>
                        )}
                        {dossierData.experience_match_score != null && (
                          <span className="px-3.5">
                            Exp Match <strong className="text-[#20313B] tabular-nums ml-1">{dossierData.experience_match_score}%</strong>
                          </span>
                        )}
                        {dossierData.semantic_similarity != null && (
                          <span className="px-3.5">
                            Vector Fit <strong className="text-[#20313B] tabular-nums ml-1">{dossierData.semantic_similarity}%</strong>
                          </span>
                        )}
                        {dossierData.scoring_engine && (
                          <span className="pl-3.5 text-[#91A0A8]">
                            {dossierData.scoring_engine}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Resume Facts (Divided Sections) */}
                    <div className="divide-y divide-[#DCE5E9]">
                      {dossierData.candidate.education && (
                        <div className="py-3 first:pt-0 flex items-center gap-2.5 text-[13px] text-[#20313B]">
                          <GraduationCap
                            className="w-4 h-4 text-[#176B87] flex-shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>
                            <span className="text-[#657780]">Education:</span>{' '}
                            <span className="font-medium">
                              {dossierData.candidate.education}
                            </span>
                          </span>
                        </div>
                      )}

                      {dossierData.candidate.skills && (
                        <div className="py-3.5 space-y-2">
                          <span className="text-[11px] font-semibold text-[#657780] uppercase tracking-wider block">
                            Extracted Resume Skills
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {dossierData.candidate.skills
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                              .map((skill, sIdx) => (
                                <span key={sIdx} className="rc-tag">
                                  {skill}
                                </span>
                              ))}
                          </div>
                        </div>
                      )}

                      {dossierData.candidate.certifications && (
                        <div className="py-3.5 space-y-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#657780] uppercase tracking-wider">
                            <BookmarkCheck className="w-3.5 h-3.5 text-[#176B87]" />
                            <span>Accredited Certifications</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {dossierData.candidate.certifications
                              .split(';')
                              .map((c) => c.trim())
                              .filter(Boolean)
                              .map((cert, cIdx) => (
                                <span key={cIdx} className="rc-tag">
                                  {cert}
                                </span>
                              ))}
                          </div>
                        </div>
                      )}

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
                            <div className="py-3.5 space-y-2">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#657780] uppercase tracking-wider">
                                <FolderGit2 className="w-3.5 h-3.5 text-[#176B87]" />
                                <span>Portfolio Projects ({projs.length})</span>
                              </div>
                              <div className="divide-y divide-[#DCE5E9]">
                                {projs.map((p, pIdx) => {
                                  const isObj = typeof p === 'object' && p !== null;
                                  const title = isObj ? p.title : p;
                                  const link = isObj ? p.link : null;
                                  const highlights = isObj
                                    ? p.highlights || (p.description ? [p.description] : [])
                                    : [];
                                  return (
                                    <div key={pIdx} className="py-2.5 first:pt-0 last:pb-0 text-[12px] space-y-1">
                                      <div className="flex items-start justify-between gap-2">
                                        <span className="font-semibold text-[#20313B]">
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
                                            className="inline-flex items-center gap-1 text-[11px] text-[#176B87] hover:text-[#10566F] font-medium flex-shrink-0"
                                          >
                                            <Github className="w-3 h-3" />
                                            <span>Demo / Repo</span>
                                            <ExternalLink className="w-2.5 h-2.5" />
                                          </a>
                                        )}
                                      </div>
                                      {highlights.length > 0 && (
                                        <ul className="pl-4 space-y-0.5 text-[#657780] list-disc">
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
                    </div>

                    {/* Skill Gap Analysis */}
                    <div className="border border-[#DCE5E9] rounded-[10px] overflow-hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#DCE5E9]">
                      <div className="p-4 bg-[#E8F4F0]/35">
                        <span className="text-[12px] font-semibold text-[#25836D] flex items-center gap-1.5 mb-2">
                          <Check className="w-3.5 h-3.5" />
                          Matched Required Skills ({dossierData.matched_skills.length})
                        </span>
                        {dossierData.matched_skills.length === 0 ? (
                          <p className="text-[12px] text-[#657780]">
                            No direct required skill matches.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {dossierData.matched_skills.map((skill, sIdx) => (
                              <span
                                key={sIdx}
                                className="px-2 py-0.5 bg-white border border-[#CBE4DC] text-[#25836D] rounded-[6px] text-[11px] font-medium"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="p-4 bg-[#FBF1E4]/40">
                        <span className="text-[12px] font-semibold text-[#B77932] flex items-center gap-1.5 mb-2">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Missing Competencies ({dossierData.missing_skills.length})
                        </span>
                        {dossierData.missing_skills.length === 0 ? (
                          <p className="text-[12px] text-[#25836D] font-medium">
                            100% Skill Coverage — no gaps identified.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {dossierData.missing_skills.map((skill, sIdx) => (
                              <span
                                key={sIdx}
                                className="px-2 py-0.5 bg-white border border-[#EDD8BC] text-[#B77932] rounded-[6px] text-[11px] font-medium"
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
                      <div className="pl-4 border-l-[3px] border-l-[#176B87] space-y-1">
                        <div className="flex items-center gap-2 text-[12px] font-semibold text-[#20313B]">
                          <BookOpen className="w-4 h-4 text-[#176B87]" />
                          <span>Evaluation Summary &amp; Upskilling Notes</span>
                        </div>
                        <p className="text-[13px] text-[#657780] leading-relaxed">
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
                      <div className="pl-4 py-2 border-l-[3px] border-l-[#FFAB80] space-y-1.5 text-[12px]">
                        <div className="flex items-center justify-between font-semibold text-[#20313B]">
                          <span>Official Assessment — {dossierData.latest_official_assessment.title}</span>
                          <span className="text-[#176B87] tabular-nums">{dossierData.latest_official_assessment.overall_score}%</span>
                        </div>
                        <p className="text-[#657780]">{dossierData.latest_official_assessment.summary}</p>
                      </div>
                    )}

                    {/* Stored Interview Prep Questions */}
                    {dossierData.questions?.length > 0 && (
                      <div className="border border-[#DCE5E9] rounded-[10px] overflow-hidden">
                        <div className="px-4 py-2.5 bg-[#F7F9FA] border-b border-[#DCE5E9] flex items-center gap-2 text-[12px] font-semibold text-[#20313B]">
                          <HelpCircle className="w-4 h-4 text-[#176B87]" />
                          <span>
                            Role-Specific Interview Questions ({dossierData.questions.length})
                          </span>
                        </div>
                        <div className="divide-y divide-[#DCE5E9]">
                          {dossierData.questions.map((q, qIdx) => (
                            <div key={qIdx} className="px-4 py-3 text-[12px] space-y-1.5">
                              <div className="flex items-center gap-2 text-[11px]">
                                <span className="px-1.5 py-0.5 rounded-[5px] bg-[#EAF1F4] text-[#176B87] font-medium">
                                  {q.category}
                                </span>
                                <span className="px-1.5 py-0.5 rounded-[5px] bg-[#F7F9FA] text-[#657780] border border-[#DCE5E9]">
                                  {q.difficulty_level}
                                </span>
                                <span className="text-[#657780] ml-auto">
                                  {q.response_time}
                                </span>
                              </div>
                              <p className="text-[#20313B] leading-relaxed font-medium">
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

            <div className="px-6 py-3.5 bg-[#F7F9FA] border-t border-[#DCE5E9] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleStatusUpdate(dossierRow.match_id, 'Shortlisted', dossierRow.name)
                  }
                  disabled={
                    updatingMatchId === dossierRow.match_id ||
                    (dossierData?.status || dossierRow.status) === 'Shortlisted'
                  }
                  className="h-8 px-3 rounded-[8px] bg-[#25836D] hover:bg-[#1E6D5A] text-white font-medium text-[12px] disabled:opacity-40 transition-colors"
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
                  className="h-8 px-3 rounded-[8px] bg-[#20313B] hover:bg-[#16232B] text-white font-medium text-[12px] disabled:opacity-40 transition-colors"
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
