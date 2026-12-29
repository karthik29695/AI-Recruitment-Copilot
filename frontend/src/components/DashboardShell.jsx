import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import BrandMark from './BrandMark';
import RoleBadge from './RoleBadge';
import ProfileSettingsModal from './ProfileSettingsModal';
import {
  LogOut,
  Menu,
  X,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react';

/**
 * Shared enterprise SaaS application shell (Ocean Blue × Cloud Gray × Papaya):
 * - Smoothly collapsible desktop sidebar (240px <-> 68px icon rail) with zero overlap
 * - Clickable bottom-left profile block opening Account & Profile Settings modal for all roles
 * - Compact top navigation bar with sidebar toggle, breadcrumb, role, user name, logout
 * - Editorial page header placed directly on #F7F9FA canvas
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
  const [profileOpen, setProfileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('rc_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('rc_sidebar_collapsed', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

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

  const renderSidebar = (isCollapsed, isMobile = false) => (
    <div className="flex flex-col h-full bg-white border-r border-[#DCE5E9] overflow-hidden select-none">
      {/* Brand header */}
      <div
        className={`h-14 flex items-center border-b border-[#DCE5E9] flex-shrink-0 transition-[padding] duration-200 ${
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <BrandMark compact={isCollapsed} />
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-[8px] text-[#657780] hover:text-[#20313B] hover:bg-[#EAF1F4]"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation items */}
      <div
        className={`flex-1 overflow-y-auto overflow-x-hidden rc-scroll py-4 space-y-5 ${
          isCollapsed ? 'px-2' : 'px-3'
        }`}
      >
        <div>
          {isCollapsed ? (
            <div className="h-px bg-[#DCE5E9] mx-2 mb-3" aria-hidden="true" />
          ) : (
            <div className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#91A0A8] whitespace-nowrap truncate">
              {navSectionLabel}
            </div>
          )}

          <nav className="space-y-1" aria-label={portalLabel}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const hasCount = item.count !== undefined && item.count !== null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item)}
                  title={isCollapsed ? `${item.label}${hasCount ? ` (${item.count})` : ''}` : undefined}
                  aria-label={item.label}
                  className={`relative rounded-[8px] text-[13px] transition-colors flex items-center ${
                    isCollapsed
                      ? 'w-10 h-10 mx-auto justify-center px-0'
                      : 'w-full justify-between gap-2.5 px-2.5 py-2'
                  } ${
                    isActive
                      ? 'bg-[#EAF1F4] text-[#176B87] font-semibold'
                      : 'text-[#657780] hover:text-[#20313B] hover:bg-[#F7F9FA] font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {Icon && (
                      <Icon
                        className={`w-[18px] h-[18px] flex-shrink-0 ${
                          isActive ? 'text-[#176B87]' : 'text-[#91A0A8]'
                        }`}
                        strokeWidth={1.75}
                      />
                    )}
                    {!isCollapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
                  </span>

                  {!isCollapsed && hasCount && (
                    <span
                      className={`px-1.5 py-0.5 rounded-[6px] text-[11px] font-medium tabular-nums flex-shrink-0 ${
                        isActive ? 'bg-white text-[#176B87]' : 'bg-[#F7F9FA] text-[#657780]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}

                  {isCollapsed && hasCount && Number(item.count) > 0 && (
                    <span
                      className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#176B87]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {!isCollapsed && sidebarFooterExtra}
      </div>

      {/* Bottom clickable user profile & logout */}
      <div
        className={`border-t border-[#DCE5E9] flex-shrink-0 bg-[#F7F9FA]/50 ${
          isCollapsed ? 'p-2 flex flex-col items-center gap-1.5' : 'p-3 space-y-2.5'
        }`}
      >
        {isCollapsed ? (
          <>
            <button
              type="button"
              onClick={() => {
                setProfileOpen(true);
                setMobileOpen(false);
              }}
              title={`Account & Profile (${user?.full_name || 'User'})`}
              aria-label="Open account and profile settings"
              className="w-10 h-10 rounded-[8px] bg-[#EAF1F4] hover:bg-[#DCE9EE] text-[#176B87] border border-[#DCE5E9] text-[11px] font-semibold flex items-center justify-center transition-colors"
            >
              {initials}
            </button>
            <button
              type="button"
              onClick={logout}
              title="Sign Out"
              aria-label="Sign Out"
              className="w-10 h-9 rounded-[8px] text-[#657780] hover:text-[#C45D5D] hover:bg-[#F9EBEB] flex items-center justify-center transition-colors"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setProfileOpen(true);
                setMobileOpen(false);
              }}
              title="Edit profile, mobile number & password"
              className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-[8px] hover:bg-[#EAF1F4]/70 transition-colors text-left group"
            >
              <div className="w-8 h-8 rounded-[8px] bg-[#EAF1F4] group-hover:bg-white text-[#176B87] border border-[#DCE5E9] text-[11px] font-semibold flex items-center justify-center flex-shrink-0 transition-colors">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium text-[#20313B] truncate whitespace-nowrap">
                  {user?.full_name}
                </div>
                <div className="text-[11px] text-[#657780] truncate whitespace-nowrap">
                  {user?.email}
                </div>
              </div>
              <Settings
                className="w-3.5 h-3.5 text-[#91A0A8] group-hover:text-[#176B87] flex-shrink-0 transition-colors"
                strokeWidth={1.75}
              />
            </button>

            <div className="flex items-center justify-between gap-2 px-1">
              <RoleBadge role={user?.role} />
              <button
                type="button"
                onClick={logout}
                title="Sign Out"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] text-[12px] font-medium text-[#657780] hover:text-[#C45D5D] hover:bg-[#F9EBEB] transition-colors whitespace-nowrap flex-shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Sign out</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F9FA] flex overflow-x-hidden">
      {/* Desktop Collapsible Sidebar (240px <-> 68px) */}
      <aside
        className={`hidden lg:block flex-shrink-0 fixed inset-y-0 left-0 z-30 transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[240px]'
        }`}
      >
        {renderSidebar(sidebarCollapsed, false)}
      </aside>

      {/* Mobile / Tablet Drawer (always expanded labels) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#20313B]/35 transition-opacity"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-[240px] max-w-[85vw] h-full z-10 shadow-popover">
            {renderSidebar(false, true)}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div
        className={`flex-1 flex flex-col min-w-0 overflow-x-hidden transition-[padding-left] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-[240px]'
        }`}
      >
        {/* Compact Top Header */}
        <header className="h-14 bg-white border-b border-[#DCE5E9] sticky top-0 z-20 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-[8px] text-[#657780] hover:text-[#20313B] hover:bg-[#EAF1F4] border border-[#DCE5E9]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Desktop Collapse / Expand Sidebar Toggle */}
            <button
              type="button"
              onClick={toggleSidebar}
              className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-[8px] text-[#657780] hover:text-[#176B87] hover:bg-[#EAF1F4] border border-[#DCE5E9] transition-colors flex-shrink-0"
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!sidebarCollapsed}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <PanelLeftClose className="w-4 h-4" strokeWidth={1.75} />
              )}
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
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="hidden sm:flex items-center gap-2 pl-3 border-l border-[#DCE5E9] text-[12px] font-medium text-[#20313B] hover:text-[#176B87] transition-colors"
              title="Open account & profile settings"
            >
              <span>{user?.full_name}</span>
            </button>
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

      {/* Shared Account & Profile Settings Modal */}
      <ProfileSettingsModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </div>
  );
}
