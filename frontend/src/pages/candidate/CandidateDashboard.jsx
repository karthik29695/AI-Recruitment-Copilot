import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import DashboardShell from '../../components/DashboardShell';
import ExpandableJobDetails from '../../components/ExpandableJobDetails';
import StatusBadge from '../../components/StatusBadge';
import ScoreBar from '../../components/ScoreBar';
import InterviewSimulatorPanel from '../../components/InterviewSimulatorPanel';
import VoiceScreeningPanel from '../../components/VoiceScreeningPanel';
import OfficialAssessmentRunner from '../../components/OfficialAssessmentRunner';
import { FeedbackWidget } from '../../components/AnalyticsCharts';
import {
  getCandidateProfileApi,
  uploadCandidateResumeApi,
  getCandidateJobsApi,
  applyToJobApi,
  getCandidateApplicationsApi,
} from '../../api/candidate';
import {
  User,
  FileText,
  CheckCircle2,
  Award,
  BookOpen,
  UploadCloud,
  AlertCircle,
  FolderGit2,
  BookmarkCheck,
  ExternalLink,
  Github,
  Briefcase,
  Search,
  Check,
  Send,
  ArrowRight,
  X,
  Clock,
  Mic,
  Play,
  Volume2,
} from 'lucide-react';

export default function CandidateDashboard() {
  const { user } = useAuth();
  const fileInputRef = useRef(null);

  // Tab State: 'dashboard' | 'browse_jobs' | 'applied_jobs' | 'interview_simulator'
  const [activeTab, setActiveTab] = useState('dashboard');
  const [simulatorJobId, setSimulatorJobId] = useState(null);

  // Profile State
  const [profile, setProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(null);
  const [uploadError, setUploadError] = useState(null);

  // Jobs State
  const [jobs, setJobs] = useState([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [jobSearch, setJobSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState('All');
  const [applyingJobId, setApplyingJobId] = useState(null);
  const [applyNotification, setApplyNotification] = useState(null);

  // Applications State
  const [applications, setApplications] = useState([]);
  const [loadingApplications, setLoadingApplications] = useState(false);

  useEffect(() => {
    loadAllData();
  }, []);

  async function loadAllData() {
    await Promise.all([loadProfile(), loadJobs(), loadApplications()]);
  }

  async function loadProfile() {
    setLoadingProfile(true);
    try {
      const data = await getCandidateProfileApi();
      setProfile(data);
    } catch (err) {
      console.warn('Could not load profile:', err);
    } finally {
      setLoadingProfile(false);
    }
  }

  async function loadJobs() {
    setLoadingJobs(true);
    try {
      const data = await getCandidateJobsApi();
      setJobs(data || []);
    } catch (err) {
      console.warn('Could not load jobs:', err);
    } finally {
      setLoadingJobs(false);
    }
  }

  async function loadApplications() {
    setLoadingApplications(true);
    try {
      const data = await getCandidateApplicationsApi();
      setApplications(data || []);
    } catch (err) {
      console.warn('Could not load applications:', err);
    } finally {
      setLoadingApplications(false);
    }
  }

  async function processResumeFile(file) {
    if (!file) return;

    setUploading(true);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      const res = await uploadCandidateResumeApi(file);
      setUploadSuccess(res);
      await loadProfile();
      await loadJobs();
      await loadApplications();
    } catch (err) {
      setUploadError(err.message || 'Failed to upload and parse resume.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    await processResumeFile(file);
  }

  async function handleDrop(e) {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    await processResumeFile(file);
  }

  async function handleApply(jobId, jobTitle) {
    setApplyingJobId(jobId);
    setApplyNotification(null);

    try {
      const res = await applyToJobApi(jobId);
      setApplyNotification({
        type: 'success',
        message: `Successfully applied to ${jobTitle}! Your profile was evaluated at ${res.match_score}% match.`,
      });
      await Promise.all([loadJobs(), loadApplications()]);
    } catch (err) {
      setApplyNotification({
        type: 'error',
        message: err.message || `Failed to apply to ${jobTitle}.`,
      });
    } finally {
      setApplyingJobId(null);
    }
  }

  // Parse lists
  const skillsList = profile?.skills
    ? profile.skills.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  let projectsList = [];
  if (profile?.projects) {
    if (Array.isArray(profile.projects)) {
      projectsList = profile.projects;
    } else if (typeof profile.projects === 'string') {
      try {
        const parsed = JSON.parse(profile.projects);
        if (Array.isArray(parsed)) {
          projectsList = parsed;
        } else if (parsed && typeof parsed === 'object') {
          projectsList = [parsed];
        } else {
          projectsList = profile.projects.split(';').map((p) => p.trim()).filter(Boolean);
        }
      } catch (e) {
        projectsList = profile.projects.split(';').map((p) => p.trim()).filter(Boolean);
      }
    }
  }

  const certificationsList = profile?.certifications
    ? profile.certifications.split(';').map((c) => c.trim()).filter(Boolean)
    : [];

  // Filter jobs
  const departments = ['All', ...new Set(jobs.map((j) => j.department).filter(Boolean))];
  const filteredJobs = jobs.filter((j) => {
    const matchesSearch =
      (j.job_title || '').toLowerCase().includes(jobSearch.toLowerCase()) ||
      (j.required_skills || '').toLowerCase().includes(jobSearch.toLowerCase()) ||
      (j.job_description || '').toLowerCase().includes(jobSearch.toLowerCase());
    const matchesDept = selectedDept === 'All' || j.department === selectedDept;
    return matchesSearch && matchesDept;
  });

  const navItems = [
    { id: 'dashboard', label: 'Dashboard & Profile', icon: User },
    { id: 'browse_jobs', label: 'Browse Jobs', icon: Briefcase, count: jobs.length },
    { id: 'applied_jobs', label: 'Jobs Applied', icon: Send, count: applications.length },
    { id: 'official_assessments', label: 'Official Assessments', icon: Award },
    { id: 'interview_simulator', label: 'Mock Practice (Private)', icon: Mic },
    { id: 'voice_screening', label: 'Voice Practice (Private)', icon: Volume2 },
  ];

  const candidateDisplayName = profile?.name || user?.full_name || 'Candidate';
  const candidateEducation =
    profile?.education || user?.company_or_institution || 'Career & Application Workspace';

  return (
    <DashboardShell
      portalLabel="Career Workspace"
      navSectionLabel="Candidate Menu"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      pageTitle={`Welcome back, ${candidateDisplayName}`}
      pageSubtitle={`${candidateEducation} • Resume profiling, skill verification & job applications`}
      headerActions={
        <div className="flex items-center gap-2">
          <div className="flex items-center divide-x divide-[#E2E8F0] bg-white border border-[#E2E8F0] rounded-[10px]">
            <div className="px-3.5 py-2 text-center">
              <div className="text-[11px] font-medium text-[#64748B]">Open Roles</div>
              <div className="text-[15px] font-semibold text-[#111827] tabular-nums">
                {jobs.length}
              </div>
            </div>
            <div className="px-3.5 py-2 text-center">
              <div className="text-[11px] font-medium text-[#64748B]">Applied</div>
              <div className="text-[15px] font-semibold text-[#2563EB] tabular-nums">
                {applications.length}
              </div>
            </div>
            <div className="px-3.5 py-2 text-center">
              <div className="text-[11px] font-medium text-[#64748B]">Skills</div>
              <div className="text-[15px] font-semibold text-[#059669] tabular-nums">
                {skillsList.length}
              </div>
            </div>
          </div>
        </div>
      }
    >
      {/* Global Alerts / Notification */}
      {applyNotification && (
        <div
          className={`p-3.5 rounded-[10px] text-[13px] flex items-center justify-between gap-3 border ${
            applyNotification.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#059669]'
              : 'bg-red-50 border-red-200 text-[#DC2626]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {applyNotification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span className="font-medium">{applyNotification.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setApplyNotification(null)}
            className="p-1 rounded hover:bg-black/5 text-current"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: DASHBOARD & PROFILE                                               */}
      {/* ========================================================================= */}
      {activeTab === 'dashboard' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Column (8 Cols): Resume Upload, Profile, Projects, Certifications */}
          <div className="lg:col-span-8 space-y-6">
            {/* 1. Resume Document & Parsing Zone */}
            <section className="rc-panel p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-[8px] bg-[#EFF6FF] border border-blue-200 text-[#2563EB] flex items-center justify-center flex-shrink-0">
                    <UploadCloud className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold text-[#111827]">
                      Resume Document
                    </h2>
                    <p className="text-[12px] text-[#64748B]">
                      Upload your PDF or DOCX resume to extract skills, education, projects, and certifications.
                    </p>
                  </div>
                </div>

                {profile?.resume_path && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[11px] font-medium bg-emerald-50 text-[#059669] border border-emerald-200 self-start sm:self-auto flex-shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Resume Parsed
                  </span>
                )}
              </div>

              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileSelect}
                accept=".pdf,.docx,.doc,.txt"
                className="hidden"
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`border border-dashed rounded-[10px] p-6 text-center cursor-pointer transition-colors ${
                  isDragOver
                    ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-[#EFF6FF]/30'
                }`}
              >
                <div className="w-9 h-9 rounded-[8px] bg-white border border-[#E2E8F0] text-[#64748B] flex items-center justify-center mx-auto mb-2.5">
                  <FileText className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <p className="text-[13px] font-medium text-[#111827]">
                  {uploading
                    ? 'Parsing and indexing resume...'
                    : 'Drag and drop your resume here, or click to browse'}
                </p>
                <p className="text-[12px] text-[#64748B] mt-1">
                  Supported formats: PDF, DOCX, DOC, TXT
                </p>
              </div>

              {uploadError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-[8px] text-[12px] text-[#DC2626] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{uploadError}</span>
                </div>
              )}

              {uploadSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-[8px] text-[12px] text-[#059669] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{uploadSuccess.message}</div>
                    <div className="text-[#059669]/90 mt-0.5">
                      Extraction confidence: {uploadSuccess.extraction_accuracy}% •{' '}
                      {uploadSuccess.skills?.length || 0} skills indexed
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-[#E2E8F0] text-[12px]">
                <span className="text-[#64748B]">Active File</span>
                <span className="font-medium text-[#111827] truncate max-w-[260px]">
                  {profile?.resume_path || 'No file uploaded yet'}
                </span>
              </div>
            </section>

            {/* 2. Candidate Profile (Structured Key-Value Table/List) */}
            <section className="rc-panel p-6 space-y-4">
              <div className="flex items-center justify-between pb-3.5 border-b border-[#E2E8F0]">
                <div>
                  <h2 className="text-[15px] font-semibold text-[#111827]">
                    Candidate Profile
                  </h2>
                  <p className="text-[12px] text-[#64748B]">
                    Structured details extracted from your resume and account
                  </p>
                </div>
                <span className="text-[11px] font-medium text-[#64748B] bg-[#F1F5F9] border border-[#E2E8F0] px-2.5 py-1 rounded-[6px] tabular-nums">
                  ID #{profile?.candidate_id || user?.id}
                </span>
              </div>

              {loadingProfile ? (
                <div className="py-6 text-[12px] text-[#64748B]">Loading profile details...</div>
              ) : (
                <dl className="divide-y divide-[#E2E8F0] text-[13px]">
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                    <dt className="text-[#64748B] font-medium">Full Name</dt>
                    <dd className="sm:col-span-2 text-[#111827] font-medium">
                      {profile?.name || user?.full_name}
                    </dd>
                  </div>
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                    <dt className="text-[#64748B] font-medium">Email</dt>
                    <dd className="sm:col-span-2 text-[#111827]">
                      {profile?.email || user?.email}
                    </dd>
                  </div>
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                    <dt className="text-[#64748B] font-medium">Phone</dt>
                    <dd className="sm:col-span-2 text-[#111827]">
                      {profile?.phone || <span className="text-[#94A3B8]">Not specified</span>}
                    </dd>
                  </div>
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                    <dt className="text-[#64748B] font-medium">Experience</dt>
                    <dd className="sm:col-span-2 text-[#111827]">
                      {profile?.experience || 'Fresh Graduate / Student'}
                    </dd>
                  </div>
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                    <dt className="text-[#64748B] font-medium">Education</dt>
                    <dd className="sm:col-span-2 text-[#111827]">
                      {profile?.education || (
                        <span className="text-[#94A3B8]">Degree not parsed yet</span>
                      )}
                    </dd>
                  </div>
                </dl>
              )}
            </section>

            {/* 3. Extracted Projects */}
            <section className="rc-panel p-6 space-y-4">
              <div className="flex items-center justify-between pb-3.5 border-b border-[#E2E8F0]">
                <div className="flex items-center gap-2">
                  <FolderGit2 className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                  <h2 className="text-[15px] font-semibold text-[#111827]">
                    Extracted Projects
                  </h2>
                </div>
                <span className="text-[12px] font-medium text-[#64748B] tabular-nums">
                  {projectsList.length} indexed
                </span>
              </div>

              {projectsList.length === 0 ? (
                <div className="py-8 text-center text-[12px] text-[#64748B] bg-[#F8FAFC] rounded-[10px] border border-dashed border-[#E2E8F0] px-4">
                  Upload your resume to automatically detect and index technical projects.
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {projectsList.map((proj, idx) => {
                    const isObj = typeof proj === 'object' && proj !== null;
                    const title = isObj ? proj.title : proj;
                    const link = isObj ? proj.link : null;
                    const highlights = isObj
                      ? proj.highlights || (proj.description ? [proj.description] : [])
                      : [];
                    const description = isObj ? proj.description : '';

                    return (
                      <div key={idx} className="py-4 first:pt-1 last:pb-1 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-5 h-5 rounded-[6px] bg-[#F1F5F9] border border-[#E2E8F0] text-[#64748B] font-semibold text-[11px] flex items-center justify-center flex-shrink-0 tabular-nums">
                              {idx + 1}
                            </span>
                            <h3 className="text-[14px] font-semibold text-[#111827] leading-snug">
                              {title}
                            </h3>
                          </div>
                          {link && (
                            <a
                              href={link.startsWith('http') ? link : `https://${link}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] hover:bg-[#F8FAFC] text-[#111827] text-[11px] font-medium transition-colors flex-shrink-0"
                            >
                              <Github className="w-3.5 h-3.5 text-[#64748B]" />
                              <span>Code / Demo</span>
                              <ExternalLink className="w-3 h-3 text-[#94A3B8]" />
                            </a>
                          )}
                        </div>

                        {highlights.length > 0 ? (
                          <ul className="pl-7 space-y-1 text-[13px] text-[#64748B] list-disc marker:text-[#94A3B8]">
                            {highlights.map((h, hIdx) => (
                              <li key={hIdx} className="leading-relaxed">
                                {h}
                              </li>
                            ))}
                          </ul>
                        ) : description ? (
                          <p className="pl-7 text-[13px] text-[#64748B] leading-relaxed">
                            {description}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 4. Certifications & Licenses */}
            <section className="rc-panel p-6 space-y-4">
              <div className="flex items-center justify-between pb-3.5 border-b border-[#E2E8F0]">
                <div className="flex items-center gap-2">
                  <BookmarkCheck className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                  <h2 className="text-[15px] font-semibold text-[#111827]">
                    Certifications & Licenses
                  </h2>
                </div>
                <span className="text-[12px] font-medium text-[#64748B] tabular-nums">
                  {certificationsList.length} verified
                </span>
              </div>

              {certificationsList.length === 0 ? (
                <div className="py-8 text-center text-[12px] text-[#64748B] bg-[#F8FAFC] rounded-[10px] border border-dashed border-[#E2E8F0] px-4">
                  Upload your resume to automatically extract certifications (NPTEL, Oracle, Cisco, AWS, etc.).
                </div>
              ) : (
                <ul className="divide-y divide-[#E2E8F0]">
                  {certificationsList.map((cert, idx) => (
                    <li
                      key={idx}
                      className="py-2.5 first:pt-1 last:pb-1 flex items-center gap-2.5 text-[13px] text-[#111827]"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#059669] flex-shrink-0" strokeWidth={1.75} />
                      <span>{cert}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Secondary Column (4 Cols): Technical Skills & Quick Actions */}
          <div className="lg:col-span-4 space-y-6">
            {/* Technical Skills */}
            <section className="rc-panel p-6 space-y-4">
              <div className="flex items-center justify-between pb-3.5 border-b border-[#E2E8F0]">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                  <h2 className="text-[15px] font-semibold text-[#111827]">
                    Technical Skills
                  </h2>
                </div>
                <span className="px-2 py-0.5 rounded-[6px] text-[11px] font-semibold bg-[#F1F5F9] text-[#111827] border border-[#E2E8F0] tabular-nums">
                  {skillsList.length}
                </span>
              </div>

              <p className="text-[12px] text-[#64748B]">
                Canonical skills mapped from your resume for automated job matching.
              </p>

              {skillsList.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-[#64748B] bg-[#F8FAFC] rounded-[10px] border border-dashed border-[#E2E8F0] p-4">
                  Upload your resume to extract skills like Python, DSA, Machine Learning, Docker, SQL, etc.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-72 overflow-y-auto rc-scroll pr-1">
                  {skillsList.map((skill, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-[12px] font-medium bg-[#F8FAFC] text-[#111827] border border-[#E2E8F0]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between text-[11px] text-[#64748B]">
                <span>Matching Engine</span>
                <span className="text-[#059669] font-medium">Ontology Normalizer Active</span>
              </div>
            </section>

            {/* Quick Career Navigation */}
            <section className="rc-panel p-6 space-y-4">
              <h2 className="text-[15px] font-semibold text-[#111827]">
                Application Pipeline
              </h2>
              <p className="text-[12px] text-[#64748B] leading-relaxed">
                Explore active requisitions matched to your parsed profile or review AI interview preparation notes for submitted roles.
              </p>
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('browse_jobs')}
                  className="rc-btn-primary w-full justify-between px-3.5"
                >
                  <span>Browse Open Roles ({jobs.length})</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('applied_jobs')}
                  className="rc-btn-secondary w-full justify-between px-3.5"
                >
                  <span>View Submitted Applications ({applications.length})</span>
                  <ArrowRight className="w-4 h-4 text-[#64748B]" />
                </button>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: BROWSE JOBS (JOBS POSTED)                                         */}
      {/* ========================================================================= */}
      {activeTab === 'browse_jobs' && (
        <div className="space-y-5">
          {/* Search & Department Filters */}
          <div className="rc-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search requisitions by role title, skill, or keyword..."
                value={jobSearch}
                onChange={(e) => setJobSearch(e.target.value)}
                className="rc-input pl-9"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {departments.map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setSelectedDept(dept)}
                  className={`px-3 py-1.5 rounded-[8px] text-[12px] font-medium whitespace-nowrap transition-colors ${
                    selectedDept === dept
                      ? 'bg-[#111827] text-white'
                      : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#111827] hover:bg-[#E2E8F0]/60'
                  }`}
                >
                  {dept}
                </button>
              ))}
            </div>
          </div>

          {/* Job Requisitions List */}
          {loadingJobs ? (
            <div className="rc-panel py-14 text-center text-[#64748B]">
              <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-[13px] font-medium">Loading available job opportunities...</p>
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="rc-panel p-12 text-center space-y-2">
              <Briefcase className="w-8 h-8 text-[#94A3B8] mx-auto mb-1" strokeWidth={1.5} />
              <h3 className="font-semibold text-[#111827] text-[15px]">No Matching Jobs Found</h3>
              <p className="text-[13px] text-[#64748B] max-w-md mx-auto">
                No active requisitions match your filter. Check back soon or try clearing your search query.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredJobs.map((job) => {
                const reqSkills = (job.required_skills || '')
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                const isApplying = applyingJobId === job.job_id;

                return (
                  <div
                    key={job.job_id}
                    className="rc-panel p-5 hover:border-[#CBD5E1] transition-colors flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                            {job.company && (
                              <span className="text-[11px] font-medium text-[#111827] bg-[#F1F5F9] px-2 py-0.5 rounded-[6px] border border-[#E2E8F0]">
                                {job.company}
                              </span>
                            )}
                            <span className="text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] px-2 py-0.5 rounded-[6px] border border-blue-200">
                              {job.department || 'Engineering'}
                            </span>
                          </div>
                          <h3 className="text-[16px] font-semibold text-[#111827] leading-snug">
                            {job.job_title}
                          </h3>
                        </div>

                        {job.match_score !== null && (
                          <div className="flex-shrink-0 text-right min-w-[96px]">
                            <span className="text-[11px] text-[#64748B] block mb-1">Match Fit</span>
                            <ScoreBar value={job.match_score} />
                          </div>
                        )}
                      </div>

                      <ExpandableJobDetails
                        description={
                          job.job_description || 'High-impact role contributing to key initiatives.'
                        }
                        skills={reqSkills}
                        experience={job.experience_required || 'Not specified'}
                        showExperienceIcon={true}
                      />
                    </div>

                    <div className="pt-3.5 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
                      <span className="text-[12px] text-[#64748B]">
                        Posted{' '}
                        {job.created_at
                          ? new Date(job.created_at).toLocaleDateString()
                          : 'Recently'}
                      </span>

                      {job.has_applied ? (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-emerald-50 text-[#059669] border border-emerald-200 text-[12px] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Applied ({job.application_status || 'Screened'})</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApply(job.job_id, job.job_title)}
                          disabled={isApplying}
                          className="rc-btn-primary"
                        >
                          {isApplying ? (
                            <>
                              <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                              <span>Submitting...</span>
                            </>
                          ) : (
                            <>
                              <span>Apply Now</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </>
                          )}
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
      {/* TAB 3: JOBS APPLIED (MY APPLICATIONS)                                     */}
      {/* ========================================================================= */}
      {activeTab === 'applied_jobs' && (
        <div className="space-y-5">
          {loadingApplications ? (
            <div className="rc-panel py-14 text-center text-[#64748B]">
              <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-[13px] font-medium">Loading your active applications...</p>
            </div>
          ) : applications.length === 0 ? (
            <div className="rc-panel p-12 text-center space-y-3">
              <Send className="w-8 h-8 text-[#94A3B8] mx-auto" strokeWidth={1.5} />
              <h3 className="font-semibold text-[#111827] text-[15px]">
                No Applications Submitted Yet
              </h3>
              <p className="text-[13px] text-[#64748B] max-w-md mx-auto">
                You haven&apos;t applied to any job requisitions yet. Browse active openings to apply with your parsed profile.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('browse_jobs')}
                className="rc-btn-primary mt-1"
              >
                <Briefcase className="w-4 h-4" />
                <span>Explore Opportunities</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {applications.map((app) => (
                <article
                  key={app.match_id}
                  className="rc-panel overflow-hidden"
                >
                  {/* Header Strip */}
                  <div className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E2E8F0] bg-[#F8FAFC]">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {app.company && (
                          <span className="text-[11px] font-medium text-[#111827] bg-white border border-[#E2E8F0] px-2 py-0.5 rounded-[6px]">
                            {app.company}
                          </span>
                        )}
                        <span className="text-[11px] font-medium text-[#64748B] bg-white border border-[#E2E8F0] px-2 py-0.5 rounded-[6px]">
                          {app.department || 'Engineering'}
                        </span>
                        <span className="text-[12px] text-[#64748B]">
                          Applied on{' '}
                          {app.applied_at
                            ? new Date(app.applied_at).toLocaleDateString()
                            : 'Recently'}
                        </span>
                      </div>
                      <h3 className="text-[17px] font-semibold text-[#111827] leading-snug">
                        {app.job_title}
                      </h3>
                    </div>

                    {/* Status and Score Summary */}
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="bg-white px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] min-w-[120px]">
                        <span className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B] block mb-0.5">
                          Match Fit
                        </span>
                        <ScoreBar value={app.match_score} />
                      </div>

                      <div className="bg-white px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] text-center">
                        <span className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B] block">
                          Hiring Score
                        </span>
                        <div className="text-[14px] font-semibold text-[#111827] tabular-nums">
                          {app.hiring_score}/100
                        </div>
                      </div>

                      <StatusBadge status={app.status} className="px-2.5 py-1 text-[12px]" />
                    </div>
                  </div>

                  {/* Application Content Body */}
                  <div className="p-6 space-y-5">
                    {/* Skill Match Breakdown */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 bg-emerald-50/50 rounded-[10px] border border-emerald-200/80">
                        <span className="text-[12px] font-semibold text-[#059669] flex items-center gap-1.5 mb-2.5">
                          <Check className="w-3.5 h-3.5" />
                          Matched Profile Skills ({app.matched_skills.length})
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {app.matched_skills.length === 0 ? (
                            <span className="text-[12px] text-[#64748B]">
                              No direct skill overlaps detected.
                            </span>
                          ) : (
                            app.matched_skills.map((s, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-[6px] bg-white text-[#059669] border border-emerald-200 text-[12px] font-medium"
                              >
                                {s}
                              </span>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="p-4 bg-amber-50/50 rounded-[10px] border border-amber-200/80">
                        <span className="text-[12px] font-semibold text-[#D97706] flex items-center gap-1.5 mb-2.5">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Skill Gap to Bridge ({app.missing_skills.length})
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {app.missing_skills.length === 0 ? (
                            <span className="text-[12px] text-[#059669] font-medium">
                              Zero skill gaps detected.
                            </span>
                          ) : (
                            app.missing_skills.map((s, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-[6px] bg-white text-[#D97706] border border-amber-200 text-[12px] font-medium"
                              >
                                {s}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Learning Recommendation */}
                    {app.recommendation_notes && (
                      <div className="p-4 bg-[#F8FAFC] rounded-[10px] border border-[#E2E8F0] space-y-3">
                        <div className="text-[13px] text-[#111827] leading-relaxed">
                          <span className="font-semibold block text-[12px] uppercase tracking-wider text-[#64748B] mb-1">
                            AI Learning Path Guidance
                          </span>
                          <p className="text-[#111827]">{app.recommendation_notes}</p>
                        </div>

                        {app.learning_recommendations?.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                            {app.learning_recommendations.map((lr, lIdx) => (
                              <div
                                key={lIdx}
                                className="p-3 rounded-[8px] bg-white border border-[#E2E8F0] text-[12px] space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-[#1D4ED8]">{lr.skill}</span>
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
                        )}
                      </div>
                    )}

                    {/* AI Interview Questions & Launch Simulator */}
                    {app.questions && app.questions.length > 0 && (
                      <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-[13px] font-semibold text-[#111827] flex items-center gap-2">
                            <BookOpen className="w-4 h-4 text-[#2563EB]" strokeWidth={1.75} />
                            <span>
                              AI Mock Interview Preparation ({app.questions.length})
                            </span>
                          </h4>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSimulatorJobId(app.job_id);
                                setActiveTab('voice_screening');
                              }}
                              className="rc-btn-secondary h-7 px-3 text-[11px]"
                            >
                              <Volume2 className="w-3 h-3 text-[#7C3AED]" />
                              <span>Start Voice Screen</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSimulatorJobId(app.job_id);
                                setActiveTab('interview_simulator');
                              }}
                              className="rc-btn-primary h-7 px-3 text-[11px]"
                            >
                              <Play className="w-3 h-3" />
                              <span>Start AI Interview Simulation</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {app.questions.map((q, qIdx) => (
                            <div
                              key={qIdx}
                              className="p-3.5 bg-[#F8FAFC] rounded-[10px] border border-[#E2E8F0] space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium text-[#1D4ED8]">
                                  {q.category} • {q.difficulty_level}
                                </span>
                                <span className="text-[#64748B] inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {q.response_time}
                                </span>
                              </div>
                              <p className="text-[13px] font-medium text-[#111827] leading-snug">
                                {q.question_text}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: OFFICIAL MIXED-FORMAT JOB ASSESSMENTS                              */}
      {/* ========================================================================= */}
      {activeTab === 'official_assessments' && (
        <OfficialAssessmentRunner
          preselectedJobId={simulatorJobId}
          onSubmitted={loadAllData}
        />
      )}

      {/* ========================================================================= */}
      {/* TAB 5: PRIVATE MOCK INTERVIEW PRACTICE (CANDIDATE ONLY)                   */}
      {/* ========================================================================= */}
      {activeTab === 'interview_simulator' && (
        <div className="space-y-6">
          <InterviewSimulatorPanel
            jobs={jobs}
            applications={applications}
            preselectedJobId={simulatorJobId}
            onInterviewCompleted={loadAllData}
          />
          <FeedbackWidget category="interview" />
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: AI VOICE SCREENING STUDIO                                          */}
      {/* ========================================================================= */}
      {activeTab === 'voice_screening' && (
        <div className="space-y-6">
          <VoiceScreeningPanel
            jobs={jobs}
            applications={applications}
            preselectedJobId={simulatorJobId}
            onScreeningCompleted={loadAllData}
          />
          <FeedbackWidget category="voice_screening" />
        </div>
      )}
    </DashboardShell>
  );
}
