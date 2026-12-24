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
  Eye,
  EyeOff,
} from 'lucide-react';

const ROLES = [
  {
    id: 'admin',
    title: 'Admin',
    contextText: 'Manage organizational requisitions, candidate rankings, and hiring approvals.',
    icon: ShieldCheck,
    demoEmail: 'hr@infosys.com',
  },
  {
    id: 'recruiter',
    title: 'Talent Recruiter',
    contextText: 'Parse resumes, manage requisitions, and review scored candidate dossiers.',
    icon: Briefcase,
    demoEmail: 'recruiter@infosys.com',
  },
  {
    id: 'candidate',
    title: 'Job Candidate',
    contextText: 'Manage your resume profile, browse open roles, and take assessments.',
    icon: UserCheck,
    demoEmail: 'candidate@gmail.com',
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
        setSuccessMsg('Account created successfully. Redirecting...');
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#EAF1F4] flex flex-col items-center justify-center px-4 py-10 sm:px-6">
      <div className="w-full max-w-[440px] space-y-6">
        {/* Compact Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandMark />
          <p className="text-[13px] text-[#657780] max-w-[320px] leading-relaxed">
            Structured resume profiling, semantic matching, assessments, and hiring workflows.
          </p>
        </div>

        {/* Main White Auth Surface */}
        <div className="bg-white border border-[#DCE5E9] rounded-[12px] p-6 sm:p-7 space-y-5 shadow-subtle">
          {/* Heading + Sign In / Sign Up Mode Tabs */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#DCE5E9]">
            <div className="min-w-0">
              <h1 className="text-[19px] font-semibold text-[#20313B] tracking-tight">
                {mode === 'login' ? 'Sign in' : 'Create account'}
              </h1>
              <p className="text-[12px] text-[#657780] mt-0.5 leading-snug">
                {activeRoleConfig.contextText}
              </p>
            </div>

            <div className="inline-flex items-center bg-[#F7F9FA] p-0.5 rounded-[8px] border border-[#DCE5E9] flex-shrink-0">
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
                    ? 'bg-white text-[#176B87] shadow-subtle'
                    : 'text-[#657780] hover:text-[#20313B]'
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
                    ? 'bg-white text-[#176B87] shadow-subtle'
                    : 'text-[#657780] hover:text-[#20313B]'
                }`}
              >
                Sign Up
              </button>
            </div>
          </div>

          {/* Compact Segmented Role Selector */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#657780]">
              Workspace Role
            </label>
            <div
              className="grid grid-cols-3 gap-1 p-1 bg-[#F7F9FA] border border-[#DCE5E9] rounded-[8px]"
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
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-[6px] text-[12px] font-medium transition-colors ${
                      isSelected
                        ? 'bg-[#EAF1F4] text-[#176B87]'
                        : 'text-[#657780] hover:text-[#20313B]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 flex-shrink-0 ${
                        isSelected ? 'text-[#176B87]' : 'text-[#91A0A8]'
                      }`}
                      strokeWidth={1.75}
                    />
                    <span className="truncate">{role.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Feedback Alerts */}
          {error && (
            <div className="p-3 rounded-[8px] bg-[#F9EBEB] border border-[#E7CACA] text-[#C45D5D] flex items-start gap-2 text-[12px]">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-[8px] bg-[#E8F4F0] border border-[#CBE4DC] text-[#25836D] flex items-start gap-2 text-[12px]">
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
              <input type="text" name="fake_username_remember" tabIndex={-1} autoComplete="off" />
              <input type="password" name="fake_password_remember" tabIndex={-1} autoComplete="off" />
            </div>

            {mode === 'signup' && (
              <div>
                <label className="rc-label">
                  Full Name <span className="text-[#C45D5D]">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#91A0A8]">
                    <UserIcon className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={selectedRole === 'candidate' ? 'Sarah Johnson' : 'Arun Kumar'}
                    className="rc-input h-10 pl-9"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="rc-label">
                Email Address <span className="text-[#C45D5D]">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#91A0A8]">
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
                  className="rc-input h-10 pl-9"
                />
              </div>
            </div>

            <div>
              <label className="rc-label">
                Password <span className="text-[#C45D5D]">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#91A0A8]">
                  <Lock className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <input
                  type={showPassword ? 'text' : passwordFocused || password ? 'password' : 'text'}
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
                  placeholder="Enter password"
                  className="rc-input h-10 pl-9 pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  tabIndex={-1}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#91A0A8] hover:text-[#657780]"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                  ) : (
                    <Eye className="w-4 h-4" strokeWidth={1.75} />
                  )}
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <>
                <div>
                  <label className="rc-label">
                    {selectedRole === 'candidate'
                      ? 'University / College / Previous Employer'
                      : 'Company & Department'}
                    {selectedRole !== 'candidate' && <span className="text-[#C45D5D]"> *</span>}
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#91A0A8]">
                      <Building className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <input
                      type="text"
                      required={selectedRole !== 'candidate'}
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder={selectedRole === 'candidate' ? 'IIT Madras / Infosys' : 'e.g. Infosys, Acme Corp'}
                      className="rc-input h-10 pl-9"
                    />
                  </div>
                </div>

                <div>
                  <label className="rc-label">
                    Phone Number <span className="text-[#91A0A8] font-normal">(Optional)</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#91A0A8]">
                      <Phone className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="rc-input h-10 pl-9"
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="rc-btn-primary w-full h-10 text-[13px] font-medium"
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
                      ? `Sign in as ${activeRoleConfig.title}`
                      : `Create ${activeRoleConfig.title} account`}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>

        {/* Visually Secondary Compact Quick Demo Access */}
        <div className="px-1 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-[#657780]">
            <span className="font-medium uppercase tracking-wider">Demo accounts</span>
            <span>
              Password:{' '}
              <code className="font-mono text-[#20313B] bg-white/80 px-1.5 py-0.5 rounded border border-[#DCE5E9]">
                Password123!
              </code>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ROLES.map((role) => {
              const isSelected = selectedRole === role.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => handleDemoFill(role)}
                  className={`flex-1 min-w-[110px] py-1.5 px-2.5 text-center rounded-[8px] border text-[12px] font-medium transition-colors ${
                    isSelected
                      ? 'bg-white border-[#176B87]/40 text-[#176B87]'
                      : 'bg-white/60 border-[#DCE5E9] text-[#657780] hover:bg-white hover:text-[#20313B]'
                  }`}
                >
                  {role.title}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
