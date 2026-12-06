import React from 'react';
import { useAuth } from '../context/AuthContext';
import RoleBadge from './RoleBadge';
import BrandMark from './BrandMark';
import { LogOut } from 'lucide-react';

export default function Navbar() {
  const { user, logout } = useAuth();

  return (
    <header className="bg-white border-b border-[#E2E8F0] sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
        <BrandMark />

        {user ? (
          <div className="flex items-center gap-3">
            <RoleBadge role={user.role} />
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-[12px] font-medium text-[#111827]">{user.full_name}</span>
              <span className="text-[11px] text-[#64748B]">{user.email}</span>
            </div>
            <button
              onClick={logout}
              title="Sign Out"
              className="rc-btn-secondary h-8 px-2.5 text-[12px]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
