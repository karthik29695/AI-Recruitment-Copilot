import React, { useEffect, useState } from 'react';
import {
  X,
  User,
  Lock,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Save,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { changePasswordApi } from '../api/auth';
import RoleBadge from './RoleBadge';

/**
 * Shared Account & Profile Settings modal accessible by ALL roles
 * (Candidate, Talent Recruiter, Admin) via the bottom-left sidebar profile block.
 */
export default function ProfileSettingsModal({ open, onClose }) {
  const { user, updateUserProfile } = useAuth();
  const [tab, setTab] = useState('profile'); // 'profile' | 'password'

  // Profile form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [org, setOrg] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState(null);

  useEffect(() => {
    if (!open) return;
    setTab('profile');
    setFullName(user?.full_name || '');
    setPhone(user?.phone || '');
    setOrg(user?.company_or_institution || '');
    setProfileFeedback(null);
    setPasswordFeedback(null);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const isCandidate = (user?.role || '').toLowerCase() === 'candidate';
  const orgLabel = isCandidate ? 'College / Institution' : 'Organization';
  const initials = (user?.full_name || 'U')
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  async function handleSaveProfile(e) {
    e.preventDefault();
    setProfileFeedback(null);
    if (!fullName.trim()) {
      setProfileFeedback({ type: 'error', message: 'Full name cannot be empty.' });
      return;
    }
    setSavingProfile(true);
    try {
      await updateUserProfile({
        full_name: fullName.trim(),
        phone: phone.trim(),
        company_or_institution: org.trim(),
      });
      setProfileFeedback({ type: 'success', message: 'Profile details updated successfully.' });
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        message: err.message || 'Could not update profile details.',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPasswordFeedback(null);
    if (!currentPassword) {
      setPasswordFeedback({ type: 'error', message: 'Enter your current password.' });
      return;
    }
    if (newPassword.length < 6) {
      setPasswordFeedback({
        type: 'error',
        message: 'New password must be at least 6 characters long.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: 'error',
        message: 'New password and confirmation do not match.',
      });
      return;
    }
    setSavingPassword(true);
    try {
      const res = await changePasswordApi({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({
        type: 'success',
        message: res?.message || 'Password updated successfully.',
      });
    } catch (err) {
      setPasswordFeedback({
        type: 'error',
        message: err.message || 'Could not update password.',
      });
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#20313B]/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="rc-profile-modal-title"
    >
      <div
        className="w-full max-w-[500px] bg-white rounded-[12px] border border-[#DCE5E9] shadow-popover overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#DCE5E9] flex items-center justify-between gap-3 bg-[#F7F9FA]/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[10px] bg-[#EAF1F4] text-[#176B87] border border-[#DCE5E9] text-[13px] font-semibold flex items-center justify-center flex-shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <h2
                id="rc-profile-modal-title"
                className="text-[15px] font-semibold text-[#20313B] truncate"
              >
                Account &amp; Profile Settings
              </h2>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span className="text-[12px] text-[#657780] truncate">{user?.email}</span>
                <RoleBadge role={user?.role} />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[8px] text-[#657780] hover:text-[#20313B] hover:bg-[#EAF1F4] transition-colors flex-shrink-0"
            aria-label="Close profile settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="grid grid-cols-2 border-b border-[#DCE5E9] bg-white">
          <button
            type="button"
            onClick={() => {
              setTab('profile');
              setPasswordFeedback(null);
            }}
            className={`relative h-10 text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'profile'
                ? 'text-[#176B87] bg-[#EAF1F4]/40 font-semibold'
                : 'text-[#657780] hover:text-[#20313B] hover:bg-[#F7F9FA]'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Profile Details</span>
            {tab === 'profile' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#176B87]" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('password');
              setProfileFeedback(null);
            }}
            className={`relative h-10 text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'password'
                ? 'text-[#176B87] bg-[#EAF1F4]/40 font-semibold'
                : 'text-[#657780] hover:text-[#20313B] hover:bg-[#F7F9FA]'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Change Password</span>
            {tab === 'password' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#176B87]" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Tab 1: Profile Details */}
        {tab === 'profile' && (
          <form onSubmit={handleSaveProfile} className="p-5 space-y-4">
            {profileFeedback && (
              <div
                className={`px-3 py-2.5 rounded-[8px] border text-[12px] flex items-center gap-2 ${
                  profileFeedback.type === 'success'
                    ? 'bg-[#E8F4F0] border-[#CBE4DC] text-[#25836D]'
                    : 'bg-[#F9EBEB] border-[#E7CACA] text-[#C45D5D]'
                }`}
              >
                {profileFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                )}
                <span>{profileFeedback.message}</span>
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label className="rc-label">Email Address</label>
                <input
                  type="email"
                  value={user?.email || ''}
                  disabled
                  className="rc-input bg-[#F7F9FA] text-[#657780] cursor-not-allowed"
                />
                <p className="text-[11px] text-[#91A0A8] mt-1">
                  Account email cannot be changed.
                </p>
              </div>

              <div>
                <label className="rc-label" htmlFor="rc-profile-name">
                  Full Name
                </label>
                <input
                  id="rc-profile-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="rc-input"
                />
              </div>

              <div>
                <label className="rc-label" htmlFor="rc-profile-phone">
                  Mobile Number
                </label>
                <input
                  id="rc-profile-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g., +91 9876543210"
                  className="rc-input"
                />
              </div>

              <div>
                <label className="rc-label" htmlFor="rc-profile-org">
                  {orgLabel}
                </label>
                <input
                  id="rc-profile-org"
                  type="text"
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                  placeholder={isCandidate ? 'e.g., CMR Institute of Technology' : 'e.g., Infosys'}
                  className="rc-input"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#DCE5E9]">
              <button type="button" onClick={onClose} className="rc-btn-secondary h-9 px-3.5 text-[12px]">
                Close
              </button>
              <button type="submit" disabled={savingProfile} className="rc-btn-primary h-9 px-4 text-[12px]">
                <Save className="w-3.5 h-3.5" />
                <span>{savingProfile ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Change Password */}
        {tab === 'password' && (
          <form onSubmit={handleChangePassword} className="p-5 space-y-4">
            {passwordFeedback && (
              <div
                className={`px-3 py-2.5 rounded-[8px] border text-[12px] flex items-center gap-2 ${
                  passwordFeedback.type === 'success'
                    ? 'bg-[#E8F4F0] border-[#CBE4DC] text-[#25836D]'
                    : 'bg-[#F9EBEB] border-[#E7CACA] text-[#C45D5D]'
                }`}
              >
                {passwordFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                )}
                <span>{passwordFeedback.message}</span>
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label className="rc-label" htmlFor="rc-pw-current">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    id="rc-pw-current"
                    type={showCurrent ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter your current password"
                    className="rc-input pr-9"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    className="p-1.5 text-[#91A0A8] hover:text-[#20313B] absolute right-1.5 top-1/2 -translate-y-1/2"
                    aria-label={showCurrent ? 'Hide password' : 'Show password'}
                  >
                    {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="rc-label" htmlFor="rc-pw-new">
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="rc-pw-new"
                    type={showNew ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="rc-input pr-9"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    className="p-1.5 text-[#91A0A8] hover:text-[#20313B] absolute right-1.5 top-1/2 -translate-y-1/2"
                    aria-label={showNew ? 'Hide password' : 'Show password'}
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="rc-label" htmlFor="rc-pw-confirm">
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    id="rc-pw-confirm"
                    type={showConfirm ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="rc-input pr-9"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    className="p-1.5 text-[#91A0A8] hover:text-[#20313B] absolute right-1.5 top-1/2 -translate-y-1/2"
                    aria-label={showConfirm ? 'Hide password' : 'Show password'}
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#DCE5E9]">
              <button type="button" onClick={onClose} className="rc-btn-secondary h-9 px-3.5 text-[12px]">
                Close
              </button>
              <button type="submit" disabled={savingPassword} className="rc-btn-primary h-9 px-4 text-[12px]">
                <KeyRound className="w-3.5 h-3.5" />
                <span>{savingPassword ? 'Updating...' : 'Update Password'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
