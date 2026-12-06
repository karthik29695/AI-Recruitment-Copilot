import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import BrandMark from '../components/BrandMark';
import {
  ShieldCheck,
  Briefcase,
  UserCheck,
  Lock,
  Mail,
  User as UserIcon,
  Building,
  Phone,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  FileText,
  Cpu,
  GitCompare,
  ListChecks,
  Eye,
  EyeOff,
} from 'lucide-react';

const ROLES = [
  {
    id: 'admin',
    title: 'Admin',
    subtitle: 'Job posting, candidate ranking & approvals',
    contextText: 'Manage organizational requisitions, evaluate rankings, and issue hiring approvals.',
    icon: ShieldCheck,
    demoEmail: 'hr@infosys.com',
    demoName: 'Deepika Sharma',
  },
  {
    id: 'recruiter',
    title: 'Talent Recruiter',
    subtitle: 'Resume parsing, matching & ranking',
    contextText: 'Parse resumes, manage active requisitions, and review AI-scored candidate dossiers.',
    icon: Briefcase,
    demoEmail: 'recruiter@infosys.com',
    demoName: 'Arun Kumar',
  },
  {
    id: 'candidate',
    title: 'Job Candidate',
    subtitle: 'Application profiling & AI simulation',
    contextText: 'Upload your resume, verify extracted skills, and apply to open requisitions.',
    icon: UserCheck,
    demoEmail: 'candidate@gmail.com',
    demoName: 'Sarah Johnson',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Resume uploaded',
    detail: 'Structured PDF & DOCX ingestion',
    icon: FileText,
  },
  {
    step: '02',
    title: 'AI analysis',
    detail: 'Skill ontology normalization & profiling',
    icon: Cpu,
  },
  {
    step: '03',
    title: 'Candidate matching',
    detail: 'Semantic vector & competency scoring',
    icon: GitCompare,
  },
  {
    step: '04',
    title: 'Shortlisting',
    detail: 'Ranked dossiers & tailored interview prep',
    icon: ListChecks,
  },
];

export default function AuthPage() {
  const { login, register } = useAuth();

  const [selectedRole, setSelectedRole] = useState('recruiter');
  const [mode, setMode] = useState('login'); // 'login' or 'signup'

  // Form State - strictly empty by default
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [organization, setOrganization] = useState('');
  const [phone, setPhone] = useState('');
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const activeRoleConfig = ROLES.find((r) => r.id === selectedRole) || ROLES[1];

  const handleRoleSelect = (roleId) => {
    setSelectedRole(roleId);
    setEmail('');
    setPassword('');
    setPasswordFocused(false);
    setShowPassword(false);
    setError(null);
    setSuccessMsg(null);
  };

  const handleDemoFill = (roleObj) => {
    setSelectedRole(roleObj.id);
    setMode('login');
    setEmail(roleObj.demoEmail);
    setPassword('Password123!');
    setPasswordFocused(true);
    setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        await login({
          email,
          password,
          role: selectedRole,
        });
      } else {
        if (!fullName.trim()) {
          throw new Error('Please enter your full name');
        }
        if (selectedRole !== 'candidate' && !organization.trim()) {
          throw new Error('Please enter your company / organization name');
        }
        await register({
          email,
          password,
          full_name: fullName,
          role: selectedRole,
          company_or_institution: organization,
          phone,
        });
        setSuccessMsg('Account created successfully! Redirecting...');
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-white">
      {/* Left Brand & Workflow Panel (~42% width on desktop) */}
      <section className="lg:w-[42%] bg-[#111827] text-white px-6 py-8 sm:px-10 lg:px-12 lg:py-12 flex flex-col justify-between relative overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-800">
        {/* Subtle structural grid lines */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        <div className="relative z-10 space-y-10">
          {/* Logo & Product Name */}
          <BrandMark dark />

          {/* Headline & Supporting Text */}
          <div className="space-y-3 max-w-md">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-400">
              Enterprise Talent Intelligence
            </p>
            <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight leading-[1.2] text-white">
              Better hiring starts with better intelligence.
            </h1>
            <p className="text-[13px] sm:text-[14px] text-slate-400 leading-relaxed">
              Unify resume parsing, competency gap analysis, semantic candidate ranking, and hiring approvals in a single structured workspace.
            </p>
          </div>
        </div>

        {/* Minimal Recruitment Workflow Visualization */}
        <div className="relative z-10 mt-10 lg:mt-12">
          <div className="rounded-[12px] border border-slate-800 bg-slate-900/70 p-4 sm:p-5">
            <div className="flex items-center justify-between pb-3 mb-3.5 border-b border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Screening Pipeline
              </span>
              <span className="text-[11px] font-medium text-blue-400">
                End-to-end intelligence
              </span>
            </div>

            <div className="space-y-3">
              {WORKFLOW_STEPS.map((item, idx) => {
                const StepIcon = item.icon;
                const isLast = idx === WORKFLOW_STEPS.length - 1;
                return (
                  <div key={item.step} className="relative flex items-start gap-3">
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className="absolute left-[15px] top-8 bottom-[-12px] w-px bg-slate-800"
                      />
                    )}
                    <div className="w-8 h-8 rounded-[8px] bg-slate-800/90 border border-slate-700/80 flex items-center justify-center flex-shrink-0 text-blue-400">
                      <StepIcon className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-slate-500">
                          {item.step}
                        </span>
                        <span className="text-[13px] font-medium text-slate-100">
                          {item.title}
                        </span>
                      </div>
                      <p className="text-[12px] text-slate-400 mt-0.5">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Right Authentication Form Panel (~58% width on desktop) */}
      <section className="lg:w-[58%] bg-[#F8FAFC] flex items-center justify-center px-5 py-10 sm:px-10 lg:px-14">
        <div className="w-full max-w-[440px] space-y-6">
          {/* Welcome Header */}
          <div className="space-y-1.5">
            <h2 className="text-[24px] sm:text-[26px] font-semibold text-[#111827] tracking-tight">
              {mode === 'login' ? 'Sign in to your workspace' : 'Create your account'}
            </h2>
            <p className="text-[13px] text-[#64748B] leading-relaxed">
              {activeRoleConfig.contextText}
            </p>
          </div>

          {/* Segmented Role Selector */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Workspace Role
            </label>
            <div
              className="grid grid-cols-3 gap-1.5 p-1 bg-[#F1F5F9] border border-[#E2E8F0] rounded-[10px]"
              role="tablist"
              aria-label="Select Role"
            >
              {ROLES.map((role) => {
                const Icon = role.icon;
                const isSelected = selectedRole === role.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleRoleSelect(role.id)}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-[8px] text-[12px] font-medium transition-all ${
                      isSelected
                        ? 'bg-white text-[#111827] border border-[#E2E8F0] shadow-xs'
                        : 'text-[#64748B] hover:text-[#111827] border border-transparent'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 flex-shrink-0 ${
                        isSelected ? 'text-[#2563EB]' : 'text-[#94A3B8]'
                      }`}
                      strokeWidth={1.75}
                    />
                    <span className="truncate">{role.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Auth Form Surface */}
          <div className="bg-white border border-[#E2E8F0] rounded-[12px] p-6 space-y-5">
            {/* Sign In / Sign Up Mode Tabs */}
            <div className="flex items-center border-b border-[#E2E8F0] -mx-6 px-6 pb-3.5 justify-between">
              <div className="flex items-center gap-2">
                <activeRoleConfig.icon
                  className="w-4 h-4 text-[#2563EB]"
                  strokeWidth={1.75}
                />
                <span className="text-[13px] font-semibold text-[#111827]">
                  {activeRoleConfig.title}{' '}
                  {mode === 'login' ? 'Sign In' : 'Registration'}
                </span>
              </div>

              <div className="inline-flex items-center bg-[#F1F5F9] p-0.5 rounded-[8px] border border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setEmail('');
                    setPassword('');
                    setError(null);
                  }}
                  className={`px-2.5 py-1 text-[12px] font-medium rounded-[6px] transition-colors ${
                    mode === 'login'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#64748B] hover:text-[#111827]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setEmail('');
                    setPassword('');
                    setError(null);
                  }}
                  className={`px-2.5 py-1 text-[12px] font-medium rounded-[6px] transition-colors ${
                    mode === 'signup'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#64748B] hover:text-[#111827]'
                  }`}
                >
                  Sign Up
                </button>
              </div>
            </div>

            {/* Feedback Alerts */}
            {error && (
              <div className="p-3 rounded-[8px] bg-red-50 border border-red-200 text-[#DC2626] flex items-start gap-2 text-[12px]">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3 rounded-[8px] bg-emerald-50 border border-emerald-200 text-[#059669] flex items-start gap-2 text-[12px]">
                <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <form
              key={`${selectedRole}-${mode}`}
              onSubmit={handleSubmit}
              autoComplete="off"
              className="space-y-4"
            >
              {/* Offscreen dummy inputs to catch aggressive browser autofill */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: '-9999px',
                  left: '-9999px',
                  width: '1px',
                  height: '1px',
                  opacity: 0,
                  pointerEvents: 'none',
                }}
              >
                <input
                  type="text"
                  name="fake_username_remember"
                  tabIndex={-1}
                  autoComplete="off"
                />
                <input
                  type="password"
                  name="fake_password_remember"
                  tabIndex={-1}
                  autoComplete="off"
                />
              </div>

              {/* Full Name (Sign Up only) */}
              {mode === 'signup' && (
                <div>
                  <label className="rc-label">
                    Full Name <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#94A3B8]">
                      <UserIcon className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <input
                      type="text"
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={
                        selectedRole === 'candidate'
                          ? 'Sarah Johnson'
                          : 'Arun Kumar'
                      }
                      className="rc-input pl-9"
                    />
                  </div>
                </div>
              )}

              {/* Email Address */}
              <div>
                <label className="rc-label">
                  Email Address <span className="text-[#DC2626]">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#94A3B8]">
                    <Mail className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <input
                    type="email"
                    name={`auth_user_email_${selectedRole}`}
                    id={`auth_user_email_${selectedRole}`}
                    required
                    autoComplete="off"
                    readOnly
                    onFocus={(e) => e.target.removeAttribute('readonly')}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@domain.com"
                    className="rc-input pl-9"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="rc-label">
                  Password <span className="text-[#DC2626]">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#94A3B8]">
                    <Lock className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <input
                    type={
                      showPassword
                        ? 'text'
                        : passwordFocused || password
                        ? 'password'
                        : 'text'
                    }
                    name={`auth_user_password_${selectedRole}`}
                    id={`auth_user_password_${selectedRole}`}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    readOnly
                    onFocus={(e) => {
                      e.target.removeAttribute('readonly');
                      setPasswordFocused(true);
                    }}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="rc-input pl-9 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    tabIndex={-1}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#94A3B8] hover:text-[#64748B]"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.75} />
                    )}
                  </button>
                </div>
              </div>

              {/* Organization / College & Phone (Sign Up only) */}
              {mode === 'signup' && (
                <>
                  <div>
                    <label className="rc-label">
                      {selectedRole === 'candidate'
                        ? 'University / College / Previous Employer'
                        : 'Company & Department'}
                      {selectedRole !== 'candidate' && (
                        <span className="text-[#DC2626]"> *</span>
                      )}
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#94A3B8]">
                        <Building className="w-4 h-4" strokeWidth={1.75} />
                      </div>
                      <input
                        type="text"
                        required={selectedRole !== 'candidate'}
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        placeholder={
                          selectedRole === 'candidate'
                            ? 'IIT Madras / Infosys'
                            : 'e.g. CMR, Infosys, Google'
                        }
                        className="rc-input pl-9"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="rc-label">
                      Phone Number <span className="text-[#94A3B8] font-normal">(Optional)</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#94A3B8]">
                        <Phone className="w-4 h-4" strokeWidth={1.75} />
                      </div>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="rc-input pl-9"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Primary Action */}
              <div className="pt-1">
                <button
                  type="submit"
                  disabled={loading}
                  className="rc-btn-primary w-full h-10 text-[13px] font-semibold"
                >
                  {loading ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Processing...
                    </span>
                  ) : (
                    <>
                      <span>
                        {mode === 'login'
                          ? `Sign In as ${activeRoleConfig.title}`
                          : `Create ${activeRoleConfig.title} Account`}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Quick Demo Logins */}
          <div className="bg-white border border-[#E2E8F0] rounded-[12px] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#111827]">
                <KeyRound className="w-3.5 h-3.5 text-[#2563EB]" strokeWidth={1.75} />
                <span>Quick Demo Access</span>
              </div>
              <span className="text-[11px] text-[#64748B]">
                Password:{' '}
                <code className="px-1.5 py-0.5 rounded bg-[#F1F5F9] border border-[#E2E8F0] text-[#111827] font-mono text-[11px]">
                  Password123!
                </code>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {ROLES.map((role) => {
                const isSelected = selectedRole === role.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => handleDemoFill(role)}
                    className={`p-2.5 text-left rounded-[8px] border transition-colors ${
                      isSelected
                        ? 'border-blue-300 bg-[#EFF6FF]/60'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#CBD5E1] hover:bg-white'
                    }`}
                  >
                    <div className="text-[12px] font-semibold text-[#111827]">
                      {role.title}
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                      {role.demoEmail}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
