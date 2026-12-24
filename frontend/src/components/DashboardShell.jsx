import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import BrandMark from './BrandMark';
import RoleBadge from './RoleBadge';
import { LogOut, Menu, X, ChevronRight } from 'lucide-react';

/**
 * Shared enterprise SaaS application shell (Ocean Blue × Cloud Gray × Papaya):
 * - Fixed 240px white vertical sidebar with crisp right divider
 * - Compact top navigation bar with breadcrumb, role, user name, logout
 * - Editorial page header placed directly on #F7F9FA canvas (no hero banners)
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
    <div className="flex flex-col h-full bg-white border-r border-[#DCE5E9]">
      {/* Brand header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#DCE5E9] flex-shrink-0">
        <BrandMark />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-[8px] text-[#657780] hover:text-[#20313B] hover:bg-[#EAF1F4]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation items */}
      <div className="flex-1 overflow-y-auto rc-scroll px-3 py-4 space-y-5">
        <div>
          <div className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#91A0A8]">
            {navSectionLabel}
          </div>
          <nav className="space-y-0.5" aria-label={portalLabel}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item)}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] transition-colors ${
                    isActive
                      ? 'bg-[#EAF1F4] text-[#176B87] font-semibold'
                      : 'text-[#657780] hover:text-[#20313B] hover:bg-[#F7F9FA] font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {Icon && (
                      <Icon
                        className={`w-4 h-4 flex-shrink-0 ${
                          isActive ? 'text-[#176B87]' : 'text-[#91A0A8]'
                        }`}
                        strokeWidth={1.75}
                      />
                    )}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && item.count !== null && (
                    <span
                      className={`px-1.5 py-0.5 rounded-[6px] text-[11px] font-medium tabular-nums flex-shrink-0 ${
                        isActive
                          ? 'bg-white text-[#176B87]'
                          : 'bg-[#F7F9FA] text-[#657780]'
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
      <div className="p-3 border-t border-[#DCE5E9] space-y-2.5 flex-shrink-0 bg-[#F7F9FA]/50">
        <div className="flex items-center gap-2.5 px-1.5">
          <div className="w-8 h-8 rounded-[8px] bg-[#EAF1F4] text-[#176B87] border border-[#DCE5E9] text-[11px] font-semibold flex items-center justify-center flex-shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium text-[#20313B] truncate">
              {user?.full_name}
            </div>
            <div className="text-[11px] text-[#657780] truncate">{user?.email}</div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <RoleBadge role={user?.role} />
          <button
            type="button"
            onClick={logout}
            title="Sign Out"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] text-[12px] font-medium text-[#657780] hover:text-[#C45D5D] hover:bg-[#F9EBEB] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F9FA] flex">
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden lg:block w-[240px] flex-shrink-0 fixed inset-y-0 left-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#20313B]/35 transition-opacity"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-[240px] max-w-[85vw] h-full z-10 shadow-popover">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-[240px] flex flex-col min-w-0">
        {/* Compact Top Header */}
        <header className="h-14 bg-white border-b border-[#DCE5E9] sticky top-0 z-20 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-[8px] text-[#657780] hover:text-[#20313B] hover:bg-[#EAF1F4] border border-[#DCE5E9]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>

            <nav className="flex items-center gap-1.5 text-[12px] min-w-0" aria-label="Breadcrumb">
              <span className="text-[#657780] font-medium hidden sm:inline truncate">
                {portalLabel}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#91A0A8] hidden sm:inline flex-shrink-0" />
              <span className="text-[#20313B] font-semibold truncate">
                {activeNav?.label || pageTitle}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="hidden md:block">
              <RoleBadge role={user?.role} />
            </div>
            <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-[#DCE5E9]">
              <span className="text-[12px] font-medium text-[#20313B]">
                {user?.full_name}
              </span>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] text-[12px] font-medium text-[#657780] hover:text-[#C45D5D] bg-white hover:bg-[#F9EBEB] border border-[#DCE5E9] hover:border-[#E7CACA] transition-colors"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Workspace Main Content */}
        <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-6">
          <div className="max-w-[1360px] mx-auto space-y-6">
            {/* Compact Editorial Page Header */}
            {(pageTitle || headerActions) && (
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pb-4 border-b border-[#DCE5E9]">
                <div className="min-w-0">
                  {pageTitle && (
                    <h1 className="text-[26px] font-semibold text-[#20313B] tracking-tight leading-tight">
                      {pageTitle}
                    </h1>
                  )}
                  {pageSubtitle && (
                    <p className="text-[13px] text-[#657780] mt-1 leading-relaxed">
                      {pageSubtitle}
                    </p>
                  )}
                </div>
                {headerActions && (
                  <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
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
