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
  updateCandidateSkillsApi,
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
  Pencil,
  Plus,
  Save,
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

  // Manual Skill Editing State
  const [editingSkills, setEditingSkills] = useState(false);
  const [draftSkills, setDraftSkills] = useState([]);
  const [newSkillInput, setNewSkillInput] = useState('');
  const [editingSkillIdx, setEditingSkillIdx] = useState(null);
  const [editingSkillText, setEditingSkillText] = useState('');
  const [savingSkills, setSavingSkills] = useState(false);
  const [skillFeedback, setSkillFeedback] = useState(null);

  useEffect(() => {
    loadAllData();
    const handleProfileUpdated = () => {
      loadProfile();
    };
    window.addEventListener('rc:profile-updated', handleProfileUpdated);
    return () => window.removeEventListener('rc:profile-updated', handleProfileUpdated);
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

  function startEditingSkills() {
    setDraftSkills([...skillsList]);
    setNewSkillInput('');
    setEditingSkillIdx(null);
    setEditingSkillText('');
    setSkillFeedback(null);
    setEditingSkills(true);
  }

  function cancelEditingSkills() {
    setEditingSkills(false);
    setDraftSkills([]);
    setNewSkillInput('');
    setEditingSkillIdx(null);
    setEditingSkillText('');
  }

  function handleAddDraftSkill() {
    const rawParts = newSkillInput
      .split(',')
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (rawParts.length === 0) return;

    const existingLower = new Set(draftSkills.map((s) => s.toLowerCase()));
    const added = [];
    const duplicates = [];

    for (const part of rawParts) {
      if (existingLower.has(part.toLowerCase())) {
        duplicates.push(part);
      } else {
        existingLower.add(part.toLowerCase());
        added.push(part.slice(0, 80));
      }
    }

    if (added.length > 0) {
      setDraftSkills((prev) => [...prev, ...added]);
      setSkillFeedback(
        duplicates.length > 0
          ? { type: 'error', message: `Skipped duplicate skill(s): ${duplicates.join(', ')}` }
          : null
      );
    } else if (duplicates.length > 0) {
      setSkillFeedback({ type: 'error', message: `'${duplicates[0]}' is already in your skill list.` });
    }
    setNewSkillInput('');
  }

  function handleRemoveDraftSkill(idx) {
    setDraftSkills((prev) => prev.filter((_, i) => i !== idx));
    if (editingSkillIdx === idx) {
      setEditingSkillIdx(null);
      setEditingSkillText('');
    }
  }

  function startInlineSkillRename(idx) {
    setEditingSkillIdx(idx);
    setEditingSkillText(draftSkills[idx] || '');
    setSkillFeedback(null);
  }

  function commitInlineSkillRename() {
    if (editingSkillIdx === null) return;
    const cleaned = editingSkillText.replace(/\s+/g, ' ').replace(/,/g, '').trim().slice(0, 80);
    if (!cleaned) {
      setEditingSkillIdx(null);
      setEditingSkillText('');
      return;
    }
    const isDup = draftSkills.some(
      (s, i) => i !== editingSkillIdx && s.toLowerCase() === cleaned.toLowerCase()
    );
    if (isDup) {
      setSkillFeedback({ type: 'error', message: `'${cleaned}' already exists.` });
      return;
    }
    setDraftSkills((prev) => prev.map((s, i) => (i === editingSkillIdx ? cleaned : s)));
    setEditingSkillIdx(null);
    setEditingSkillText('');
    setSkillFeedback(null);
  }

  async function handleSaveSkills() {
    // Also commit any un-submitted text typed in the Add box
    let pendingList = [...draftSkills];
    const extraRaw = newSkillInput.trim();
    if (extraRaw) {
      const lower = new Set(pendingList.map((s) => s.toLowerCase()));
      extraRaw
        .split(',')
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .forEach((p) => {
          if (!lower.has(p.toLowerCase())) {
            lower.add(p.toLowerCase());
            pendingList.push(p.slice(0, 80));
          }
        });
    }

    setSavingSkills(true);
    setSkillFeedback(null);
    try {
      const updated = await updateCandidateSkillsApi(pendingList);
      setProfile(updated);
      setEditingSkills(false);
      setNewSkillInput('');
      setEditingSkillIdx(null);
      setEditingSkillText('');
      setSkillFeedback({
        type: 'success',
        message: 'Skills updated and re-indexed for job matching.',
      });
      await Promise.all([loadJobs(), loadApplications()]);
    } catch (err) {
      setSkillFeedback({
        type: 'error',
        message: err.message || 'Could not save skills.',
      });
    } finally {
      setSavingSkills(false);
    }
  }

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
      pageTitle={candidateDisplayName}
      pageSubtitle={`${candidateEducation} · Resume profile, matched roles & interview prep`}
      headerActions={
        <div className="flex items-center">
          <div className="flex items-center divide-x divide-[#DCE5E9] bg-white border border-[#DCE5E9] rounded-[10px]">
            <div className="px-3.5 py-1.5 text-center">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#657780]">Open</div>
              <div className="text-[15px] font-semibold text-[#20313B] tabular-nums leading-tight">
                {jobs.length}
              </div>
            </div>
            <div className="px-3.5 py-1.5 text-center">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#657780]">Applied</div>
              <div className="text-[15px] font-semibold text-[#176B87] tabular-nums leading-tight">
                {applications.length}
              </div>
            </div>
            <div className="px-3.5 py-1.5 text-center">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#657780]">Skills</div>
              <div className="text-[15px] font-semibold text-[#25836D] tabular-nums leading-tight">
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
              ? 'bg-[#E8F4F0] border-[#CBE4DC] text-[#25836D]'
              : 'bg-[#F9EBEB] border-[#E7CACA] text-[#C45D5D]'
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
            <section className="rc-panel p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#DCE5E9]">
                <div className="flex items-center gap-2.5">
                  <UploadCloud className="w-4 h-4 text-[#176B87] flex-shrink-0" strokeWidth={1.75} />
                  <div>
                    <h2 className="text-[14px] font-semibold text-[#20313B]">
                      Resume Document
                    </h2>
                    <p className="text-[12px] text-[#657780]">
                      Upload your PDF or DOCX resume to extract skills, education, projects, and certifications.
                    </p>
                  </div>
                </div>

                {profile?.resume_path && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#E8F4F0] text-[#25836D] border border-[#CBE4DC] self-start sm:self-auto flex-shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#25836D]" />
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
                className={`border border-dashed rounded-[10px] px-5 py-5 text-center cursor-pointer transition-colors ${
                  isDragOver
                    ? 'border-[#176B87] bg-[#EAF1F4]/70'
                    : 'border-[#C4D2D8] bg-[#F7F9FA] hover:border-[#176B87] hover:bg-[#EAF1F4]/40'
                }`}
              >
                <FileText className="w-5 h-5 text-[#657780] mx-auto mb-1.5" strokeWidth={1.75} />
                <p className="text-[13px] font-medium text-[#20313B]">
                  {uploading
                    ? 'Parsing and indexing resume...'
                    : 'Drag and drop your resume here, or click to browse'}
                </p>
                <p className="text-[11px] text-[#657780] mt-0.5">
                  Supported formats: PDF, DOCX, DOC, TXT
                </p>
              </div>

              {uploadError && (
                <div className="p-3 bg-[#F9EBEB] border border-[#E7CACA] rounded-[8px] text-[12px] text-[#C45D5D] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{uploadError}</span>
                </div>
              )}

              {uploadSuccess && (
                <div className="p-3 bg-[#E8F4F0] border border-[#CBE4DC] rounded-[8px] text-[12px] text-[#25836D] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{uploadSuccess.message}</div>
                    <div className="mt-0.5 opacity-90">
                      Extraction confidence: {uploadSuccess.extraction_accuracy}% ·{' '}
                      {uploadSuccess.skills?.length || 0} skills indexed
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-[#DCE5E9] text-[12px]">
                <span className="text-[#657780]">Active File</span>
                <span className="font-medium text-[#20313B] truncate max-w-[280px]">
                  {profile?.resume_path || 'No file uploaded yet'}
                </span>
              </div>
            </section>

            {/* 2. Candidate Profile (Two-Column Structured Layout) */}
            <section className="rc-panel p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#DCE5E9]">
                <div>
                  <h2 className="text-[14px] font-semibold text-[#20313B]">
                    Candidate Profile
                  </h2>
                  <p className="text-[12px] text-[#657780]">
                    Structured details extracted from your resume and account
                  </p>
                </div>
                <span className="rc-tag tabular-nums">
                  ID #{profile?.candidate_id || user?.id}
                </span>
              </div>

              {loadingProfile ? (
                <div className="py-4 text-[12px] text-[#657780]">Loading profile details...</div>
              ) : (
                <dl className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 gap-x-6 text-[13px]">
                  <div className="py-2.5 sm:border-b sm:border-[#DCE5E9]">
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#657780]">Full Name</dt>
                    <dd className="text-[#20313B] font-medium mt-0.5">
                      {profile?.name || user?.full_name}
                    </dd>
                  </div>
                  <div className="py-2.5 sm:border-b sm:border-[#DCE5E9]">
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#657780]">Email</dt>
                    <dd className="text-[#20313B] mt-0.5 break-all">
                      {profile?.email || user?.email}
                    </dd>
                  </div>
                  <div className="py-2.5 sm:border-b sm:border-[#DCE5E9]">
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#657780]">Phone</dt>
                    <dd className="text-[#20313B] mt-0.5">
                      {profile?.phone || <span className="text-[#91A0A8]">Not specified</span>}
                    </dd>
                  </div>
                  <div className="py-2.5 sm:border-b sm:border-[#DCE5E9]">
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#657780]">Experience</dt>
                    <dd className="text-[#20313B] mt-0.5">
                      {profile?.experience || 'Fresh Graduate / Student'}
                    </dd>
                  </div>
                  <div className="py-2.5 sm:col-span-2">
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#657780]">Education</dt>
                    <dd className="text-[#20313B] mt-0.5">
                      {profile?.education || (
                        <span className="text-[#91A0A8]">Degree not parsed yet</span>
                      )}
                    </dd>
                  </div>
                </dl>
              )}
            </section>

            {/* 3. Extracted Projects */}
            <section className="rc-panel p-5 space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-[#DCE5E9]">
                <div className="flex items-center gap-2">
                  <FolderGit2 className="w-4 h-4 text-[#176B87]" strokeWidth={1.75} />
                  <h2 className="text-[14px] font-semibold text-[#20313B]">
                    Projects
                  </h2>
                </div>
                <span className="text-[12px] font-medium text-[#657780] tabular-nums">
                  {projectsList.length} indexed
                </span>
              </div>

              {projectsList.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-[#657780]">
                  Upload your resume to automatically detect and index technical projects.
                </div>
              ) : (
                <div className="divide-y divide-[#DCE5E9]">
                  {projectsList.map((proj, idx) => {
                    const isObj = typeof proj === 'object' && proj !== null;
                    const title = isObj ? proj.title : proj;
                    const link = isObj ? proj.link : null;
                    const highlights = isObj
                      ? proj.highlights || (proj.description ? [proj.description] : [])
                      : [];
                    const description = isObj ? proj.description : '';

                    return (
                      <div key={idx} className="py-3.5 first:pt-1 last:pb-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[11px] font-semibold text-[#657780] tabular-nums w-4">
                              {idx + 1}.
                            </span>
                            <h3 className="text-[13.5px] font-semibold text-[#20313B] leading-snug">
                              {title}
                            </h3>
                          </div>
                          {link && (
                            <a
                              href={link.startsWith('http') ? link : `https://${link}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[#176B87] hover:text-[#10566F] font-medium flex-shrink-0"
                            >
                              <Github className="w-3.5 h-3.5" />
                              <span>Code / Demo</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>

                        {highlights.length > 0 ? (
                          <ul className="pl-6 space-y-0.5 text-[12.5px] text-[#657780] list-disc marker:text-[#91A0A8]">
                            {highlights.map((h, hIdx) => (
                              <li key={hIdx} className="leading-relaxed">
                                {h}
                              </li>
                            ))}
                          </ul>
                        ) : description ? (
                          <p className="pl-6 text-[12.5px] text-[#657780] leading-relaxed">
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
            <section className="rc-panel p-5 space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-[#DCE5E9]">
                <div className="flex items-center gap-2">
                  <BookmarkCheck className="w-4 h-4 text-[#176B87]" strokeWidth={1.75} />
                  <h2 className="text-[14px] font-semibold text-[#20313B]">
                    Certifications &amp; Licenses
                  </h2>
                </div>
                <span className="text-[12px] font-medium text-[#657780] tabular-nums">
                  {certificationsList.length} verified
                </span>
              </div>

              {certificationsList.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-[#657780]">
                  Upload your resume to automatically extract certifications (NPTEL, Oracle, Cisco, AWS, etc.).
                </div>
              ) : (
                <ul className="divide-y divide-[#DCE5E9]">
                  {certificationsList.map((cert, idx) => (
                    <li
                      key={idx}
                      className="py-2.5 first:pt-1 last:pb-1 flex items-center gap-2.5 text-[13px] text-[#20313B]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#25836D] flex-shrink-0" strokeWidth={1.75} />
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
            <section className="rc-panel p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#DCE5E9]">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#176B87]" strokeWidth={1.75} />
                  <h2 className="text-[14px] font-semibold text-[#20313B]">
                    Technical Skills
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rc-tag tabular-nums">
                    {editingSkills ? draftSkills.length : skillsList.length}
                  </span>
                  {!editingSkills ? (
                    <button
                      type="button"
                      onClick={startEditingSkills}
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-[6px] text-[11px] font-medium text-[#176B87] hover:bg-[#EAF1F4] border border-[#DCE5E9] transition-colors"
                      title="Add, edit, or remove skills"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={cancelEditingSkills}
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-[6px] text-[11px] font-medium text-[#657780] hover:text-[#20313B] hover:bg-[#F7F9FA] border border-[#DCE5E9] transition-colors"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[12px] text-[#657780]">
                {editingSkills
                  ? 'Add missing skills, click a skill to rename it, or remove inaccurate ones.'
                  : 'Canonical skills mapped from your resume for job matching.'}
              </p>

              {skillFeedback && (
                <div
                  className={`px-3 py-2 rounded-[8px] border text-[11.5px] flex items-center gap-2 ${
                    skillFeedback.type === 'success'
                      ? 'bg-[#E8F4F0] border-[#CBE4DC] text-[#25836D]'
                      : 'bg-[#F9EBEB] border-[#E7CACA] text-[#C45D5D]'
                  }`}
                >
                  {skillFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  )}
                  <span className="flex-1">{skillFeedback.message}</span>
                  <button
                    type="button"
                    onClick={() => setSkillFeedback(null)}
                    className="p-0.5 hover:opacity-75"
                    aria-label="Dismiss skill notice"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              {editingSkills ? (
                <div className="space-y-3">
                  {/* Add Skill Input */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newSkillInput}
                      onChange={(e) => setNewSkillInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddDraftSkill();
                        }
                      }}
                      placeholder="Add skill (e.g., Kubernetes)..."
                      className="rc-input h-8 text-[12px]"
                    />
                    <button
                      type="button"
                      onClick={handleAddDraftSkill}
                      disabled={!newSkillInput.trim()}
                      className="rc-btn-secondary h-8 px-2.5 text-[12px] flex-shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#176B87]" />
                      <span>Add</span>
                    </button>
                  </div>

                  {/* Editable Chips */}
                  {draftSkills.length === 0 ? (
                    <div className="py-5 text-center text-[12px] text-[#657780] bg-[#F7F9FA] rounded-[8px] border border-dashed border-[#DCE5E9] p-3">
                      No skills added yet. Type a skill above and press Enter.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 max-h-72 overflow-y-auto rc-scroll pr-1">
                      {draftSkills.map((skill, idx) =>
                        editingSkillIdx === idx ? (
                          <div
                            key={idx}
                            className="inline-flex items-center gap-1 bg-white border border-[#176B87] rounded-[6px] pl-2 pr-1 py-0.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={editingSkillText}
                              onChange={(e) => setEditingSkillText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitInlineSkillRename();
                                } else if (e.key === 'Escape') {
                                  setEditingSkillIdx(null);
                                  setEditingSkillText('');
                                }
                              }}
                              className="w-28 text-[12px] text-[#20313B] focus:outline-none bg-transparent"
                            />
                            <button
                              type="button"
                              onClick={commitInlineSkillRename}
                              className="p-0.5 rounded text-[#25836D] hover:bg-[#E8F4F0]"
                              title="Apply rename"
                              aria-label="Apply skill rename"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSkillIdx(null);
                                setEditingSkillText('');
                              }}
                              className="p-0.5 rounded text-[#657780] hover:bg-[#F7F9FA]"
                              title="Cancel rename"
                              aria-label="Cancel skill rename"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[12px] bg-[#F7F9FA] text-[#20313B] border border-[#DCE5E9] hover:border-[#176B87]/50 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => startInlineSkillRename(idx)}
                              className="hover:text-[#176B87] text-left leading-none"
                              title="Click to edit skill"
                            >
                              {skill}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveDraftSkill(idx)}
                              className="text-[#91A0A8] hover:text-[#C45D5D] p-0.5 -mr-1 rounded transition-colors"
                              title={`Remove ${skill}`}
                              aria-label={`Remove ${skill}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        )
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#DCE5E9]">
                    <span className="text-[11px] text-[#657780]">
                      Updates job match scores automatically
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveSkills}
                      disabled={savingSkills}
                      className="rc-btn-primary h-8 px-3 text-[12px] flex-shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingSkills ? 'Saving...' : 'Save Skills'}</span>
                    </button>
                  </div>
                </div>
              ) : skillsList.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-[#657780] bg-[#F7F9FA] rounded-[8px] border border-dashed border-[#DCE5E9] p-4 space-y-2.5">
                  <p>Upload your resume to extract skills like Python, DSA, Machine Learning, Docker, SQL, etc.</p>
                  <button
                    type="button"
                    onClick={startEditingSkills}
                    className="rc-btn-secondary h-8 px-3 text-[12px] mx-auto"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#176B87]" />
                    <span>Add Skills Manually</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-72 overflow-y-auto rc-scroll pr-1">
                  {skillsList.map((skill, idx) => (
                    <span
                      key={idx}
                      className="rc-tag py-1"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              <div className="pt-3 border-t border-[#DCE5E9] flex items-center justify-between text-[11px] text-[#657780]">
                <span>Matching Engine</span>
                <span className="text-[#25836D] font-medium inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#25836D]" />
                  Active
                </span>
              </div>
            </section>

            {/* Quick Career Navigation */}
            <section className="rc-panel p-5 space-y-3.5">
              <h2 className="text-[14px] font-semibold text-[#20313B]">
                Application Pipeline
              </h2>
              <p className="text-[12px] text-[#657780] leading-relaxed">
                Explore active requisitions matched to your parsed profile or review interview prep notes for submitted roles.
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
                  <ArrowRight className="w-4 h-4 text-[#657780]" />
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
          <div className="rc-panel px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#91A0A8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search requisitions by role title, skill, or keyword..."
                value={jobSearch}
                onChange={(e) => setJobSearch(e.target.value)}
                className="rc-input pl-9"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
              {departments.map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setSelectedDept(dept)}
                  className={`px-3 h-8 rounded-[8px] text-[12px] font-medium whitespace-nowrap transition-colors ${
                    selectedDept === dept
                      ? 'bg-[#EAF1F4] text-[#176B87] font-semibold'
                      : 'text-[#657780] hover:text-[#20313B] hover:bg-[#F7F9FA]'
                  }`}
                >
                  {dept}
                </button>
              ))}
            </div>
          </div>

          {/* Job Requisitions Compact 2-Column Grid */}
          {loadingJobs ? (
            <div className="rc-panel py-14 text-center text-[#657780]">
              <div className="w-6 h-6 border-2 border-[#176B87] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-[13px] font-medium">Loading available job opportunities...</p>
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="rc-panel p-12 text-center space-y-2">
              <Briefcase className="w-8 h-8 text-[#91A0A8] mx-auto mb-1" strokeWidth={1.5} />
              <h3 className="font-semibold text-[#20313B] text-[15px]">No Matching Jobs Found</h3>
              <p className="text-[13px] text-[#657780] max-w-md mx-auto">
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
                const matchToneClass =
                  job.match_score >= 70
                    ? 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]'
                    : job.match_score >= 45
                    ? 'bg-[#EAF1F4] text-[#176B87] border-[#DCE5E9]'
                    : 'bg-[#F7F9FA] text-[#657780] border-[#DCE5E9]';

                return (
                  <div
                    key={job.job_id}
                    className="rc-panel p-4 hover:border-[#C4D2D8] transition-colors flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-1">
                            {job.company && (
                              <span className="rc-tag text-[10px]">
                                {job.company}
                              </span>
                            )}
                            <span className="text-[10px] font-medium text-[#176B87] bg-[#EAF1F4] px-2 py-0.5 rounded-[5px] border border-[#DCE5E9]">
                              {job.department || 'Engineering'}
                            </span>
                          </div>
                          <h3 className="text-[15px] font-semibold text-[#20313B] leading-snug">
                            {job.job_title}
                          </h3>
                        </div>

                        {job.match_score !== null && (
                          <span className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-semibold tabular-nums flex-shrink-0 ${matchToneClass}`}>
                            {Math.round(job.match_score)}% match
                          </span>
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

                    <div className="pt-3 border-t border-[#DCE5E9] flex items-center justify-between gap-3">
                      <span className="text-[11px] text-[#657780]">
                        Posted{' '}
                        {job.created_at
                          ? new Date(job.created_at).toLocaleDateString()
                          : 'Recently'}
                      </span>

                      {job.has_applied ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[#E8F4F0] text-[#25836D] border border-[#CBE4DC] text-[12px] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Applied ({job.application_status || 'Screened'})</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApply(job.job_id, job.job_title)}
                          disabled={isApplying}
                          className="rc-btn-primary h-8 px-3 text-[12px]"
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
            <div className="rc-panel py-14 text-center text-[#657780]">
              <div className="w-6 h-6 border-2 border-[#176B87] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-[13px] font-medium">Loading your active applications...</p>
            </div>
          ) : applications.length === 0 ? (
            <div className="rc-panel p-12 text-center space-y-3">
              <Send className="w-8 h-8 text-[#91A0A8] mx-auto" strokeWidth={1.5} />
              <h3 className="font-semibold text-[#20313B] text-[15px]">
                No Applications Submitted Yet
              </h3>
              <p className="text-[13px] text-[#657780] max-w-md mx-auto">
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
                  <div className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#DCE5E9] bg-[#F7F9FA]/60">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {app.company && (
                          <span className="rc-tag bg-white text-[10px]">
                            {app.company}
                          </span>
                        )}
                        <span className="text-[10px] font-medium text-[#176B87] bg-[#EAF1F4] border border-[#DCE5E9] px-2 py-0.5 rounded-[5px]">
                          {app.department || 'Engineering'}
                        </span>
                        <span className="text-[11px] text-[#657780]">
                          Applied{' '}
                          {app.applied_at
                            ? new Date(app.applied_at).toLocaleDateString()
                            : 'Recently'}
                        </span>
                      </div>
                      <h3 className="text-[16px] font-semibold text-[#20313B] leading-snug">
                        {app.job_title}
                      </h3>
                    </div>

                    {/* Grouped Inline Score & Status Summary */}
                    <div className="inline-flex flex-wrap items-center divide-x divide-[#DCE5E9] bg-white rounded-[8px] border border-[#DCE5E9]">
                      <div className="px-3 py-1.5 min-w-[115px]">
                        <span className="text-[10px] uppercase tracking-wider font-medium text-[#657780] block mb-0.5">
                          Match Fit
                        </span>
                        <ScoreBar value={app.match_score} />
                      </div>

                      <div className="px-3 py-1.5 text-center">
                        <span className="text-[10px] uppercase tracking-wider font-medium text-[#657780] block">
                          Hiring Score
                        </span>
                        <div className="text-[13px] font-semibold text-[#20313B] tabular-nums">
                          {app.hiring_score}/100
                        </div>
                      </div>

                      <div className="px-3 py-1.5 flex items-center">
                        <StatusBadge status={app.status} className="px-2 py-0.5 text-[11px]" />
                      </div>
                    </div>
                  </div>

                  {/* Application Content Body */}
                  <div className="divide-y divide-[#DCE5E9]">
                    {/* Skill Match Breakdown */}
                    <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#DCE5E9]">
                      <div className="px-5 py-4 bg-[#E8F4F0]/30">
                        <span className="text-[12px] font-semibold text-[#25836D] flex items-center gap-1.5 mb-2">
                          <Check className="w-3.5 h-3.5" />
                          Matched Profile Skills ({app.matched_skills.length})
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {app.matched_skills.length === 0 ? (
                            <span className="text-[12px] text-[#657780]">
                              No direct skill overlaps detected.
                            </span>
                          ) : (
                            app.matched_skills.map((s, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-[5px] bg-white text-[#25836D] border border-[#CBE4DC] text-[11px] font-medium"
                              >
                                {s}
                              </span>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="px-5 py-4 bg-[#FBF1E4]/35">
                        <span className="text-[12px] font-semibold text-[#B77932] flex items-center gap-1.5 mb-2">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Skill Gap to Bridge ({app.missing_skills.length})
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {app.missing_skills.length === 0 ? (
                            <span className="text-[12px] text-[#25836D] font-medium">
                              Zero skill gaps detected.
                            </span>
                          ) : (
                            app.missing_skills.map((s, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-[5px] bg-white text-[#B77932] border border-[#EDD8BC] text-[11px] font-medium"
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
                      <div className="px-5 py-4 border-l-[3px] border-l-[#176B87] space-y-3">
                        <div className="text-[13px] text-[#20313B] leading-relaxed">
                          <span className="font-semibold block text-[11px] uppercase tracking-wider text-[#657780] mb-1">
                            AI Learning Path Guidance
                          </span>
                          <p className="text-[#657780]">{app.recommendation_notes}</p>
                        </div>

                        {app.learning_recommendations?.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                            {app.learning_recommendations.map((lr, lIdx) => (
                              <div
                                key={lIdx}
                                className="p-3 rounded-[8px] bg-[#F7F9FA] border border-[#DCE5E9] text-[12px] space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-[#176B87]">{lr.skill}</span>
                                  <span
                                    className={
                                      lr.priority === 'High'
                                        ? 'rc-papaya-pill text-[10px]'
                                        : 'px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[#EAF1F4] text-[#657780] border border-[#DCE5E9]'
                                    }
                                  >
                                    {lr.priority}
                                  </span>
                                </div>
                                <div className="font-medium text-[#20313B] leading-snug">
                                  {lr.course_title}
                                </div>
                                <div className="text-[11px] text-[#657780]">
                                  {lr.provider || 'Curated Track'}
                                  {lr.estimated_duration ? ` · ${lr.estimated_duration}` : ''}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Mock Interview Questions & Launch Practice */}
                    {app.questions && app.questions.length > 0 && (
                      <div className="px-5 py-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-[13px] font-semibold text-[#20313B] flex items-center gap-2">
                            <BookOpen className="w-4 h-4 text-[#176B87]" strokeWidth={1.75} />
                            <span>
                              Interview Preparation ({app.questions.length})
                            </span>
                          </h4>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSimulatorJobId(app.job_id);
                                setActiveTab('voice_screening');
                              }}
                              className="rc-btn-secondary h-8 px-3 text-[11px]"
                            >
                              <Volume2 className="w-3.5 h-3.5 text-[#176B87]" />
                              <span>Start Voice Screen</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSimulatorJobId(app.job_id);
                                setActiveTab('interview_simulator');
                              }}
                              className="rc-btn-primary h-8 px-3 text-[11px]"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>Start AI Interview Simulation</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {app.questions.map((q, qIdx) => (
                            <div
                              key={qIdx}
                              className="p-3 bg-[#F7F9FA] rounded-[8px] border border-[#DCE5E9] space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium text-[#176B87]">
                                  {q.category} · {q.difficulty_level}
                                </span>
                                <span className="text-[#657780] inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {q.response_time}
                                </span>
                              </div>
                              <p className="text-[12.5px] font-medium text-[#20313B] leading-snug">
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
