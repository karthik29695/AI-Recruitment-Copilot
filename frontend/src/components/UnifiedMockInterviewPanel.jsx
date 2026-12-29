import React, { useEffect, useState } from 'react';
import { MessageSquare, ListChecks, Code2, Mic } from 'lucide-react';
import InterviewSimulatorPanel from './InterviewSimulatorPanel';
import VoiceScreeningPanel from './VoiceScreeningPanel';
import { FeedbackWidget } from './AnalyticsCharts';

const PRACTICE_MODES = [
  {
    id: 'conversational',
    label: 'Open-Ended Q&A',
    desc: 'Written answers with optional dictation & AI critique',
    icon: MessageSquare,
  },
  {
    id: 'mcq',
    label: 'Technical MCQs',
    desc: 'Instant auto-graded multiple choice practice',
    icon: ListChecks,
  },
  {
    id: 'coding',
    label: 'Live Coding',
    desc: 'C, C++, Java & Python editor with unit tests',
    icon: Code2,
  },
  {
    id: 'voice',
    label: 'Voice Interview',
    desc: 'Spoken answers with WPM & filler-word coaching',
    icon: Mic,
  },
];

/**
 * Unified Mock Interview Workspace:
 * Combines Open Q&A, Technical MCQs, Live Coding, and Voice Interview
 * into a single responsive screen with zero page reloads and zero horizontal overflow.
 */
export default function UnifiedMockInterviewPanel({
  jobs = [],
  applications = [],
  preselectedJobId = null,
  initialMode = 'conversational',
  onSessionCompleted = null,
}) {
  const [mode, setMode] = useState(
    PRACTICE_MODES.some((m) => m.id === initialMode) ? initialMode : 'conversational'
  );
  const [childSessionOpen, setChildSessionOpen] = useState(false);

  // Sync mode if navigated from a deep-link button (e.g. "Start Voice Screen" on Jobs Applied)
  useEffect(() => {
    if (initialMode && PRACTICE_MODES.some((m) => m.id === initialMode)) {
      setMode(initialMode);
    }
  }, [initialMode]);

  const isVoiceMode = mode === 'voice';

  return (
    <div className="space-y-6 w-full min-w-0 overflow-x-hidden">
      {/* Unified Header & 4-Mode Selector (hidden while a mock session or report is open) */}
      {!childSessionOpen && (
        <div className="space-y-4 min-w-0">
          <div className="space-y-1 min-w-0">
            <h2 className="text-[18px] font-semibold text-[#20313B] leading-tight">
              Mock Interview
            </h2>
            <p className="text-[13px] text-[#657780] leading-relaxed">
              Practice Open-Ended Q&amp;A, Technical MCQs, Live Coding, and Voice Interviews in one workspace.
            </p>
          </div>

          <div
            className="rc-panel overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
            role="tablist"
            aria-label="Mock interview modes"
          >
            {PRACTICE_MODES.map((m, idx) => {
              const Icon = m.icon;
              const selected = mode === m.id;
              // Crisp internal dividers with zero overlapping/double borders at every breakpoint
              const borderClasses = [
                idx > 0 ? 'border-t border-[#DCE5E9]' : '',
                idx === 1 ? 'sm:border-t-0 sm:border-l' : '',
                idx === 2 ? 'sm:border-t lg:border-t-0 lg:border-l' : '',
                idx === 3 ? 'sm:border-l sm:border-t lg:border-t-0' : '',
              ].join(' ');

              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setMode(m.id);
                    setChildSessionOpen(false);
                  }}
                  className={`relative px-4 py-3.5 text-left transition-colors min-w-0 ${borderClasses} ${
                    selected
                      ? 'bg-[#EAF1F4]/75'
                      : 'bg-white hover:bg-[#F7F9FA]'
                  }`}
                >
                  {selected && (
                    <span
                      className="absolute inset-x-0 top-0 h-[2px] bg-[#176B87]"
                      aria-hidden="true"
                    />
                  )}
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon
                      className={`w-4 h-4 flex-shrink-0 ${
                        selected ? 'text-[#176B87]' : 'text-[#657780]'
                      }`}
                      strokeWidth={1.75}
                    />
                    <span
                      className={`font-semibold text-[13px] truncate ${
                        selected ? 'text-[#176B87]' : 'text-[#20313B]'
                      }`}
                    >
                      {m.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#657780] mt-1 leading-snug pl-6">
                    {m.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Mode Content (zero page reload) */}
      <div className="min-w-0 w-full">
        {isVoiceMode ? (
          <VoiceScreeningPanel
            jobs={jobs}
            applications={applications}
            preselectedJobId={preselectedJobId}
            embedded={true}
            onActiveSessionChange={setChildSessionOpen}
            onScreeningCompleted={onSessionCompleted}
          />
        ) : (
          <InterviewSimulatorPanel
            jobs={jobs}
            applications={applications}
            preselectedJobId={preselectedJobId}
            embedded={true}
            externalMode={mode}
            onActiveSessionChange={setChildSessionOpen}
            onInterviewCompleted={onSessionCompleted}
          />
        )}
      </div>

      {!childSessionOpen && (
        <FeedbackWidget category={isVoiceMode ? 'voice_screening' : 'interview'} />
      )}
    </div>
  );
}
