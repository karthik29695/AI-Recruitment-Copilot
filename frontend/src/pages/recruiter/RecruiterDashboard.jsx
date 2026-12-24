import React, { useState, useEffect, useRef } from 'react';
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
  getJobsApi,
  postJobApi,
  deleteJobApi,
  getJobCandidatesApi,
  getCandidateAnalysisApi,
  evaluateJobCandidatesApi,
  regenerateQuestionsApi,
  uploadResumeApi,
  uploadJDApi,
} from '../../api/recruiter';
import {
  Briefcase,
  PlusCircle,
  Users,
  FileText,
  RefreshCw,
  GraduationCap,
  Clock,
  Award,
  HelpCircle,
  BookOpen,
  X,
  Check,
  AlertCircle,
  ChevronRight,
  UploadCloud,
  Sparkles,
  FileUp,
  CheckCircle2,
  FolderGit2,
  BookmarkCheck,
  ExternalLink,
  Github,
  LayoutDashboard,
  Search,
  ArrowRight,
  Trash2,
  BarChart3,
  Link2,
  Download,
  Printer,
} from 'lucide-react';

export default function RecruiterDashboard() {
  const { user } = useAuth();
  const resumeInputRef = useRef(null);
  const jdFileInputRef = useRef(null);
  const activeJobIdRef = useRef(null);
  const candidatesReqSeqRef = useRef(0);
  const analysisReqSeqRef = useRef(0);

  // Tab State: 'dashboard' | 'jobs_posted' | 'applicants_matching'
  const [activeTab, setActiveTab] = useState('dashboard');

  // Jobs state
  const [jobs, setJobs] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [jobSearch, setJobSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [confirmDeleteJobId, setConfirmDeleteJobId] = useState(null);
  const [deletingJobId, setDeletingJobId] = useState(null);
  const [jobNotification, setJobNotification] = useState(null);

  // Candidates list for selected job
  const [candidates, setCandidates] = useState([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [selectedCandidateId, setSelectedCandidateId] = useState(null);

  // In-depth candidate evaluation
  const [candidateAnalysis, setCandidateAnalysis] = useState(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [regeneratingQuestions, setRegeneratingQuestions] = useState(false);
  const [questionDifficulty, setQuestionDifficulty] = useState('Mixed');
  const [questionUseLlm, setQuestionUseLlm] = useState(false);
  const [syncingAts, setSyncingAts] = useState(false);
  const [atsSyncNotice, setAtsSyncNotice] = useState(null);
  const [evaluatingBatch, setEvaluatingBatch] = useState(false);

  // Resume upload state
  const [uploadingResume, setUploadingResume] = useState(false);
  const [isResumeDragOver, setIsResumeDragOver] = useState(false);
  const [resumeUploadResult, setResumeUploadResult] = useState(null);
  const [resumeUploadError, setResumeUploadError] = useState(null);

  // Modal for posting / uploading a Job Description
  const [showPostModal, setShowPostModal] = useState(false);
  const [jdMode, setJdMode] = useState('text'); // 'text' or 'file'
  const [newJobTitle, setNewJobTitle] = useState('');
  const [newJobDept, setNewJobDept] = useState('Engineering');
  const [newJobExp, setNewJobExp] = useState('3+ years');
  const [newJobSkills, setNewJobSkills] = useState('');
  const [newJobDesc, setNewJobDesc] = useState('');
  const [selectedJdFile, setSelectedJdFile] = useState(null);
  const [submittingJob, setSubmittingJob] = useState(false);
  const [postError, setPostError] = useState(null);
  const [copilotOverview, setCopilotOverview] = useState(null);
  const [systemStatus, setSystemStatus] = useState(null);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [assessmentSubTab, setAssessmentSubTab] = useState('builder'); // builder | leaderboard

  useEffect(() => {
    loadJobs();
    loadCopilotTelemetry();
  }, []);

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
    setDownloadingReport(true);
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
    } finally {
      setDownloadingReport(false);
    }
  }

  useEffect(() => {
    activeJobIdRef.current = selectedJobId;
    candidatesReqSeqRef.current += 1;
    analysisReqSeqRef.current += 1;
    setCandidates([]);
    setSelectedCandidateId(null);
    setCandidateAnalysis(null);
    if (selectedJobId) {
      loadCandidatesForJob(selectedJobId);
    }
  }, [selectedJobId]);

  useEffect(() => {
    if (
      selectedJobId &&
      selectedJobId === activeJobIdRef.current &&
      selectedCandidateId
    ) {
      loadAnalysis(selectedJobId, selectedCandidateId);
    } else {
      setCandidateAnalysis(null);
    }
  }, [selectedJobId, selectedCandidateId]);

  async function loadJobs() {
    setLoadingJobs(true);
    try {
      const data = await getJobsApi();
      setJobs(data);
      if (!data || data.length === 0) {
        activeJobIdRef.current = null;
        candidatesReqSeqRef.current += 1;
        analysisReqSeqRef.current += 1;
        setSelectedJobId(null);
        setCandidates([]);
        setSelectedCandidateId(null);
        setCandidateAnalysis(null);
      } else if (!selectedJobId || !data.some((j) => j.job_id === selectedJobId)) {
        activeJobIdRef.current = data[0].job_id;
        setSelectedJobId(data[0].job_id);
      }
    } catch (err) {
      console.error('Failed to load jobs:', err);
    } finally {
      setLoadingJobs(false);
    }
  }

  async function loadCandidatesForJob(jobId) {
    const reqSeq = ++candidatesReqSeqRef.current;
    setLoadingCandidates(true);
    try {
      const data = await getJobCandidatesApi(jobId);
      if (reqSeq !== candidatesReqSeqRef.current || activeJobIdRef.current !== jobId) {
        return;
      }
      setCandidates(data);
      if (data.length > 0) {
        setSelectedCandidateId(data[0].candidate_id);
      } else {
        setSelectedCandidateId(null);
        setCandidateAnalysis(null);
      }
    } catch (err) {
      if (reqSeq === candidatesReqSeqRef.current) {
        console.error('Failed to load candidates:', err);
      }
    } finally {
      if (reqSeq === candidatesReqSeqRef.current) {
        setLoadingCandidates(false);
      }
    }
  }

  async function loadAnalysis(jobId, candId) {
    const reqSeq = ++analysisReqSeqRef.current;
    setLoadingAnalysis(true);
    try {
      const data = await getCandidateAnalysisApi(jobId, candId);
      if (reqSeq !== analysisReqSeqRef.current || activeJobIdRef.current !== jobId) {
        return;
      }
      setCandidateAnalysis(data);
      if (data && data.status !== 'Not Applied') {
        setCandidates((prev) => {
          const target = prev.find((c) => c.candidate_id === candId);
          if (
            !target ||
            (target.match_score === data.match_score &&
              target.hiring_score === data.hiring_score &&
              target.status === data.status)
          ) {
            return prev;
          }
          return prev.map((c) =>
            c.candidate_id === candId
              ? {
                  ...c,
                  match_score: data.match_score,
                  hiring_score: data.hiring_score,
                  status: data.status,
                }
              : c
          );
        });
      }
    } catch (err) {
      if (reqSeq === analysisReqSeqRef.current) {
        console.error('Failed to load candidate analysis:', err);
      }
    } finally {
      if (reqSeq === analysisReqSeqRef.current) {
        setLoadingAnalysis(false);
      }
    }
  }

  async function handleRegenerateQuestions() {
    if (!selectedJobId || !selectedCandidateId) return;
    setRegeneratingQuestions(true);
    try {
      const newQuestions = await regenerateQuestionsApi(
        selectedJobId,
        selectedCandidateId,
        questionDifficulty,
        questionUseLlm
      );
      setCandidateAnalysis((prev) =>
        prev ? { ...prev, questions: newQuestions } : prev
      );
    } catch (err) {
      console.error('Failed to regenerate questions:', err);
    } finally {
      setRegeneratingQuestions(false);
    }
  }

  async function handleSyncCandidateToATS(matchId) {
    if (!matchId) return;
    setSyncingAts(true);
    setAtsSyncNotice(null);
    try {
      const logs = await syncMatchToATSApi(matchId);
      const count = Array.isArray(logs) ? logs.length : 1;
      setAtsSyncNotice(`Synchronized candidate evaluation & report to ${count} ATS connector(s).`);
    } catch (err) {
      setAtsSyncNotice(err.message || 'ATS synchronization failed.');
    } finally {
      setSyncingAts(false);
    }
  }

  async function handleBatchEvaluate() {
    if (!selectedJobId) return;
    setEvaluatingBatch(true);
    try {
      const res = await evaluateJobCandidatesApi(selectedJobId);
      if (res?.ranked_candidates) {
        setCandidates(res.ranked_candidates);
        if (selectedCandidateId) {
          await loadAnalysis(selectedJobId, selectedCandidateId);
        }
      }
    } catch (err) {
      console.error('Failed to evaluate candidates:', err);
    } finally {
      setEvaluatingBatch(false);
    }
  }

  async function handleDeleteJob(jobId, jobTitle) {
    setDeletingJobId(jobId);
    setJobNotification(null);
    try {
      await deleteJobApi(jobId);
      setConfirmDeleteJobId(null);
      const updatedJobs = await getJobsApi();
      setJobs(updatedJobs);
      if (selectedJobId === jobId || !updatedJobs.some((j) => j.job_id === selectedJobId)) {
        candidatesReqSeqRef.current += 1;
        analysisReqSeqRef.current += 1;
        setCandidates([]);
        setSelectedCandidateId(null);
        setCandidateAnalysis(null);
        if (updatedJobs.length > 0) {
          activeJobIdRef.current = updatedJobs[0].job_id;
          setSelectedJobId(updatedJobs[0].job_id);
        } else {
          activeJobIdRef.current = null;
          setSelectedJobId(null);
        }
      }
      setJobNotification({
        type: 'success',
        message: `Job requisition '${jobTitle}' was permanently removed.`,
      });
    } catch (err) {
      setJobNotification({
        type: 'error',
        message: err.message || 'Failed to remove job requisition.',
      });
    } finally {
      setDeletingJobId(null);
    }
  }

  async function processResumeFile(file) {
    if (!file) return;

    setUploadingResume(true);
    setResumeUploadResult(null);
    setResumeUploadError(null);

    try {
      const res = await uploadResumeApi(file);
      setResumeUploadResult(res);
      await loadJobs();
      if (selectedJobId) {
        await loadCandidatesForJob(selectedJobId);
      }
    } catch (err) {
      setResumeUploadError(err.message || 'Failed to parse resume document.');
    } finally {
      setUploadingResume(false);
      if (resumeInputRef.current) {
        resumeInputRef.current.value = '';
      }
    }
  }

  async function handleResumeUpload(e) {
    const file = e.target.files?.[0];
    await processResumeFile(file);
  }

  async function handleResumeDrop(e) {
    e.preventDefault();
    setIsResumeDragOver(false);
    const file = e.dataTransfer.files?.[0];
    await processResumeFile(file);
  }

  async function handleCreateJob(e) {
    e.preventDefault();
    setSubmittingJob(true);
    setPostError(null);

    try {
      if (jdMode === 'file') {
        if (!selectedJdFile) {
          throw new Error('Please select a PDF or DOCX Job Description document.');
        }
        const created = await uploadJDApi({ file: selectedJdFile });
        const refreshedJobs = await getJobsApi();
        setJobs(refreshedJobs);
        candidatesReqSeqRef.current += 1;
        analysisReqSeqRef.current += 1;
        activeJobIdRef.current = created.job_id;
        setCandidates([]);
        setSelectedCandidateId(null);
        setCandidateAnalysis(null);
        setSelectedJobId(created.job_id);
        setSelectedJdFile(null);
        if (jdFileInputRef.current) {
          jdFileInputRef.current.value = '';
        }
      } else {
        if (!newJobTitle.trim() || !newJobSkills.trim()) {
          throw new Error('Please fill in Job Title and Required Skills.');
        }
        const created = await postJobApi({
          job_title: newJobTitle,
          department: newJobDept,
          experience_required: newJobExp,
          required_skills: newJobSkills,
          job_description: newJobDesc,
        });
        const refreshedJobs = await getJobsApi();
        setJobs(refreshedJobs);
        candidatesReqSeqRef.current += 1;
        analysisReqSeqRef.current += 1;
        activeJobIdRef.current = created.job_id;
        setCandidates([]);
        setSelectedCandidateId(null);
        setCandidateAnalysis(null);
        setSelectedJobId(created.job_id);
      }

      setNewJobTitle('');
      setNewJobSkills('');
      setNewJobDesc('');
      setSelectedJdFile(null);
      setShowPostModal(false);
    } catch (err) {
      setPostError(err.message || 'Failed to process Job Description');
    } finally {
      setSubmittingJob(false);
    }
  }

  const activeJob = jobs.find((j) => j.job_id === selectedJobId);

  const departments = ['All', ...new Set(jobs.map((j) => j.department).filter(Boolean))];
  const filteredJobs = jobs.filter((j) => {
    const matchesSearch =
      (j.job_title || '').toLowerCase().includes(jobSearch.toLowerCase()) ||
      (j.required_skills || '').toLowerCase().includes(jobSearch.toLowerCase());
    const matchesDept = deptFilter === 'All' || j.department === deptFilter;
    return matchesSearch && matchesDept;
  });

  const totalApplicantsCount = jobs.reduce((sum, j) => sum + (j.applicants_count || 0), 0);

  const navItems = [
    { id: 'dashboard', label: 'Recruiter Dashboard', icon: LayoutDashboard },
    { id: 'jobs_posted', label: 'Jobs Posted', icon: Briefcase, count: jobs.length },
    {
      id: 'applicants_matching',
      label: 'Candidate Matching',
      icon: Users,
      count: candidates.length,
    },
    { id: 'assessments', label: 'Assessments & Board', icon: Award },
    { id: 'interview_analytics', label: 'Analytics & Reports', icon: BarChart3 },
    { id: 'ats_integrations', label: 'ATS Integrations', icon: Link2 },
  ];

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'jobs_posted' || tabId === 'applicants_matching') {
      loadJobs();
    }
  };

  return (
    <DashboardShell
      portalLabel="Talent Acquisition"
      navSectionLabel="Recruiter ATS"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={handleTabChange}
      pageTitle="Recruiter Workspace"
      pageSubtitle={`Signed in as ${user?.full_name || 'Recruiter'} • Resume parsing, requisition management, candidate ranking & interview intelligence`}
      headerActions={
        <>
          <button
            type="button"
            onClick={() => resumeInputRef.current?.click()}
            disabled={uploadingResume}
            className="rc-btn-secondary"
          >
            <UploadCloud className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
            <span>{uploadingResume ? 'Parsing Resume...' : 'Direct Resume Sourcing'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPostModal(true)}
            className="rc-btn-primary"
          >
            <PlusCircle className="w-4 h-4" strokeWidth={1.75} />
            <span>Post New Requisition</span>
          </button>
        </>
      }
    >
      {/* Hidden file input for recruiter resume uploads */}
      <input
        ref={resumeInputRef}
        type="file"
        accept=".pdf,.docx,.doc,.txt"
        onChange={handleResumeUpload}
        className="hidden"
      />

      {/* Resume Ingestion Feedback Banner */}
      {resumeUploadResult && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-[#111827] rounded-[12px] flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-4 h-4 text-[#059669] flex-shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[13px] text-[#111827]">
                Resume Parsed Successfully: {resumeUploadResult.name}
              </div>
              <p className="text-[12px] text-[#64748B] mt-0.5">
                {resumeUploadResult.email} • {resumeUploadResult.phone} •{' '}
                {resumeUploadResult.education} • {resumeUploadResult.experience}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-[#64748B]">
                  Extracted Skills:
                </span>
                {resumeUploadResult.skills?.slice(0, 8).map((s, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 bg-white border border-emerald-200 rounded-[6px] text-[11px] font-medium text-[#059669]"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="px-2.5 py-1 bg-white text-[#059669] rounded-[6px] text-[11px] font-semibold border border-emerald-200 tabular-nums">
              {resumeUploadResult.extraction_accuracy}% Accuracy
            </span>
            <button
              type="button"
              onClick={() => setResumeUploadResult(null)}
              className="p-1 rounded text-[#64748B] hover:text-[#111827]"
              aria-label="Dismiss resume upload alert"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {resumeUploadError && (
        <div className="p-3.5 bg-red-50 border border-red-200 text-[#DC2626] rounded-[10px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13px]">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>
              <strong>Resume Parsing Error:</strong> {resumeUploadError}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setResumeUploadError(null)}
            className="p-1 rounded hover:bg-red-100/60"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: RECRUITER DASHBOARD OVERVIEW                                       */}
      {/* ========================================================================= */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {/* Compact Single-Row Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rc-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Active Requisitions
                </span>
                <Briefcase className="w-4 h-4 text-[#94A3B8]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1.5 tabular-nums">
                {loadingJobs ? '—' : jobs.length}
              </div>
              <p className="text-[12px] text-[#64748B] mt-0.5">Managed open positions</p>
            </div>

            <div className="rc-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Applicants Evaluated
                </span>
                <Users className="w-4 h-4 text-[#94A3B8]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1.5 tabular-nums">
                {loadingJobs ? '—' : totalApplicantsCount}
              </div>
              <p className="text-[12px] text-[#64748B] mt-0.5">Across active requisitions</p>
            </div>

            <div className="rc-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Screening Target
                </span>
                <CheckCircle2 className="w-4 h-4 text-[#94A3B8]" strokeWidth={1.75} />
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1.5 tabular-nums">
                ≥ 95%
              </div>
              <p className="text-[12px] text-[#64748B] mt-0.5">Extraction accuracy benchmark</p>
            </div>

            <div className="rc-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  AI Matching Engine
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#059669]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
                  Online
                </span>
              </div>
              <div className="text-[24px] font-semibold text-[#111827] mt-1.5">Active</div>
              <p className="text-[12px] text-[#64748B] mt-0.5">Semantic Ontology Normalizer</p>
            </div>
          </div>

          {/* Live System Health & 11-Step End-to-End Pipeline Stepper */}
          <SystemStatusBar status={systemStatus} />
          <PipelineJourneyStepper
            workflowCounts={copilotOverview?.workflow_counts || {}}
            onNavigate={handleTabChange}
          />

          {/* Operational Grid: Document Ingestion & Requisitions Table */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Direct Sourcing Panel (4 Cols) */}
            <section className="lg:col-span-4 rc-panel p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
                <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
                  <UploadCloud className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                  <span>Direct Resume Sourcing</span>
                </h2>
              </div>
              <p className="text-[12px] text-[#64748B] leading-relaxed">
                Ingest a candidate resume directly to extract contact information, technical skills, projects, and certifications.
              </p>

              <div
                onClick={() => resumeInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsResumeDragOver(true);
                }}
                onDragLeave={() => setIsResumeDragOver(false)}
                onDrop={handleResumeDrop}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    resumeInputRef.current?.click();
                  }
                }}
                className={`border border-dashed rounded-[10px] p-6 text-center cursor-pointer transition-colors ${
                  isResumeDragOver
                    ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-[#EFF6FF]/30'
                }`}
              >
                <div className="w-9 h-9 rounded-[8px] bg-white border border-[#E2E8F0] text-[#64748B] flex items-center justify-center mx-auto mb-2.5">
                  <FileText className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <span className="text-[13px] font-medium text-[#111827] block">
                  {uploadingResume ? 'Parsing document...' : 'Upload PDF or DOCX Resume'}
                </span>
                <span className="text-[11px] text-[#64748B] block mt-1">
                  Click to browse or drop file here
                </span>
              </div>
            </section>

            {/* Active Job Requisitions Table (8 Cols) */}
            <section className="lg:col-span-8 rc-panel overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-[#111827]">
                    Active Job Requisitions
                  </h2>
                  <p className="text-[12px] text-[#64748B]">
                    Select a requisition to inspect ranked applicants and skill gap dossiers
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleTabChange('jobs_posted')}
                  className="text-[12px] font-medium text-[#2563EB] hover:text-[#1D4ED8] inline-flex items-center gap-1 flex-shrink-0"
                >
                  <span>View All ({jobs.length})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {jobs.length === 0 ? (
                <div className="py-10 px-6 text-center text-[13px] text-[#64748B]">
                  No job requisitions created yet. Click <strong>Post New Requisition</strong> to begin.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="rc-table">
                    <thead>
                      <tr>
                        <th>Requisition</th>
                        <th>Department</th>
                        <th className="text-center">Applicants</th>
                        <th>Status</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {jobs.slice(0, 5).map((job) => (
                        <tr key={job.job_id}>
                          <td>
                            <div className="font-medium text-[#111827]">{job.job_title}</div>
                            <div className="text-[11px] text-[#64748B] truncate max-w-[260px] mt-0.5">
                              {job.required_skills}
                            </div>
                          </td>
                          <td>
                            <span className="px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#F1F5F9] text-[#111827] border border-[#E2E8F0]">
                              {job.department || 'Engineering'}
                            </span>
                          </td>
                          <td className="text-center font-semibold tabular-nums">
                            {job.applicants_count}
                          </td>
                          <td>
                            <StatusBadge status="Active" />
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedJobId(job.job_id);
                                setActiveTab('applicants_matching');
                              }}
                              className="rc-btn-secondary h-8 px-2.5 text-[12px]"
                            >
                              <span>Review</span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: POSTED JOBS (REQUISITIONS)                                         */}
      {/* ========================================================================= */}
      {activeTab === 'jobs_posted' && (
        <div className="space-y-5">
          {jobNotification && (
            <div
              className={`p-3.5 rounded-[10px] text-[13px] flex items-center justify-between gap-3 border ${
                jobNotification.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-[#059669]'
                  : 'bg-red-50 border-red-200 text-[#DC2626]'
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {jobNotification.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                )}
                <span>{jobNotification.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setJobNotification(null)}
                className="p-1 rounded hover:bg-black/5"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Search, Filter, Create Toolbar */}
          <div className="rc-panel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search requisitions by title or technical skills..."
                value={jobSearch}
                onChange={(e) => setJobSearch(e.target.value)}
                className="rc-input pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                {departments.map((dept) => (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setDeptFilter(dept)}
                    className={`px-3 py-1.5 rounded-[8px] text-[12px] font-medium whitespace-nowrap transition-colors ${
                      deptFilter === dept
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
                onClick={() => setShowPostModal(true)}
                className="rc-btn-primary flex-shrink-0"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Create Requisition</span>
              </button>
            </div>
          </div>

          {/* Requisitions Structured Table */}
          {loadingJobs ? (
            <div className="rc-panel py-14 text-center text-[#64748B]">
              <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-[13px] font-medium">Loading job requisitions...</p>
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="rc-panel p-12 text-center space-y-3">
              <Briefcase className="w-8 h-8 text-[#94A3B8] mx-auto" strokeWidth={1.5} />
              <h3 className="font-semibold text-[#111827] text-[15px]">
                No Requisitions Found
              </h3>
              <p className="text-[13px] text-[#64748B] max-w-md mx-auto">
                No active job requisitions match your criteria. Post a new JD or clear your search filter.
              </p>
              <button
                type="button"
                onClick={() => setShowPostModal(true)}
                className="rc-btn-primary mt-1"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Post Requisition</span>
              </button>
            </div>
          ) : (
            <div className="rc-panel overflow-hidden">
              <div className="overflow-x-auto">
                <table className="rc-table">
                  <thead>
                    <tr>
                      <th className="min-w-[300px]">Job Title & Details</th>
                      <th>Department</th>
                      <th className="text-center">Applicants</th>
                      <th>Status</th>
                      <th>Posted</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredJobs.map((job) => {
                      const skills = (job.required_skills || '')
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean);

                      return (
                        <tr key={job.job_id} className="align-top">
                          <td className="py-4">
                            <div className="font-semibold text-[#111827] text-[14px] mb-1.5">
                              {job.job_title}
                            </div>
                            <ExpandableJobDetails
                              description={
                                job.job_description || 'Active technical job requisition.'
                              }
                              skills={skills}
                              experience={job.experience_required}
                            />
                          </td>
                          <td className="py-4 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200">
                              {job.department || 'Engineering'}
                            </span>
                          </td>
                          <td className="py-4 text-center">
                            <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-[6px] bg-[#F1F5F9] border border-[#E2E8F0] text-[12px] font-semibold text-[#111827] tabular-nums">
                              {job.applicants_count}
                            </span>
                          </td>
                          <td className="py-4 whitespace-nowrap">
                            <StatusBadge status="Active" />
                          </td>
                          <td className="py-4 text-[12px] text-[#64748B] whitespace-nowrap">
                            {job.created_at
                              ? new Date(job.created_at).toLocaleDateString()
                              : 'Recently'}
                          </td>
                          <td className="py-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {confirmDeleteJobId === job.job_id ? (
                                <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 px-2 py-1 rounded-[8px]">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteJob(job.job_id, job.job_title)}
                                    disabled={deletingJobId === job.job_id}
                                    className="px-2 py-0.5 rounded-[6px] bg-[#DC2626] hover:bg-red-700 text-white text-[11px] font-medium transition-colors disabled:opacity-50"
                                  >
                                    {deletingJobId === job.job_id ? 'Removing...' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteJobId(null)}
                                    disabled={deletingJobId === job.job_id}
                                    className="px-2 py-0.5 rounded-[6px] bg-white hover:bg-[#F8FAFC] text-[#111827] border border-[#E2E8F0] text-[11px] font-medium"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteJobId(job.job_id)}
                                  title="Remove job requisition"
                                  className="rc-btn-destructive h-8 px-2.5 text-[12px]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Remove</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedJobId(job.job_id);
                                  setActiveTab('applicants_matching');
                                }}
                                className="rc-btn-primary h-8 px-3 text-[12px]"
                              >
                                <Users className="w-3.5 h-3.5" />
                                <span>Review ({job.applicants_count})</span>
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
      {/* TAB 3: CANDIDATE MATCHING & RANKING                                       */}
      {/* ========================================================================= */}
      {activeTab === 'applicants_matching' && (
        <div className="space-y-5">
          {/* Requisition Switcher Strip */}
          <div className="rc-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-[#2563EB]" />
                Select Requisition ({jobs.length})
              </span>
            </div>

            {loadingJobs ? (
              <div className="py-3 text-[12px] text-[#64748B]">Loading requisitions...</div>
            ) : jobs.length === 0 ? (
              <div className="py-4 text-[13px] text-[#64748B]">
                No jobs posted yet. Click <strong>Post New Requisition</strong> to start.
              </div>
            ) : (
              <div className="flex gap-2 overflow-x-auto pb-1 rc-scroll">
                {jobs.map((job) => {
                  const isActive = job.job_id === selectedJobId;
                  return (
                    <button
                      key={job.job_id}
                      type="button"
                      onClick={() => setSelectedJobId(job.job_id)}
                      className={`flex items-center gap-2.5 px-3.5 py-2 rounded-[8px] text-left border transition-colors flex-shrink-0 ${
                        isActive
                          ? 'bg-[#EFF6FF] border-[#2563EB] text-[#111827]'
                          : 'bg-[#F8FAFC] hover:bg-white border-[#E2E8F0] text-[#64748B] hover:text-[#111827]'
                      }`}
                    >
                      <div
                        className={`w-2 h-2 rounded-full flex-shrink-0 ${
                          isActive ? 'bg-[#2563EB]' : 'bg-[#CBD5E1]'
                        }`}
                      />
                      <div>
                        <div className="text-[12px] font-semibold text-[#111827]">
                          {job.job_title}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          {job.department} • {job.applicants_count} applicants
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Requisition Summary Bar (Clean Light Surface) */}
          {activeJob && (
            <div className="rc-panel p-5 flex flex-col md:flex-row md:items-start justify-between gap-5">
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-[6px] bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200 text-[11px] font-medium">
                    {activeJob.department}
                  </span>
                  <span className="text-[12px] text-[#64748B]">
                    Experience Required:{' '}
                    <strong className="font-medium text-[#111827]">
                      {activeJob.experience_required}
                    </strong>
                  </span>
                </div>
                <h2 className="text-[18px] font-semibold text-[#111827]">
                  {activeJob.job_title}
                </h2>
                <ExpandableJobDetails
                  description={
                    activeJob.job_description || 'Active technical job requisition.'
                  }
                  skills={
                    activeJob.required_skills
                      ? activeJob.required_skills
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean)
                      : []
                  }
                />
              </div>

              <div className="bg-[#F8FAFC] rounded-[10px] px-4 py-3 border border-[#E2E8F0] text-center min-w-[140px] flex-shrink-0">
                <span className="text-[11px] font-medium text-[#64748B] block">
                  Evaluated Pool
                </span>
                <div className="text-[22px] font-semibold text-[#111827] mt-0.5 tabular-nums">
                  {candidates.length}
                </div>
                <span className="text-[11px] text-[#059669] font-medium">
                  Ranked by AI Fit
                </span>
              </div>
            </div>
          )}

          {/* Master-Detail Ranking Table + Evaluation Dossier */}
          {activeJob && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column (5 Cols): Ranked Candidates Table */}
              <div className="lg:col-span-5 rc-panel overflow-hidden">
                <div className="px-4 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-2 bg-[#F8FAFC]">
                  <div>
                    <h3 className="font-semibold text-[#111827] text-[14px] flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                      <span>Applicant Rankings ({candidates.length})</span>
                    </h3>
                    <span className="text-[11px] text-[#64748B]">
                      Sorted by AI Hiring Score
                    </span>
                  </div>
                  {candidates.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchEvaluate}
                      disabled={evaluatingBatch}
                      className="rc-btn-secondary h-8 px-2.5 text-[12px]"
                    >
                      <Sparkles
                        className={`w-3.5 h-3.5 text-[#2563EB] ${
                          evaluatingBatch ? 'animate-spin' : ''
                        }`}
                      />
                      <span>{evaluatingBatch ? 'Scoring...' : 'AI Re-Rank'}</span>
                    </button>
                  )}
                </div>

                {loadingCandidates ? (
                  <div className="py-12 text-center text-[12px] text-[#64748B]">
                    <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    Calculating semantic compatibility...
                  </div>
                ) : candidates.length === 0 ? (
                  <div className="py-10 px-5 text-center text-[#64748B] text-[12px] space-y-2">
                    <AlertCircle className="w-6 h-6 text-[#94A3B8] mx-auto" />
                    <p className="font-semibold text-[#111827] text-[13px]">
                      No applicants for this role yet
                    </p>
                    <p>
                      When candidates apply from their portal or you upload a resume via direct sourcing, evaluated applicants appear here ranked by compatibility.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="rc-table">
                      <thead>
                        <tr>
                          <th className="w-10 text-center px-2">#</th>
                          <th>Candidate</th>
                          <th className="min-w-[110px]">Compatibility</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {candidates.map((cand, index) => {
                          const isSelected = cand.candidate_id === selectedCandidateId;
                          return (
                            <tr
                              key={cand.candidate_id}
                              onClick={() => setSelectedCandidateId(cand.candidate_id)}
                              className={`cursor-pointer ${
                                isSelected
                                  ? 'bg-[#EFF6FF]/70 border-l-2 border-l-[#2563EB]'
                                  : ''
                              }`}
                            >
                              <td className="text-center px-2 font-semibold text-[#64748B] text-[12px] tabular-nums">
                                {cand.rank || index + 1}
                              </td>
                              <td>
                                <div className="font-semibold text-[#111827] text-[13px] leading-tight">
                                  {cand.name}
                                </div>
                                <div className="text-[11px] text-[#64748B] truncate max-w-[160px]">
                                  {cand.experience || 'N/A'} • {cand.resume_path || 'Resume.pdf'}
                                </div>
                                {cand.key_skills?.length > 0 && (
                                  <div className="mt-1.5 flex flex-wrap gap-1">
                                    {cand.key_skills.slice(0, 3).map((skill, sIdx) => (
                                      <span
                                        key={sIdx}
                                        className="px-1.5 py-0.5 bg-[#F1F5F9] border border-[#E2E8F0] rounded text-[10px] text-[#111827]"
                                      >
                                        {skill}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td>
                                <ScoreBar value={cand.match_score} />
                                <div className="text-[10px] text-[#64748B] mt-1 tabular-nums">
                                  Index: {cand.hiring_score}/100
                                </div>
                              </td>
                              <td>
                                <StatusBadge status={cand.status} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Right Column (7 Cols): Candidate Evaluation Dossier */}
              <div className="lg:col-span-7 space-y-5">
                {loadingAnalysis ? (
                  <div className="rc-panel p-12 text-center text-[13px] text-[#64748B]">
                    <div className="w-7 h-7 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                    Loading candidate evaluation dossier & interview questions...
                  </div>
                ) : !candidateAnalysis ? (
                  <div className="rc-panel p-12 text-center text-[#64748B] text-[13px]">
                    Select an applicant from the rankings table to inspect resume details, skill matching, and tailored interview questions.
                  </div>
                ) : (
                  <>
                    {/* 1. Candidate Overview & Resume Information */}
                    <section className="rc-panel p-6 space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E2E8F0] gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-[19px] font-semibold text-[#111827]">
                              {candidateAnalysis.candidate.name}
                            </h3>
                            <span className="px-2.5 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200">
                              {candidateAnalysis.recommendation}
                            </span>
                          </div>
                          <p className="text-[12px] text-[#64748B] mt-1">
                            {candidateAnalysis.candidate.email} •{' '}
                            {candidateAnalysis.candidate.phone || 'Phone not provided'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 self-start">
                          {(() => {
                            const activeRow = candidates.find((c) => c.candidate_id === selectedCandidateId);
                            return activeRow?.match_id ? (
                              <button
                                type="button"
                                onClick={() => handleSyncCandidateToATS(activeRow.match_id)}
                                disabled={syncingAts}
                                className="rc-btn-secondary h-8 px-2.5 text-[11px]"
                              >
                                <Link2 className="w-3.5 h-3.5 text-[#2563EB]" />
                                <span>{syncingAts ? 'Syncing...' : 'Sync to ATS'}</span>
                              </button>
                            ) : null;
                          })()}
                          <button
                            type="button"
                            onClick={() =>
                              handleExportCandidateReport(
                                candidateAnalysis.job_id,
                                candidateAnalysis.candidate.candidate_id,
                                candidateAnalysis.candidate.name
                              )
                            }
                            disabled={downloadingReport}
                            className="rc-btn-secondary h-8 px-2.5 text-[11px]"
                            title="Download consolidated Candidate Evaluation Report (JSON)"
                          >
                            <Download className="w-3.5 h-3.5 text-[#059669]" />
                            <span>{downloadingReport ? '...' : 'Report'}</span>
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
                            <span className="text-[12px] font-medium text-[#111827] truncate max-w-[180px]">
                              {candidateAnalysis.candidate.resume_path || 'Resume.pdf'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {atsSyncNotice && (
                        <div className="p-2.5 rounded-[8px] bg-[#EFF6FF] border border-blue-200 text-[12px] text-[#1D4ED8] flex items-center justify-between gap-2">
                          <span>{atsSyncNotice}</span>
                          <button type="button" onClick={() => setAtsSyncNotice(null)} className="text-current">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Matching Metrics Row */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 bg-[#F8FAFC] rounded-[10px] border border-[#E2E8F0]">
                          <span className="text-[11px] text-[#64748B] block mb-1">
                            Compatibility
                          </span>
                          <ScoreBar value={candidateAnalysis.match_score} size="md" />
                        </div>
                        <div className="p-3 bg-[#F8FAFC] rounded-[10px] border border-[#E2E8F0]">
                          <span className="text-[11px] text-[#64748B] block">
                            Hiring Score
                          </span>
                          <div className="text-[16px] font-semibold text-[#111827] mt-0.5 tabular-nums">
                            {candidateAnalysis.hiring_score}/100
                          </div>
                        </div>
                        <div className="p-3 bg-[#F8FAFC] rounded-[10px] border border-[#E2E8F0]">
                          <span className="text-[11px] text-[#64748B] block">
                            Experience
                          </span>
                          <div className="text-[14px] font-semibold text-[#111827] mt-1">
                            {candidateAnalysis.candidate.experience || 'N/A'}
                          </div>
                        </div>
                        <div className="p-3 bg-[#F8FAFC] rounded-[10px] border border-[#E2E8F0]">
                          <span className="text-[11px] text-[#64748B] block mb-1">
                            Screening Status
                          </span>
                          <StatusBadge status={candidateAnalysis.status} />
                        </div>
                      </div>

                      {/* Sub-metric Breakdown */}
                      {(candidateAnalysis.skill_match_score != null ||
                        candidateAnalysis.semantic_similarity != null) && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {candidateAnalysis.skill_match_score != null && (
                            <div className="px-3 py-1.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#64748B] flex items-center justify-between">
                              <span>Skill Match</span>
                              <strong className="text-[#111827] tabular-nums">
                                {candidateAnalysis.skill_match_score}%
                              </strong>
                            </div>
                          )}
                          {candidateAnalysis.experience_match_score != null && (
                            <div className="px-3 py-1.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#64748B] flex items-center justify-between">
                              <span>Exp Match</span>
                              <strong className="text-[#111827] tabular-nums">
                                {candidateAnalysis.experience_match_score}%
                              </strong>
                            </div>
                          )}
                          {candidateAnalysis.semantic_similarity != null && (
                            <div className="px-3 py-1.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#64748B] flex items-center justify-between">
                              <span>Vector Fit</span>
                              <strong className="text-[#111827] tabular-nums">
                                {candidateAnalysis.semantic_similarity}%
                              </strong>
                            </div>
                          )}
                          {candidateAnalysis.scoring_engine && (
                            <div className="px-3 py-1.5 rounded-[8px] bg-[#F1F5F9] border border-[#E2E8F0] text-[11px] text-[#64748B] font-medium truncate flex items-center justify-center">
                              {candidateAnalysis.scoring_engine}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Education */}
                      {candidateAnalysis.candidate.education && (
                        <div className="flex items-center gap-2 text-[13px] text-[#111827] bg-[#F8FAFC] p-3 rounded-[8px] border border-[#E2E8F0]">
                          <GraduationCap
                            className="w-4 h-4 text-[#2563EB] flex-shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>
                            <span className="text-[#64748B]">Education:</span>{' '}
                            <span className="font-medium">
                              {candidateAnalysis.candidate.education}
                            </span>
                          </span>
                        </div>
                      )}

                      {/* Certifications */}
                      {candidateAnalysis.candidate.certifications && (
                        <div className="bg-[#F8FAFC] p-3.5 rounded-[10px] border border-[#E2E8F0] space-y-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                            <BookmarkCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                            <span>Accredited Certifications</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {candidateAnalysis.candidate.certifications
                              .split(';')
                              .map((c, cIdx) => (
                                <span
                                  key={cIdx}
                                  className="px-2 py-0.5 rounded-[6px] bg-white border border-[#E2E8F0] text-[#111827] text-[12px] font-medium"
                                >
                                  {c.trim()}
                                </span>
                              ))}
                          </div>
                        </div>
                      )}

                      {/* Portfolio Projects */}
                      {candidateAnalysis.candidate.projects &&
                        (() => {
                          let projs = [];
                          try {
                            const parsed = JSON.parse(candidateAnalysis.candidate.projects);
                            projs = Array.isArray(parsed) ? parsed : [parsed];
                          } catch {
                            projs = candidateAnalysis.candidate.projects
                              .split(';')
                              .map((p) => ({ title: p.trim(), link: null, highlights: [] }));
                          }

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
                    </section>

                    {/* 2. Skill Gap Analysis & AI Evaluation */}
                    <section className="rc-panel p-6 space-y-4">
                      <div className="flex items-center justify-between pb-3.5 border-b border-[#E2E8F0]">
                        <h3 className="font-semibold text-[#111827] text-[15px] flex items-center gap-2">
                          <Award className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                          <span>Competency & Skill Matching</span>
                        </h3>
                        <span className="text-[12px] text-[#64748B]">
                          Role: {candidateAnalysis.job_title}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Matched Competencies: subtle emerald */}
                        <div className="p-4 rounded-[10px] bg-emerald-50/40 border border-emerald-200/80">
                          <span className="text-[12px] font-semibold text-[#059669] flex items-center gap-1.5 mb-2.5">
                            <Check className="w-3.5 h-3.5" />
                            Matched Competencies ({candidateAnalysis.matched_skills.length})
                          </span>
                          {candidateAnalysis.matched_skills.length === 0 ? (
                            <p className="text-[12px] text-[#64748B]">
                              No direct required skill matches.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {candidateAnalysis.matched_skills.map((skill, idx) => (
                                <span
                                  key={idx}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-emerald-200 text-[#059669] rounded-[6px] text-[12px] font-medium"
                                >
                                  {skill}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Missing Competencies: subtle amber (never red errors) */}
                        <div className="p-4 rounded-[10px] bg-amber-50/40 border border-amber-200/80">
                          <span className="text-[12px] font-semibold text-[#D97706] flex items-center gap-1.5 mb-2.5">
                            <AlertCircle className="w-3.5 h-3.5" />
                            Missing Competencies ({candidateAnalysis.missing_skills.length})
                          </span>
                          {candidateAnalysis.missing_skills.length === 0 ? (
                            <p className="text-[12px] text-[#059669] font-medium">
                              100% Skill Coverage — no gaps identified.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {candidateAnalysis.missing_skills.map((skill, idx) => (
                                <span
                                  key={idx}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-amber-200 text-[#D97706] rounded-[6px] text-[12px] font-medium"
                                >
                                  {skill}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* AI-Generated Evaluation & Upskilling Panel */}
                      <div className="bg-[#F8FAFC] p-4 rounded-[10px] border border-[#E2E8F0] space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-[12px] font-semibold text-[#111827]">
                            <BookOpen className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                            <span>AI Evaluation & Upskilling Observations</span>
                          </div>
                          <span className="text-[11px] font-medium text-[#64748B] bg-white px-2 py-0.5 rounded-[6px] border border-[#E2E8F0]">
                            AI-generated analysis
                          </span>
                        </div>
                        <p className="text-[13px] text-[#64748B] leading-relaxed">
                          {candidateAnalysis.recommendation_notes}
                        </p>

                        {candidateAnalysis.learning_recommendations?.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                            {candidateAnalysis.learning_recommendations.map((lr, lIdx) => (
                              <div
                                key={lIdx}
                                className="p-3 rounded-[8px] bg-white border border-[#E2E8F0] text-[12px] space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-[#1D4ED8]">
                                    {lr.skill}
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                      lr.priority === 'High'
                                        ? 'bg-amber-50 text-[#D97706] border-amber-200'
                                        : 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]'
                                    }`}
                                  >
                                    {lr.priority}
                                  </span>
                                </div>
                                <div className="font-medium text-[#111827] leading-snug">
                                  {lr.course_title}
                                </div>
                                <div className="text-[11px] text-[#64748B]">
                                  {lr.provider || 'Curated Track'}
                                  {lr.estimated_duration ? ` • ${lr.estimated_duration}` : ''}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          candidateAnalysis.recommended_courses?.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {candidateAnalysis.recommended_courses.map((course, cIdx) => (
                                <span
                                  key={cIdx}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-white border border-[#E2E8F0] text-[#111827] text-[12px] font-medium"
                                >
                                  <BookOpen className="w-3 h-3 text-[#2563EB]" />
                                  {course}
                                </span>
                              ))}
                            </div>
                          )
                        )}
                      </div>
                    </section>

                    {/* 3. Persisted AI Interview & Voice Screening Reports (if completed) */}
                    {candidateAnalysis.latest_interview_report && (
                      <InterviewReportCard report={candidateAnalysis.latest_interview_report} />
                    )}
                    {candidateAnalysis.latest_voice_screening && (
                      <VoiceScreeningReportCard report={candidateAnalysis.latest_voice_screening} />
                    )}
                    {candidateAnalysis.latest_official_assessment && (
                      <section className="rc-panel p-5 space-y-2.5 border-blue-200">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                          <h4 className="font-semibold text-[#111827] text-[14px] flex items-center gap-2">
                            <Award className="w-4 h-4 text-[#2563EB]" />
                            <span>Official Assessment Result — {candidateAnalysis.latest_official_assessment.title}</span>
                          </h4>
                          <span className="text-[18px] font-bold text-[#2563EB] tabular-nums">
                            {candidateAnalysis.latest_official_assessment.overall_score}%
                          </span>
                        </div>
                        <p className="text-[12px] text-[#475569]">{candidateAnalysis.latest_official_assessment.summary}</p>
                        <div className="flex flex-wrap gap-2 text-[11px]">
                          {candidateAnalysis.latest_official_assessment.mcq_score != null && (
                            <span className="px-2 py-0.5 rounded bg-cyan-50 text-cyan-700 border border-cyan-200">MCQ: {candidateAnalysis.latest_official_assessment.mcq_score}%</span>
                          )}
                          {candidateAnalysis.latest_official_assessment.voice_score != null && (
                            <span className="px-2 py-0.5 rounded bg-purple-50 text-[#7C3AED] border border-purple-200">Voice: {candidateAnalysis.latest_official_assessment.voice_score}%</span>
                          )}
                          {candidateAnalysis.latest_official_assessment.coding_score != null && (
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#059669] border border-emerald-200">Coding: {candidateAnalysis.latest_official_assessment.coding_score}%</span>
                          )}
                          {candidateAnalysis.latest_official_assessment.written_score != null && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-[#1D4ED8] border border-blue-200">Written: {candidateAnalysis.latest_official_assessment.written_score}%</span>
                          )}
                        </div>
                      </section>
                    )}

                    {/* 4. Role-Specific & Difficulty-Calibrated Interview Questions */}
                    <section className="rc-panel p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between pb-3.5 border-b border-[#E2E8F0] gap-3">
                        <div>
                          <h3 className="font-semibold text-[#111827] text-[15px] flex items-center gap-2">
                            <HelpCircle className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                            <span>Role-Specific Interview Questions</span>
                          </h3>
                          <p className="text-[12px] text-[#64748B] mt-0.5">
                            Tailored to {candidateAnalysis.job_title} and identified competency gaps
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={questionDifficulty}
                            onChange={(e) => setQuestionDifficulty(e.target.value)}
                            className="h-8 px-2 rounded-[8px] border border-[#E2E8F0] bg-white text-[12px] text-[#111827]"
                            title="Target question difficulty"
                          >
                            <option value="Mixed">Mixed Difficulty</option>
                            <option value="Basic">Basic</option>
                            <option value="Intermediate">Intermediate</option>
                            <option value="Advanced">Advanced</option>
                          </select>

                          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#475569] cursor-pointer px-2 py-1 rounded-[6px] bg-[#F8FAFC] border border-[#E2E8F0]">
                            <input
                              type="checkbox"
                              checked={questionUseLlm}
                              onChange={(e) => setQuestionUseLlm(e.target.checked)}
                            />
                            <span>AI Gen</span>
                          </label>

                          <button
                            type="button"
                            onClick={handleRegenerateQuestions}
                            disabled={regeneratingQuestions}
                            className="rc-btn-secondary h-8 px-3 text-[12px]"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${
                                regeneratingQuestions ? 'animate-spin' : ''
                              }`}
                            />
                            <span>Regenerate</span>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-3">
                        {candidateAnalysis.questions?.map((q, qIdx) => (
                          <div
                            key={qIdx}
                            className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]"
                          >
                            <div className="flex items-start gap-3">
                              <span className="w-6 h-6 rounded-[6px] bg-[#111827] text-white font-semibold text-[11px] flex items-center justify-center flex-shrink-0 mt-0.5 tabular-nums">
                                {qIdx + 1}
                              </span>
                              <div className="flex-1 min-w-0">
                                <p className="text-[13px] font-medium text-[#111827] leading-snug">
                                  {q.question_text}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 mt-2.5">
                                  <span className="px-2 py-0.5 bg-[#EFF6FF] text-[#1D4ED8] rounded-[6px] text-[11px] font-medium border border-blue-200">
                                    {q.category}
                                  </span>
                                  <span className="px-2 py-0.5 bg-white text-[#64748B] rounded-[6px] text-[11px] font-medium border border-[#E2E8F0]">
                                    Difficulty: {q.difficulty_level}
                                  </span>
                                  <span className="text-[11px] text-[#64748B] flex items-center gap-1 ml-auto">
                                    <Clock className="w-3 h-3" />
                                    {q.response_time}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  </>
                )}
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
            <AssessmentBuilderPanel
              jobs={jobs}
              selectedJobId={selectedJobId ? String(selectedJobId) : ''}
              onJobChange={(jid) => setSelectedJobId(Number(jid))}
            />
          ) : (
            <AssessmentLeaderboardPanel
              jobs={jobs}
              selectedJobId={selectedJobId ? String(selectedJobId) : ''}
              onJobChange={(jid) => setSelectedJobId(Number(jid))}
              onStatusChanged={() => {
                if (selectedJobId) loadCandidatesForJob(selectedJobId);
              }}
            />
          )}
        </div>
      )}

      {activeTab === 'interview_analytics' && <RecruitmentAnalyticsDashboard />}

      {/* ========================================================================= */}
      {/* TAB 5: ATS INTEGRATIONS (GREENHOUSE, LEVER, WORKDAY, ZOHO RECRUIT)        */}
      {/* ========================================================================= */}
      {activeTab === 'ats_integrations' && (
        <ATSIntegrationPanel
          jobs={jobs}
          candidates={candidates}
          onDataSynced={() => {
            loadJobs();
            if (selectedJobId) loadCandidatesForJob(selectedJobId);
          }}
        />
      )}

      {/* Modal for Uploading / Posting Job Description */}
      {showPostModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/50">
          <div className="bg-white rounded-[14px] max-w-xl w-full p-6 shadow-xl border border-[#E2E8F0] max-h-[90vh] overflow-y-auto rc-scroll">
            <div className="flex items-center justify-between pb-4 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-[8px] bg-[#EFF6FF] border border-blue-200 text-[#2563EB] flex items-center justify-center">
                  <Briefcase className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <h3 className="text-[16px] font-semibold text-[#111827]">
                    Post / Upload Job Description
                  </h3>
                  <p className="text-[12px] text-[#64748B]">
                    Publish requisition to candidate portal for applications
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                className="p-1.5 rounded-[8px] text-[#64748B] hover:text-[#111827] hover:bg-[#F1F5F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 flex rounded-[8px] bg-[#F1F5F9] p-1 border border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setJdMode('text')}
                className={`flex-1 py-1.5 text-[12px] font-medium rounded-[6px] transition-colors ${
                  jdMode === 'text'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Structured Form / Paste Text
              </button>
              <button
                type="button"
                onClick={() => setJdMode('file')}
                className={`flex-1 py-1.5 text-[12px] font-medium rounded-[6px] transition-colors ${
                  jdMode === 'file'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Upload JD Document (PDF / DOCX)
              </button>
            </div>

            {postError && (
              <div className="mt-4 p-3 bg-red-50 border border-red-200 text-[#DC2626] text-[12px] rounded-[8px] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{postError}</span>
              </div>
            )}

            <form onSubmit={handleCreateJob} className="mt-4 space-y-4">
              {jdMode === 'file' ? (
                <div className="space-y-4">
                  <div
                    onClick={() => jdFileInputRef.current?.click()}
                    className="border border-dashed border-[#CBD5E1] hover:border-[#2563EB] rounded-[10px] p-8 text-center bg-[#F8FAFC] hover:bg-[#EFF6FF]/30 transition-colors cursor-pointer"
                  >
                    <FileUp className="w-8 h-8 text-[#94A3B8] mx-auto mb-2" strokeWidth={1.5} />
                    <span className="text-[13px] font-medium text-[#111827] block">
                      {selectedJdFile
                        ? selectedJdFile.name
                        : 'Click to select Job Description document'}
                    </span>
                    <span className="text-[12px] text-[#64748B] mt-1 block">
                      Supports PDF, DOCX, or TXT
                    </span>
                  </div>

                  <input
                    ref={jdFileInputRef}
                    type="file"
                    accept=".pdf,.docx,.doc,.txt"
                    onChange={(e) => setSelectedJdFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="rc-label">
                      Job Role Title <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Senior Data Scientist"
                      value={newJobTitle}
                      onChange={(e) => setNewJobTitle(e.target.value)}
                      className="rc-input"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="rc-label">Department</label>
                      <input
                        type="text"
                        value={newJobDept}
                        onChange={(e) => setNewJobDept(e.target.value)}
                        placeholder="e.g. AI & Analytics"
                        className="rc-input"
                      />
                    </div>

                    <div>
                      <label className="rc-label">Experience Required</label>
                      <input
                        type="text"
                        value={newJobExp}
                        onChange={(e) => setNewJobExp(e.target.value)}
                        placeholder="e.g. 3+ years"
                        className="rc-input"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="rc-label">
                      Required Skills (Comma-separated){' '}
                      <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Python, Machine Learning, PyTorch, Docker, SQL"
                      value={newJobSkills}
                      onChange={(e) => setNewJobSkills(e.target.value)}
                      className="rc-input"
                    />
                  </div>

                  <div>
                    <label className="rc-label">Role Description (Optional)</label>
                    <textarea
                      rows={3}
                      placeholder="Outline core responsibilities, team scope, and deliverables..."
                      value={newJobDesc}
                      onChange={(e) => setNewJobDesc(e.target.value)}
                      className="rc-textarea resize-none"
                    />
                  </div>
                </>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowPostModal(false)}
                  className="rc-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingJob}
                  className="rc-btn-primary"
                >
                  {submittingJob ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Publishing Requisition...</span>
                    </>
                  ) : (
                    <>
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Publish Requisition</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
