import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import ExpandableJobDetails from '../../components/ExpandableJobDetails';
import { 
  getHRAnalyticsApi, 
  getHRRequisitionsApi, 
  getHRCandidatesApi, 
  updateHRCandidateStatusApi,
  deleteHRRequisitionApi,
  postHRRequisitionApi,
  uploadHRJDApi,
  getHRCandidateAnalysisApi
} from '../../api/hr';
import { 
  Users, 
  Building2, 
  CheckCircle2, 
  TrendingUp, 
  Briefcase, 
  FileSpreadsheet,
  Award,
  Filter,
  Search,
  Check,
  X,
  Clock,
  ChevronRight,
  ShieldCheck,
  Send,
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
  Eye
} from 'lucide-react';

export default function HRDashboard() {
  const { user } = useAuth();

  // Tab State: 'dashboard' | 'requisitions' | 'approvals'
  const [activeTab, setActiveTab] = useState('dashboard');

  // Analytics State
  const [analytics, setAnalytics] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);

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
    job_description: ''
  });
  const [jdFile, setJdFile] = useState(null);
  const [jdRawText, setJdRawText] = useState('');

  useEffect(() => {
    loadAllData();
  }, []);

  async function loadAllData() {
    await Promise.all([
      loadAnalytics(),
      loadRequisitions(),
      loadCandidates()
    ]);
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
      setDossierData(prev => (prev && dossierRow?.match_id === matchId ? { ...prev, status: newStatus } : prev));
      setNotification({
        type: 'success',
        message: `Updated status for ${candidateName} to '${newStatus}' successfully!`
      });
      await loadCandidates();
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.message || `Failed to update status for ${candidateName}.`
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

  async function handleDeleteRequisition(jobId, jobTitle) {
    setDeletingJobId(jobId);
    setNotification(null);
    try {
      await deleteHRRequisitionApi(jobId);
      setConfirmDeleteJobId(null);
      setNotification({
        type: 'success',
        message: `Requisition '${jobTitle}' has been permanently removed from the database.`
      });
      await loadAllData();
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.message || `Failed to remove requisition '${jobTitle}'.`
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
        message: 'Please provide both a job title and required skills.'
      });
      return;
    }

    setPostingJob(true);
    setNotification(null);
    try {
      const created = await postHRRequisitionApi({
        ...jobForm,
        company: user?.company_or_institution || analytics?.organization || undefined
      });
      setShowPostModal(false);
      setJobForm({
        job_title: '',
        department: 'Engineering',
        required_skills: '',
        experience_required: '3+ years',
        job_description: ''
      });
      setNotification({
        type: 'success',
        message: `Job requisition '${created.job_title}' posted successfully!`
      });
      setActiveTab('requisitions');
      await loadAllData();
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.message || 'Failed to post job requisition.'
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
        message: 'Please select a JD document (.pdf, .docx, .txt) or paste job description text.'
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
        message: `Parsed & posted requisition '${created.job_title}' with ${created.required_skills?.length || 0} extracted skills!`
      });
      setActiveTab('requisitions');
      await loadAllData();
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.message || 'Failed to parse and post JD.'
      });
    } finally {
      setPostingJob(false);
    }
  }

  // Filtered Requisitions
  const reqDepts = ['All', ...new Set(requisitions.map(r => r.department).filter(Boolean))];
  const filteredReqs = requisitions.filter(r => {
    const matchesSearch = 
      (r.job_title || '').toLowerCase().includes(reqSearch.toLowerCase()) ||
      (r.department || '').toLowerCase().includes(reqSearch.toLowerCase()) ||
      (r.required_skills || '').toLowerCase().includes(reqSearch.toLowerCase());
    const matchesDept = reqDeptFilter === 'All' || r.department === reqDeptFilter;
    return matchesSearch && matchesDept;
  });

  // Filtered Candidates (sorted by Hiring Score / Match Score for Admin Ranking)
  const filteredCandidates = candidates
    .filter(c => {
      const matchesSearch = 
        (c.name || '').toLowerCase().includes(candSearch.toLowerCase()) ||
        (c.job_title || '').toLowerCase().includes(candSearch.toLowerCase()) ||
        (c.email || '').toLowerCase().includes(candSearch.toLowerCase());
      const matchesStatus = statusFilter === 'All' || c.status === statusFilter;
      const matchesJob = reqJobFilter === 'All' || String(c.job_id) === String(reqJobFilter);
      return matchesSearch && matchesStatus && matchesJob;
    })
    .sort((a, b) => (b.hiring_score ?? 0) - (a.hiring_score ?? 0) || (b.match_score ?? 0) - (a.match_score ?? 0));

  const totalReqs = analytics?.total_requisitions ?? requisitions.length;
  const reqsSub = analytics?.requisitions_sub ?? 'Requisitions pipeline';
  const activeRecruiters = analytics?.active_recruiters ?? 0;
  const recruitersSub = analytics?.recruiters_sub ?? 'Recruiting team';
  const accuracy = analytics?.screening_accuracy ?? 'Ready';
  const accuracySub = analytics?.accuracy_sub ?? 'Resume parsing active';
  const atsStatus = analytics?.ats_status ?? 'Online';
  const atsSub = analytics?.ats_sub ?? 'Connected to system';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 rounded-2xl p-6 sm:p-8 text-white shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/20 text-purple-200 border border-purple-400/30 text-xs font-semibold mb-3">
              <Building2 className="w-3.5 h-3.5" />
              Admin Operations Portal
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Welcome back, {user?.full_name}
            </h1>
            <p className="text-slate-300 text-sm mt-1">
              Organization: {analytics?.organization || user?.company_or_institution || 'Corporate Admin'} • Job Controls, Candidate Ranking & Approval Center
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => { setPostMode('form'); setShowPostModal(true); }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs sm:text-sm font-bold shadow-md transition-all cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Post New Requisition</span>
            </button>

            <div className="bg-white/10 backdrop-blur-md rounded-xl p-3.5 border border-white/10 text-center min-w-[150px]">
              <span className="text-xs text-purple-200 font-medium">Platform Status</span>
              <div className="text-lg font-bold text-emerald-400 flex items-center justify-center gap-1.5 mt-0.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                Platform Active
              </div>
              <span className="text-[11px] text-slate-300">ATS Synchronized</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Tab Navigation Bar */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-white p-2 rounded-2xl shadow-sm">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
              activeTab === 'dashboard'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Admin Dashboard</span>
          </button>

          <button
            onClick={() => setActiveTab('requisitions')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
              activeTab === 'requisitions'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Briefcase className="w-4 h-4" />
            <span>Job Requisitions</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              activeTab === 'requisitions' ? 'bg-purple-700 text-white' : 'bg-slate-100 text-slate-700'
            }`}>
              {requisitions.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('approvals')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
              activeTab === 'approvals'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Candidate Ranking & Approvals</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              activeTab === 'approvals' ? 'bg-purple-700 text-white' : 'bg-slate-100 text-slate-700'
            }`}>
              {candidates.length}
            </span>
          </button>
        </div>

        <span className="hidden md:inline-flex text-xs text-slate-400 font-medium px-3">
          Admin Management & Controls
        </span>
      </div>

      {/* Global Notification */}
      {notification && (
        <div className={`p-4 rounded-xl text-xs sm:text-sm flex items-start justify-between gap-3 border transition-all ${
          notification.type === 'success' 
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
            : 'bg-red-50 border-red-200 text-red-800'
        }`}>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span className="font-semibold">{notification.message}</span>
          </div>
          <button 
            onClick={() => setNotification(null)}
            className="text-slate-400 hover:text-slate-600 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: EXECUTIVE DASHBOARD                                                */}
      {/* ========================================================================= */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {/* Metrics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Headcount Requisitions</span>
                <span className="p-2 rounded-xl bg-purple-50 text-purple-600">
                  <Briefcase className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">{loadingAnalytics ? '...' : totalReqs}</div>
              <span className="text-xs text-emerald-600 font-medium mt-1 inline-block">{reqsSub}</span>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Recruiters</span>
                <span className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <Users className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">{loadingAnalytics ? '...' : activeRecruiters}</div>
              <span className="text-xs text-slate-500 font-medium mt-1 inline-block">{recruitersSub}</span>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Screening Accuracy</span>
                <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                  <TrendingUp className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">{loadingAnalytics ? '...' : accuracy}</div>
              <span className="text-xs text-emerald-600 font-medium mt-1 inline-block">{accuracySub}</span>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">ATS Synchronization</span>
                <span className="p-2 rounded-xl bg-amber-50 text-amber-600">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">{loadingAnalytics ? '...' : atsStatus}</div>
              <span className="text-xs text-slate-500 font-medium mt-1 inline-block">{atsSub}</span>
            </div>
          </div>

          {/* Strategic Overview Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Talent Acquisition & Strategic Workforce Overview
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              As an <strong>Admin</strong>, you oversee recruitment operations across departments. Post or remove requisitions, inspect AI-ranked candidates, flag competency gaps, and make final shortlisting, offer, or rejection decisions across your organization.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3">
              <div className="p-4 bg-purple-50/60 rounded-xl border border-purple-100 text-xs text-purple-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Briefcase className="w-4 h-4 text-purple-600" />
                  Requisition Oversight
                </div>
                <p className="text-purple-700">Track active positions and applicants across Engineering, AI, and Product.</p>
              </div>

              <div className="p-4 bg-blue-50/60 rounded-xl border border-blue-100 text-xs text-blue-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-blue-600" />
                  Standardized Scoring
                </div>
                <p className="text-blue-700">Audit compatibility match scores (≥85% accuracy target) and hiring indices.</p>
              </div>

              <div className="p-4 bg-emerald-50/60 rounded-xl border border-emerald-100 text-xs text-emerald-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Approval Workflow
                </div>
                <p className="text-emerald-700">Approve top screened candidates or advance them directly to offer stage.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: JOB REQUISITIONS                                                   */}
      {/* ========================================================================= */}
      {activeTab === 'requisitions' && (
        <div className="space-y-6">
          {/* Search & Department Filters */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search requisitions by title, department, or required skills..."
                value={reqSearch}
                onChange={(e) => setReqSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              <Filter className="w-3.5 h-3.5 text-slate-400 ml-1 mr-0.5" />
              {reqDepts.map((dept) => (
                <button
                  key={dept}
                  onClick={() => setReqDeptFilter(dept)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    reqDeptFilter === dept
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {dept}
                </button>
              ))}
              <button
                onClick={() => { setPostMode('form'); setShowPostModal(true); }}
                className="ml-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white whitespace-nowrap transition-colors shadow-xs"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Create Requisition</span>
              </button>
            </div>
          </div>

          {/* Requisitions List */}
          {loadingReqs ? (
            <div className="py-16 text-center text-slate-500">
              <div className="w-8 h-8 border-3 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-xs font-semibold">Loading organization requisitions...</p>
            </div>
          ) : filteredReqs.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <Briefcase className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h3 className="font-bold text-slate-800 text-base">No Requisitions Found</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                No active job requisitions currently match your filter criteria.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredReqs.map((req) => {
                const skills = (req.required_skills || '').split(',').map(s => s.trim()).filter(Boolean);

                return (
                  <div key={req.job_id} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-3 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {req.company && (
                              <span className="text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                {req.company}
                              </span>
                            )}
                            <span className="text-[11px] font-bold text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-md border border-purple-200">
                              {req.department || 'Engineering'}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-slate-900 mt-1.5 leading-snug">
                            {req.job_title}
                          </h3>
                        </div>

                        <div className="text-center bg-purple-50 px-3 py-1 rounded-xl border border-purple-100">
                          <span className="text-[10px] text-purple-600 font-bold block">APPLICANTS</span>
                          <span className="text-base font-extrabold text-purple-950">{req.applicants_count}</span>
                        </div>
                      </div>

                      <div className="mt-1">
                        <ExpandableJobDetails
                          description={req.job_description || 'Active organizational requisition managed by talent acquisition.'}
                          skills={skills}
                          experience={req.experience_required}
                          accent="purple"
                        />
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-400">
                      <div>
                        <span>Requisition #{req.job_id}</span>
                        <span className="mx-1.5">•</span>
                        <span>{req.created_at ? new Date(req.created_at).toLocaleDateString() : 'Recently'}</span>
                      </div>

                      {confirmDeleteJobId === req.job_id ? (
                        <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2 py-1 rounded-xl">
                          <button
                            onClick={() => handleDeleteRequisition(req.job_id, req.job_title)}
                            disabled={deletingJobId === req.job_id}
                            className="px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition-colors disabled:opacity-50"
                          >
                            {deletingJobId === req.job_id ? 'Removing...' : 'Confirm'}
                          </button>
                          <button
                            onClick={() => setConfirmDeleteJobId(null)}
                            disabled={deletingJobId === req.job_id}
                            className="px-2 py-0.5 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteJobId(req.job_id)}
                          title="Remove job requisition"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: CANDIDATE APPROVALS                                                */}
      {/* ========================================================================= */}
      {activeTab === 'approvals' && (
        <div className="space-y-6">
          {/* Search & Status Filters */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search candidates by name, email, or applied role..."
                value={candSearch}
                onChange={(e) => setCandSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {requisitions.length > 0 && (
                <select
                  value={reqJobFilter}
                  onChange={(e) => setReqJobFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                >
                  <option value="All">All Requisitions</option>
                  {requisitions.map((r) => (
                    <option key={r.job_id} value={String(r.job_id)}>
                      {r.job_title}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                <Filter className="w-3.5 h-3.5 text-slate-400 ml-1 mr-0.5" />
                {['All', 'Applied', 'Screened', 'Shortlisted', 'Offer Extended', 'Rejected'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      statusFilter === st
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Candidate Table / Cards */}
          {loadingCandidates ? (
            <div className="py-16 text-center text-slate-500">
              <div className="w-8 h-8 border-3 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-xs font-semibold">Loading candidate approval pool...</p>
            </div>
          ) : filteredCandidates.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h3 className="font-bold text-slate-800 text-base">No Candidates Found</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                No candidate applications currently match your filter criteria.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px] font-semibold">
                    <tr>
                      <th className="py-3.5 px-3 text-center">Rank</th>
                      <th className="py-3.5 px-4">Candidate</th>
                      <th className="py-3.5 px-4">Applied Role & Dept</th>
                      <th className="py-3.5 px-4 text-center">Compatibility</th>
                      <th className="py-3.5 px-4 text-center">Hiring Score</th>
                      <th className="py-3.5 px-4 text-center">Status</th>
                      <th className="py-3.5 px-4 text-right">Admin Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCandidates.map((cand, idx) => {
                      const isUpdating = updatingMatchId === cand.match_id;

                      return (
                        <tr key={cand.match_id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 px-3 text-center">
                            <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-extrabold ${
                              idx === 0
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}>
                              #{idx + 1}
                            </span>
                          </td>

                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => handleOpenDossier(cand)}
                              className="text-left group"
                            >
                              <div className="font-bold text-slate-900 group-hover:text-purple-700 text-sm transition-colors">
                                {cand.name}
                              </div>
                            </button>
                            <div className="text-slate-500 text-[11px]">{cand.email}</div>
                            {cand.education && (
                              <div className="text-slate-400 text-[10px] mt-0.5 truncate max-w-xs">{cand.education}</div>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-800">{cand.job_title}</div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {cand.company && (
                                <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                  {cand.company}
                                </span>
                              )}
                              <span className="inline-block px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600">
                                {cand.department}
                              </span>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <span className="inline-block px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200">
                              {cand.match_score}%
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <span className="inline-block px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              {cand.hiring_score}/100
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <span className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                              cand.status === 'Shortlisted' || cand.status === 'Offer Extended'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : cand.status === 'Rejected'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-purple-50 text-purple-800 border-purple-200'
                            }`}>
                              {cand.status}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleOpenDossier(cand)}
                                title="View candidate resume, certifications, projects, and skill gap"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-purple-50 text-slate-700 hover:text-purple-700 font-semibold text-[11px] border border-slate-200 hover:border-purple-200 transition-colors"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Dossier</span>
                              </button>
                              <button
                                onClick={() => handleStatusUpdate(cand.match_id, 'Shortlisted', cand.name)}
                                disabled={isUpdating || cand.status === 'Shortlisted'}
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-[11px] border border-emerald-200 disabled:opacity-40 transition-colors"
                              >
                                Shortlist
                              </button>
                              <button
                                onClick={() => handleStatusUpdate(cand.match_id, 'Offer Extended', cand.name)}
                                disabled={isUpdating || cand.status === 'Offer Extended'}
                                className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 font-semibold text-[11px] border border-purple-200 disabled:opacity-40 transition-colors"
                              >
                                Offer
                              </button>
                              <button
                                onClick={() => handleStatusUpdate(cand.match_id, 'Rejected', cand.name)}
                                disabled={isUpdating || cand.status === 'Rejected'}
                                className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px] border border-rose-200 disabled:opacity-40 transition-colors"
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
      {/* MODAL: ADMIN POST JOB REQUISITION / UPLOAD JD                             */}
      {/* ========================================================================= */}
      {showPostModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 flex items-center gap-2 text-base">
                <PlusCircle className="w-5 h-5 text-purple-600" />
                <span>Post New Job Requisition</span>
              </h3>
              <button
                onClick={() => setShowPostModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 pt-4 flex gap-2 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setPostMode('form')}
                className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
                  postMode === 'form'
                    ? 'border-purple-600 text-purple-700'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                Structured Job Form
              </button>
              <button
                type="button"
                onClick={() => setPostMode('jd')}
                className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 ${
                  postMode === 'jd'
                    ? 'border-purple-600 text-purple-700'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Upload JD (PDF / DOCX / Text)</span>
              </button>
            </div>

            {postMode === 'form' ? (
              <form onSubmit={handlePostJobSubmit} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Job Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Senior ML Platform Engineer"
                    value={jobForm.job_title}
                    onChange={(e) => setJobForm({ ...jobForm, job_title: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Department</label>
                    <input
                      type="text"
                      placeholder="e.g. AI & Data"
                      value={jobForm.department}
                      onChange={(e) => setJobForm({ ...jobForm, department: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Experience Required</label>
                    <input
                      type="text"
                      placeholder="e.g. 3+ years"
                      value={jobForm.experience_required}
                      onChange={(e) => setJobForm({ ...jobForm, experience_required: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Required Skills * (comma separated)</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Python, FastAPI, SQL, Machine Learning"
                    value={jobForm.required_skills}
                    onChange={(e) => setJobForm({ ...jobForm, required_skills: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Job Description</label>
                  <textarea
                    rows={3}
                    placeholder="Describe responsibilities, qualifications, and team context..."
                    value={jobForm.job_description}
                    onChange={(e) => setJobForm({ ...jobForm, job_description: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPostModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={postingJob}
                    className="px-5 py-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-xl shadow-sm transition-colors disabled:opacity-50"
                  >
                    {postingJob ? 'Posting...' : 'Publish Job'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleUploadJDSubmit} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Upload JD Document (.pdf, .docx, .txt)</label>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    onChange={(e) => setJdFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100 border border-slate-200 rounded-xl p-1.5"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Or Paste Raw Job Description</label>
                  <textarea
                    rows={4}
                    placeholder="Paste job description text here if not uploading a file..."
                    value={jdRawText}
                    onChange={(e) => setJdRawText(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPostModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={postingJob}
                    className="px-5 py-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-xl shadow-sm transition-colors disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                  <FileText className="w-4 h-4 text-purple-600" />
                  <span>Candidate Dossier & Resume Details</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Requisition: <strong>{dossierRow.job_title}</strong> ({dossierRow.department})
                </p>
              </div>
              <button
                onClick={() => { setDossierRow(null); setDossierData(null); setDossierError(null); }}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              {loadingDossier ? (
                <div className="py-16 text-center text-xs text-slate-500">
                  <div className="w-8 h-8 border-2 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                  Loading stored candidate dossier from database...
                </div>
              ) : dossierError ? (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                  <span>{dossierError}</span>
                </div>
              ) : dossierData && (
                <>
                  {/* Profile Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-xl font-bold text-slate-900">{dossierData.candidate.name}</h4>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-100 text-purple-800 border border-purple-200">
                          {dossierData.recommendation}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {dossierData.candidate.email} • {dossierData.candidate.phone || 'Phone not provided'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 self-start">
                      <FileText className="w-4 h-4 text-purple-600" />
                      <span className="text-xs font-semibold text-slate-800">
                        {dossierData.candidate.resume_path || 'Resume.pdf'}
                      </span>
                    </div>
                  </div>

                  {/* Top Scores */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <span className="text-[11px] text-slate-500">Compatibility</span>
                      <div className="text-lg font-bold text-blue-600 mt-0.5">{dossierData.match_score}%</div>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <span className="text-[11px] text-slate-500">Hiring Score</span>
                      <div className="text-lg font-bold text-emerald-600 mt-0.5">{dossierData.hiring_score}/100</div>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <span className="text-[11px] text-slate-500">Experience</span>
                      <div className="text-sm font-bold text-slate-800 mt-1">{dossierData.candidate.experience || 'N/A'}</div>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <span className="text-[11px] text-slate-500">Status</span>
                      <div className="text-sm font-bold text-purple-700 mt-1">{dossierData.status}</div>
                    </div>
                  </div>

                  {/* Sub-score Breakdown */}
                  {(dossierData.skill_match_score != null || dossierData.semantic_similarity != null) && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {dossierData.skill_match_score != null && (
                        <div className="px-3 py-1.5 rounded-lg bg-blue-50/70 border border-blue-100 text-[11px] text-blue-900 flex items-center justify-between">
                          <span>Skill Match</span>
                          <strong>{dossierData.skill_match_score}%</strong>
                        </div>
                      )}
                      {dossierData.experience_match_score != null && (
                        <div className="px-3 py-1.5 rounded-lg bg-indigo-50/70 border border-indigo-100 text-[11px] text-indigo-900 flex items-center justify-between">
                          <span>Exp Match</span>
                          <strong>{dossierData.experience_match_score}%</strong>
                        </div>
                      )}
                      {dossierData.semantic_similarity != null && (
                        <div className="px-3 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-100 text-[11px] text-emerald-900 flex items-center justify-between">
                          <span>Vector Fit</span>
                          <strong>{dossierData.semantic_similarity}%</strong>
                        </div>
                      )}
                      {dossierData.scoring_engine && (
                        <div className="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] text-slate-700 font-semibold truncate flex items-center justify-center">
                          {dossierData.scoring_engine}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Education */}
                  {dossierData.candidate.education && (
                    <div className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50/80 p-3 rounded-xl border border-slate-200/70">
                      <GraduationCap className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                      <span>Education: <strong>{dossierData.candidate.education}</strong></span>
                    </div>
                  )}

                  {/* Parsed Resume Skills */}
                  {dossierData.candidate.skills && (
                    <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200/70 space-y-2">
                      <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                        Extracted Resume Skills
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {dossierData.candidate.skills.split(',').map((s) => s.trim()).filter(Boolean).map((skill, sIdx) => (
                          <span key={sIdx} className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-medium text-slate-700">
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Certifications */}
                  {dossierData.candidate.certifications && (
                    <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50/70 p-3 rounded-xl border border-amber-200/60">
                      <BookmarkCheck className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <strong className="block text-[11px] text-amber-950 uppercase tracking-wider mb-1">
                          Accredited Certifications:
                        </strong>
                        <div className="flex flex-wrap gap-1.5">
                          {dossierData.candidate.certifications.split(';').map((c) => c.trim()).filter(Boolean).map((cert, cIdx) => (
                            <span key={cIdx} className="px-2 py-0.5 rounded bg-white border border-amber-300 text-amber-900 text-[11px] font-medium">
                              {cert}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Portfolio Projects */}
                  {dossierData.candidate.projects && (() => {
                    let projs = [];
                    try {
                      const parsed = JSON.parse(dossierData.candidate.projects);
                      projs = Array.isArray(parsed) ? parsed : [parsed];
                    } catch {
                      projs = dossierData.candidate.projects.split(';').map(p => ({ title: p.trim(), link: null, highlights: [] }));
                    }
                    projs = projs.filter(p => (typeof p === 'object' ? p?.title : p));
                    if (projs.length === 0) return null;

                    return (
                      <div className="text-xs text-indigo-900 bg-indigo-50/60 p-3.5 rounded-xl border border-indigo-200/60 space-y-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-950 uppercase tracking-wider">
                          <FolderGit2 className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Key Portfolio Projects ({projs.length}):</span>
                        </div>
                        <div className="space-y-2">
                          {projs.map((p, pIdx) => {
                            const isObj = typeof p === 'object' && p !== null;
                            const title = isObj ? p.title : p;
                            const link = isObj ? p.link : null;
                            const highlights = isObj ? (p.highlights || (p.description ? [p.description] : [])) : [];
                            return (
                              <div key={pIdx} className="bg-white/90 p-2.5 rounded-lg border border-indigo-100 text-[11px] space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-bold text-slate-900">{title}</span>
                                  {link && (
                                    <a
                                      href={link.startsWith('http') ? link : `https://${link}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[10px] text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded border border-indigo-200 font-semibold transition-colors flex-shrink-0"
                                    >
                                      <Github className="w-3 h-3" />
                                      <span>Demo / Repo</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                  )}
                                </div>
                                {highlights.length > 0 && (
                                  <ul className="pl-4 space-y-0.5 text-slate-600 list-disc">
                                    {highlights.slice(0, 3).map((h, hIdx) => (
                                      <li key={hIdx} className="leading-relaxed">{h}</li>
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
                    <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200/70">
                      <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5 mb-2">
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Matched Required Skills ({dossierData.matched_skills.length})
                      </span>
                      {dossierData.matched_skills.length === 0 ? (
                        <p className="text-xs text-slate-400 italic">No direct required skill matches.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {dossierData.matched_skills.map((skill, sIdx) => (
                            <span key={sIdx} className="px-2 py-0.5 bg-white border border-emerald-300 text-emerald-800 rounded text-[11px] font-semibold">
                              {skill}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-3.5 rounded-xl bg-rose-50/50 border border-rose-200/70">
                      <span className="text-xs font-bold text-rose-900 flex items-center gap-1.5 mb-2">
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                        Missing Competencies ({dossierData.missing_skills.length})
                      </span>
                      {dossierData.missing_skills.length === 0 ? (
                        <p className="text-xs text-emerald-700 font-semibold">100% Skill Coverage! No gaps identified.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {dossierData.missing_skills.map((skill, sIdx) => (
                            <span key={sIdx} className="px-2 py-0.5 bg-white border border-rose-300 text-rose-800 rounded text-[11px] font-semibold">
                              {skill}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Upskilling Notes */}
                  {dossierData.recommendation_notes && (
                    <div className="bg-blue-50/60 p-3.5 rounded-xl border border-blue-100 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
                        <BookOpen className="w-4 h-4 text-blue-600" />
                        <span>Evaluation Summary & Upskilling Notes</span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{dossierData.recommendation_notes}</p>
                    </div>
                  )}

                  {/* Stored Interview Prep Questions */}
                  {dossierData.questions?.length > 0 && (
                    <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                        <HelpCircle className="w-4 h-4 text-purple-600" />
                        <span>Role-Specific Interview Questions ({dossierData.questions.length})</span>
                      </div>
                      <div className="space-y-2">
                        {dossierData.questions.map((q, qIdx) => (
                          <div key={qIdx} className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs space-y-1">
                            <div className="flex items-center gap-2 text-[10px] font-bold">
                              <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">{q.category}</span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{q.difficulty_level}</span>
                              <span className="text-slate-400 font-normal ml-auto">{q.response_time}</span>
                            </div>
                            <p className="text-slate-800 leading-relaxed">{q.question_text}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleStatusUpdate(dossierRow.match_id, 'Shortlisted', dossierRow.name)}
                  disabled={updatingMatchId === dossierRow.match_id || (dossierData?.status || dossierRow.status) === 'Shortlisted'}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs disabled:opacity-40 transition-colors"
                >
                  Shortlist
                </button>
                <button
                  onClick={() => handleStatusUpdate(dossierRow.match_id, 'Offer Extended', dossierRow.name)}
                  disabled={updatingMatchId === dossierRow.match_id || (dossierData?.status || dossierRow.status) === 'Offer Extended'}
                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs disabled:opacity-40 transition-colors"
                >
                  Extend Offer
                </button>
                <button
                  onClick={() => handleStatusUpdate(dossierRow.match_id, 'Rejected', dossierRow.name)}
                  disabled={updatingMatchId === dossierRow.match_id || (dossierData?.status || dossierRow.status) === 'Rejected'}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs disabled:opacity-40 transition-colors"
                >
                  Reject
                </button>
              </div>
              <button
                onClick={() => { setDossierRow(null); setDossierData(null); setDossierError(null); }}
                className="px-4 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-xs transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
