import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import BrandMark from './BrandMark';
import RoleBadge from './RoleBadge';
import { LogOut, Menu, X, ChevronRight } from 'lucide-react';

/**
 * Shared enterprise SaaS application shell:
 * - Fixed 240px white vertical sidebar on desktop, slide-over drawer on tablet/mobile
 * - Compact top header with breadcrumb/page title, role badge, user info, and logout
 * - Structured main content canvas (#F8FAFC) with 28-32px padding
 */
export default function DashboardShell({
  portalLabel = 'Workspace',
  navSectionLabel = 'Navigation',
  navItems = [],
  activeTab,
  onTabChange,
  pageTitle,
  pageSubtitle,
  headerActions = null,
  sidebarFooterExtra = null,
  children,
}) {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeNav = navItems.find((item) => item.id === activeTab);

  const initials = (user?.full_name || 'U')
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleSelectNav = (item) => {
    onTabChange(item.id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0]">
      {/* Brand header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#E2E8F0] flex-shrink-0">
        <BrandMark />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-[8px] text-[#64748B] hover:text-[#111827] hover:bg-[#F1F5F9]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation items */}
      <div className="flex-1 overflow-y-auto rc-scroll px-3 py-4 space-y-5">
        <div>
          <div className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
            {navSectionLabel}
          </div>
          <nav className="space-y-1" aria-label={portalLabel}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item)}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200/70'
                      : 'text-[#64748B] hover:text-[#111827] hover:bg-[#F8FAFC] border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {Icon && (
                      <Icon
                        className={`w-4 h-4 flex-shrink-0 ${
                          isActive ? 'text-[#2563EB]' : 'text-[#94A3B8]'
                        }`}
                        strokeWidth={1.75}
                      />
                    )}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && item.count !== null && (
                    <span
                      className={`px-1.5 py-0.5 rounded-[6px] text-[11px] font-semibold tabular-nums flex-shrink-0 ${
                        isActive
                          ? 'bg-white text-[#1D4ED8] border border-blue-200'
                          : 'bg-[#F1F5F9] text-[#64748B]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {sidebarFooterExtra}
      </div>

      {/* Bottom user profile & logout */}
      <div className="p-3 border-t border-[#E2E8F0] space-y-2.5 flex-shrink-0 bg-[#F8FAFC]/60">
        <div className="flex items-center gap-2.5 px-1.5">
          <div className="w-8 h-8 rounded-[8px] bg-[#111827] text-white text-[11px] font-semibold flex items-center justify-center flex-shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium text-[#111827] truncate">
              {user?.full_name}
            </div>
            <div className="text-[11px] text-[#64748B] truncate">{user?.email}</div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <RoleBadge role={user?.role} />
          <button
            type="button"
            onClick={logout}
            title="Sign Out"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] text-[12px] font-medium text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden lg:block w-[240px] flex-shrink-0 fixed inset-y-0 left-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#111827]/40 transition-opacity"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-[240px] max-w-[85vw] h-full z-10 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-[240px] flex flex-col min-w-0">
        {/* Compact Top Header */}
        <header className="h-14 bg-white border-b border-[#E2E8F0] sticky top-0 z-20 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-[8px] text-[#64748B] hover:text-[#111827] hover:bg-[#F1F5F9] border border-[#E2E8F0]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>

            <nav className="flex items-center gap-1.5 text-[12px] min-w-0" aria-label="Breadcrumb">
              <span className="text-[#64748B] font-medium hidden sm:inline truncate">
                {portalLabel}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8] hidden sm:inline flex-shrink-0" />
              <span className="text-[#111827] font-semibold truncate">
                {activeNav?.label || pageTitle}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="hidden md:block">
              <RoleBadge role={user?.role} />
            </div>
            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-[#E2E8F0]">
              <span className="text-[12px] font-medium text-[#111827]">
                {user?.full_name}
              </span>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] text-[12px] font-medium text-[#64748B] hover:text-[#DC2626] bg-white hover:bg-red-50 border border-[#E2E8F0] hover:border-red-200 transition-colors"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Workspace Main Content */}
        <main className="flex-1 p-5 sm:p-7 lg:p-8">
          <div className="max-w-[1360px] mx-auto space-y-6">
            {/* Compact Workspace Page Header */}
            {(pageTitle || headerActions) && (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
                <div className="min-w-0">
                  {pageTitle && (
                    <h1 className="text-[26px] sm:text-[28px] font-semibold text-[#111827] tracking-tight leading-tight">
                      {pageTitle}
                    </h1>
                  )}
                  {pageSubtitle && (
                    <p className="text-[13px] text-[#64748B] mt-1 leading-relaxed">
                      {pageSubtitle}
                    </p>
                  )}
                </div>
                {headerActions && (
                  <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
                    {headerActions}
                  </div>
                )}
              </div>
            )}

            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
