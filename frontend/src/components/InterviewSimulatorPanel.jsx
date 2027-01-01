import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Send,
  Mic,
  MicOff,
  CheckCircle2,
  AlertCircle,
  Clock,
  Award,
  RotateCcw,
  Eye,
  MessageSquare,
  ListChecks,
  Code2,
  Terminal,
  ArrowLeft,
  Minimize2,
} from 'lucide-react';
import {
  startInterviewSessionApi,
  listInterviewSessionsApi,
  getInterviewSessionApi,
  submitInterviewAnswerApi,
  runInterviewCodeApi,
  completeInterviewSessionApi,
} from '../api/interview';
import useSpeechToText, { detectDefaultSpeechLang } from '../hooks/useSpeechToText';
import InterviewReportCard from './InterviewReportCard';
import CodeEditor from './CodeEditor';

const INTERVIEW_MODES = [
  {
    id: 'conversational',
    label: 'Open-Ended Q&A',
    desc: 'Structured role & project answers with AI feedback',
    icon: MessageSquare,
  },
  {
    id: 'mcq',
    label: 'Technical MCQs',
    desc: 'Instant auto-graded multiple choice questions',
    icon: ListChecks,
  },
  {
    id: 'coding',
    label: 'Live Coding',
    desc: 'C, C++, Java & Python with automated tests',
    icon: Code2,
  },
];

function getTurnStarterCode(turn, lang) {
  if (!turn) return '';
  if (turn.starter_codes && turn.starter_codes[lang]) return turn.starter_codes[lang];
  if (lang === 'python') return turn.starter_code || '';
  return '';
}

/**
 * Interactive 3-Mode AI Interview Simulator for Candidates:
 * - Mode 1: Conversational Q&A (text or optional Web Speech dictation)
 * - Mode 2: Role-specific MCQs with instant answer grading & explanation
 * - Mode 3: Interactive Python Coding Challenge with sandboxed test runner
 */
const CODING_CATEGORY_OPTIONS = [
  { id: 'ai_ml', label: 'AI / ML' },
  { id: 'dsa', label: 'DSA' },
  { id: 'backend', label: 'Backend / System Design' },
  { id: 'strings_arrays', label: 'Strings & Arrays' },
];

export default function InterviewSimulatorPanel({
  jobs = [],
  applications = [],
  preselectedJobId = null,
  embedded = false,
  externalMode = null,
  onActiveSessionChange = null,
  onInterviewCompleted = null,
}) {
  const [selectedJobId, setSelectedJobId] = useState('');
  const [interviewMode, setInterviewMode] = useState(externalMode || 'conversational');
  const [difficulty, setDifficulty] = useState('Mixed');
  const [numQuestions, setNumQuestions] = useState(5);
  const [codingCategories, setCodingCategories] = useState([]);
  const [useAiQuestions, setUseAiQuestions] = useState(true);

  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null); // { report, turns }
  const [currentTurnIdx, setCurrentTurnIdx] = useState(0);
  const [answerText, setAnswerText] = useState('');
  const [selectedOption, setSelectedOption] = useState('');
  const [codeLang, setCodeLang] = useState('python');
  const [codeDraft, setCodeDraft] = useState('');
  const [codeDraftsByLang, setCodeDraftsByLang] = useState({});
  const [codeTestResult, setCodeTestResult] = useState(null);
  const [editorMaximized, setEditorMaximized] = useState(false);
  const [runningTests, setRunningTests] = useState(false);
  const [lastEvaluation, setLastEvaluation] = useState(null);

  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState(null);

  // Reliable browser Speech-to-Text hook (auto-restart, interim commit, clean reset)
  const [speechLang, setSpeechLang] = useState(() => detectDefaultSpeechLang());
  const stt = useSpeechToText({
    lang: speechLang,
    onTranscriptChange: (mergedFinal) => {
      setAnswerText(mergedFinal);
    },
  });
  const isListening = stt.isListening;
  const speechSupported = stt.supported;

  useEffect(() => {
    loadSessions();
    return () => {
      stt.reset();
    };
  }, []);

  // Sync externally controlled mode when embedded inside UnifiedMockInterviewPanel
  useEffect(() => {
    if (externalMode && externalMode !== interviewMode) {
      setInterviewMode(externalMode);
    }
  }, [externalMode]);

  // Inform parent wrapper whenever a session/report opens or closes
  useEffect(() => {
    if (onActiveSessionChange) {
      onActiveSessionChange(Boolean(activeSession));
    }
  }, [activeSession, onActiveSessionChange]);

  useEffect(() => {
    if (preselectedJobId) {
      setSelectedJobId(String(preselectedJobId));
    } else if (!selectedJobId) {
      if (applications.length > 0) {
        setSelectedJobId(String(applications[0].job_id));
      } else if (jobs.length > 0) {
        setSelectedJobId(String(jobs[0].job_id));
      }
    }
  }, [preselectedJobId, applications, jobs, selectedJobId]);

  // Ensure non-coding modes start at >= 3 questions when switching away from coding (never clamp 4..10 coding!)
  useEffect(() => {
    if (interviewMode !== 'coding' && numQuestions < 3) {
      setNumQuestions(5);
    }
  }, [interviewMode]);

  // Sync starter code / draft when switching active turn
  useEffect(() => {
    stt.reset();
    setEditorMaximized(false);
    const turn = activeSession?.turns?.[currentTurnIdx];
    if (!turn) return;
    setCodeTestResult(turn.execution_result || null);
    if (turn.question_type === 'coding') {
      const initialLang = turn.execution_result?.language || 'python';
      const initialCode = turn.candidate_answer || getTurnStarterCode(turn, initialLang);
      setCodeLang(initialLang);
      setCodeDraft(initialCode);
      setCodeDraftsByLang({ [initialLang]: initialCode });
    } else if (turn.question_type === 'mcq') {
      setSelectedOption(turn.candidate_answer || '');
    } else {
      setAnswerText(turn.candidate_answer || '');
    }
  }, [activeSession?.report?.session_id, currentTurnIdx]);

  // Allow Esc to exit maximized coding editor and lock background scroll while maximized
  useEffect(() => {
    if (!editorMaximized) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setEditorMaximized(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [editorMaximized]);

  async function loadSessions() {
    try {
      const list = await listInterviewSessionsApi();
      setSessions(list || []);
    } catch (err) {
      console.warn('Failed to fetch interview sessions:', err);
    }
  }

  async function handleStartSimulation(e) {
    if (e) e.preventDefault();
    if (!selectedJobId) {
      setError('Please select a target job role to begin.');
      return;
    }
    setStarting(true);
    setError(null);
    setLastEvaluation(null);
    setCodeTestResult(null);
    setAnswerText('');
    setSelectedOption('');
    try {
      const detail = await startInterviewSessionApi({
        job_id: Number(selectedJobId),
        difficulty,
        interview_mode: interviewMode,
        coding_categories: interviewMode === 'coding' ? codingCategories : [],
        num_questions: Number(numQuestions),
        use_llm: useAiQuestions,
      });
      setActiveSession(detail);
      setCurrentTurnIdx(0);
      const firstTurn = detail.turns?.[0];
      if (firstTurn?.question_type === 'coding') {
        const starter = getTurnStarterCode(firstTurn, 'python');
        setCodeLang('python');
        setCodeDraft(starter);
        setCodeDraftsByLang({ python: starter });
      }
      await loadSessions();
    } catch (err) {
      setError(err.message || 'Could not start AI interview simulation.');
    } finally {
      setStarting(false);
    }
  }

  async function handleResumeOrView(sessionId) {
    setError(null);
    setLastEvaluation(null);
    setCodeTestResult(null);
    try {
      const detail = await getInterviewSessionApi(sessionId);
      setActiveSession(detail);
      const firstUnanswered = (detail.turns || []).findIndex((t) => !t.candidate_answer);
      const targetIdx = firstUnanswered >= 0 ? firstUnanswered : 0;
      setCurrentTurnIdx(targetIdx);
      const targetTurn = detail.turns?.[targetIdx];
      if (targetTurn?.question_type === 'coding') {
        const initLang = targetTurn.execution_result?.language || 'python';
        const initCode = targetTurn.candidate_answer || getTurnStarterCode(targetTurn, initLang);
        setCodeLang(initLang);
        setCodeDraft(initCode);
        setCodeDraftsByLang({ [initLang]: initCode });
      }
    } catch (err) {
      setError(err.message || 'Could not load interview session.');
    }
  }

  function toggleVoiceDictation() {
    if (!speechSupported) return;
    if (stt.isListening) {
      const finalText = stt.stop();
      setAnswerText(finalText);
    } else {
      stt.start(answerText);
    }
  }

  function handleCodeLangChange(nextLang) {
    const turn = activeSession?.turns?.[currentTurnIdx];
    const updatedMap = { ...codeDraftsByLang, [codeLang]: codeDraft };
    const nextCode =
      Object.prototype.hasOwnProperty.call(updatedMap, nextLang)
        ? updatedMap[nextLang]
        : getTurnStarterCode(turn, nextLang);
    updatedMap[nextLang] = nextCode;
    setCodeDraftsByLang(updatedMap);
    setCodeLang(nextLang);
    setCodeDraft(nextCode);
    setCodeTestResult(null);
  }

  function handleResetCode() {
    const turn = activeSession?.turns?.[currentTurnIdx];
    const starter = getTurnStarterCode(turn, codeLang);
    setCodeDraft(starter);
    setCodeDraftsByLang((prev) => ({ ...prev, [codeLang]: starter }));
    setCodeTestResult(null);
  }

  async function handleRunSampleTests() {
    if (!activeSession || !codeDraft.trim()) return;
    const turn = activeSession.turns?.[currentTurnIdx];
    if (!turn) return;
    setRunningTests(true);
    setError(null);
    try {
      const res = await runInterviewCodeApi(activeSession.report.session_id, {
        turn_id: turn.turn_id,
        code: codeDraft,
        language: codeLang,
      });
      setCodeTestResult(res);
    } catch (err) {
      setError(err.message || 'Sample test execution failed.');
    } finally {
      setRunningTests(false);
    }
  }

  async function handleSubmitAnswer(e) {
    e.preventDefault();
    if (!activeSession) return;
    const turns = activeSession.turns || [];
    const activeTurn = turns[currentTurnIdx];
    if (!activeTurn) return;

    const qType = activeTurn.question_type || 'conversational';
    const submissionText =
      qType === 'mcq' ? selectedOption : qType === 'coding' ? codeDraft : answerText;
    if (!submissionText.trim()) return;

    if (isListening) {
      toggleVoiceDictation();
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await submitInterviewAnswerApi(activeSession.report.session_id, {
        turn_id: activeTurn.turn_id,
        answer_text: submissionText,
        language: qType === 'coding' ? codeLang : 'python',
        use_llm: qType === 'conversational',
      });

      const updatedTurns = turns.map((t) => (t.turn_id === res.turn.turn_id ? res.turn : t));
      const nextReport = res.report || {
        ...activeSession.report,
        answered_questions: updatedTurns.filter((t) => Boolean(t.candidate_answer)).length,
        status: res.session_completed ? 'completed' : 'in_progress',
      };

      setActiveSession({ report: nextReport, turns: updatedTurns });
      setLastEvaluation(res.turn);
      if (res.turn.execution_result) {
        setCodeTestResult(res.turn.execution_result);
      }

      if (res.session_completed) {
        await loadSessions();
        if (onInterviewCompleted) await onInterviewCompleted();
      }
    } catch (err) {
      setError(err.message || 'Failed to evaluate answer.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFinishEarly() {
    if (!activeSession) return;
    setCompleting(true);
    setError(null);
    try {
      const detail = await completeInterviewSessionApi(activeSession.report.session_id);
      setActiveSession(detail);
      await loadSessions();
      if (onInterviewCompleted) await onInterviewCompleted();
    } catch (err) {
      setError(err.message || 'Failed to compile Interview Report.');
    } finally {
      setCompleting(false);
    }
  }

  function moveToNextUnanswered() {
    if (!activeSession) return;
    const turns = activeSession.turns || [];
    const nextIdx = turns.findIndex((t, idx) => idx > currentTurnIdx && !t.candidate_answer);
    if (nextIdx >= 0) {
      setCurrentTurnIdx(nextIdx);
    } else if (currentTurnIdx + 1 < turns.length) {
      setCurrentTurnIdx(currentTurnIdx + 1);
    }
    setLastEvaluation(null);
    setCodeTestResult(null);
    setAnswerText('');
    setSelectedOption('');
  }

  const jobOptions =
    jobs.length > 0
      ? jobs
      : applications.map((a) => ({ job_id: a.job_id, job_title: a.job_title, department: a.department }));

  const isCompleted = activeSession?.report?.status === 'completed';
  const currentTurn = activeSession?.turns?.[currentTurnIdx] || null;
  const activeTurnType = currentTurn?.question_type || 'conversational';
  const isTurnEvaluated = Boolean(lastEvaluation && currentTurn && lastEvaluation.turn_id === currentTurn.turn_id);
  const isSplitMaximized = Boolean(
    activeSession && !isCompleted && currentTurn && activeTurnType === 'coding' && !isTurnEvaluated && editorMaximized
  );

  function handleExitToSetup() {
    setEditorMaximized(false);
    setActiveSession(null);
    setLastEvaluation(null);
    setCodeTestResult(null);
  }

  return (
    <div className="space-y-5 min-w-0 w-full overflow-x-hidden">
      {error && (
        <div className="px-4 py-3 rounded-[10px] bg-[#F9EBEB] border border-[#E7CACA] text-[#C45D5D] text-[13px] flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span className="break-words min-w-0">{error}</span>
        </div>
      )}

      {/* Setup / Launch New Simulation (hidden while a mock assessment is active or its report is open) */}
      {!activeSession ? (
        <form onSubmit={handleStartSimulation} className="space-y-4 min-w-0">
          {!embedded && (
            <div className="space-y-1">
              <h2 className="text-[18px] font-semibold text-[#20313B]">Mock Interview</h2>
              <p className="text-[13px] text-[#657780]">
                Prepare for technical interviews through personalized simulations before taking official assessments.
              </p>
            </div>
          )}

          <div className="rc-panel overflow-hidden">
            {/* Compact 3-Mode Selector (only when standalone, not embedded inside UnifiedMockInterviewPanel) */}
            {!embedded && (
              <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#DCE5E9] border-b border-[#DCE5E9]">
                {INTERVIEW_MODES.map((m) => {
                  const Icon = m.icon;
                  const selected = interviewMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setInterviewMode(m.id)}
                      className={`px-5 py-3.5 text-left transition-colors relative min-w-0 ${
                        selected
                          ? 'bg-[#EAF1F4]/70'
                          : 'bg-white hover:bg-[#F7F9FA]'
                      }`}
                    >
                      {selected && (
                        <span className="absolute inset-x-0 top-0 h-[2px] bg-[#176B87]" aria-hidden="true" />
                      )}
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className={`w-4 h-4 flex-shrink-0 ${selected ? 'text-[#176B87]' : 'text-[#657780]'}`} />
                        <span className={`font-semibold text-[13px] truncate ${selected ? 'text-[#176B87]' : 'text-[#20313B]'}`}>
                          {m.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#657780] mt-1 leading-snug pl-6">{m.desc}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Configuration Area */}
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-[12px]">
                <div className="md:col-span-2">
                  <label className="rc-label">Target Role Requisition</label>
                  <select
                    value={selectedJobId}
                    onChange={(e) => setSelectedJobId(e.target.value)}
                    className="rc-input"
                    required
                  >
                    <option value="">Select job role...</option>
                    {jobOptions.map((j) => (
                      <option key={j.job_id} value={String(j.job_id)}>
                        {j.job_title} {j.department ? `(${j.department})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="rc-label">Difficulty Tier</label>
                  <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="rc-input">
                    <option value="Mixed">Mixed (Progressive)</option>
                    <option value="Basic">Basic (Foundational)</option>
                    <option value="Intermediate">Intermediate (Applied)</option>
                    <option value="Advanced">Advanced (System Design)</option>
                  </select>
                </div>

                <div>
                  <label className="rc-label">
                    {interviewMode === 'coding' ? 'Challenges' : 'Questions'}
                  </label>
                  <select
                    value={numQuestions}
                    onChange={(e) => setNumQuestions(Number(e.target.value))}
                    className="rc-input"
                  >
                    {interviewMode === 'coding' ? (
                      <>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                          <option key={n} value={n}>
                            {n} Coding Problem{n > 1 ? 's' : ''}
                          </option>
                        ))}
                      </>
                    ) : (
                      <>
                        {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                          <option key={n} value={n}>
                            {n} Questions
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>
              </div>

              {interviewMode === 'coding' && (
                <div className="space-y-1.5 pt-2 border-t border-[#DCE5E9]">
                  <label className="block text-[11px] font-medium text-[#657780]">
                    Coding Topic <span className="text-[#91A0A8]">(empty = match role &amp; mix categories)</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCodingCategories([])}
                      className={`px-2.5 py-1 rounded-[6px] text-[11px] font-medium border transition-colors ${
                        codingCategories.length === 0
                          ? 'bg-[#EAF1F4] text-[#176B87] border-[#176B87]/40'
                          : 'bg-white text-[#657780] border-[#DCE5E9] hover:text-[#20313B]'
                      }`}
                    >
                      Auto (Match Role)
                    </button>
                    {CODING_CATEGORY_OPTIONS.map((cat) => {
                      const active = codingCategories.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() =>
                            setCodingCategories((prev) =>
                              prev.includes(cat.id)
                                ? prev.filter((c) => c !== cat.id)
                                : [...prev, cat.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded-[6px] text-[11px] font-medium border transition-colors ${
                            active
                              ? 'bg-[#EAF1F4] text-[#176B87] border-[#176B87]/40'
                              : 'bg-white text-[#657780] border-[#DCE5E9] hover:text-[#20313B]'
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-[12px] text-[#657780] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useAiQuestions}
                    onChange={(e) => setUseAiQuestions(e.target.checked)}
                    className="rounded border-[#C4D2D8] accent-[#176B87]"
                  />
                  <span>
                    {interviewMode === 'coding'
                      ? 'Use AI Question Generator (self-validated, falls back to 21-problem bank)'
                      : 'Use AI Question Generator (automatically falls back offline)'}
                  </span>
                </label>

                <button type="submit" disabled={starting || !selectedJobId} className="rc-btn-primary">
                  <Play className="w-4 h-4" />
                  <span>{starting ? 'Preparing Session...' : 'Start Simulation'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      ) : (
        /* Compact Focused Session Header Bar */
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleExitToSetup}
              className="rc-btn-secondary h-8 px-2.5 text-[12px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isCompleted ? 'Back to Setup' : 'Exit Practice'}</span>
            </button>
            <div className="flex flex-wrap items-center gap-2 min-w-0 pl-1">
              <h2 className="text-[16px] font-semibold text-[#20313B] truncate">
                {activeSession.report.job_title}
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#EAF1F4] text-[#657780] border border-[#DCE5E9] text-[11px] font-medium">
                {isCompleted ? 'Practice Report' : 'Active Practice'} · {activeSession.report.difficulty}
              </span>
            </div>
          </div>

          {isCompleted && (
            <button
              type="button"
              onClick={handleExitToSetup}
              className="rc-btn-primary h-8 px-3 text-[12px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>New Practice</span>
            </button>
          )}
        </div>
      )}

      {/* Active Simulator Runner OR Completed Report */}
      {activeSession && (
        <div className="space-y-5">
          {isCompleted ? (
            <InterviewReportCard report={activeSession.report} turns={activeSession.turns} />
          ) : (
            currentTurn && (
              <div
                className={
                  isSplitMaximized
                    ? 'fixed inset-0 z-50 bg-[#F7F9FA] flex flex-col'
                    : 'rc-panel p-6 space-y-4'
                }
              >
                <div
                  className={
                    isSplitMaximized
                      ? 'flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 bg-white border-b border-[#DCE5E9] shrink-0'
                      : 'flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#DCE5E9]'
                  }
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-[6px] bg-[#20313B] text-white text-[11px] font-medium tabular-nums">
                      {activeTurnType === 'coding' ? 'Challenge' : 'Question'} {currentTurnIdx + 1} / {activeSession.turns.length}
                    </span>
                    <span className="px-2 py-0.5 rounded-[6px] bg-[#EAF1F4] text-[#176B87] border border-[#DCE5E9] text-[11px] font-medium">
                      {currentTurn.category}
                    </span>
                    <span className="px-2 py-0.5 rounded-[6px] bg-[#F7F9FA] text-[#657780] border border-[#DCE5E9] text-[11px] font-medium">
                      {currentTurn.difficulty_level}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] text-[#657780] inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {currentTurn.response_time}
                    </span>
                    {activeSession.report.answered_questions > 0 && (
                      <button
                        type="button"
                        onClick={handleFinishEarly}
                        disabled={completing}
                        className="rc-btn-secondary h-8 px-2.5 text-[11px]"
                      >
                        {completing ? 'Compiling...' : 'Finish & Generate Report'}
                      </button>
                    )}
                    {isSplitMaximized && (
                      <button
                        type="button"
                        onClick={() => setEditorMaximized(false)}
                        className="rc-btn-secondary h-8 px-2.5 text-[11px]"
                        title="Restore view (Esc)"
                      >
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>Exit Fullscreen</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Body: normal stacked layout OR full-screen split pane (Question left | Editor right) */}
                <div
                  className={
                    isSplitMaximized
                      ? 'flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden'
                      : 'space-y-4'
                  }
                >
                  {/* Question Statement */}
                  <div
                    className={
                      isSplitMaximized
                        ? 'lg:col-span-4 xl:col-span-5 h-full overflow-y-auto bg-white border-b lg:border-b-0 lg:border-r border-[#DCE5E9] p-5 space-y-4'
                        : 'p-4 rounded-[10px] bg-[#F7F9FA] border border-[#DCE5E9] space-y-2.5'
                    }
                  >
                    {isSplitMaximized && (
                      <div className="text-[11px] uppercase tracking-wider font-semibold text-[#657780]">
                        Problem Statement
                      </div>
                    )}
                    <p className="text-[14px] font-medium text-[#20313B] leading-relaxed whitespace-pre-line">
                      {currentTurn.question_text}
                    </p>

                    {activeTurnType === 'coding' && currentTurn.sample_cases?.length > 0 && (
                      <div className={isSplitMaximized ? 'space-y-2 pt-1' : 'grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1'}>
                        {currentTurn.sample_cases.map((sc, sIdx) => (
                          <div key={sIdx} className="p-2.5 rounded-[8px] bg-[#F7F9FA] border border-[#DCE5E9] text-[11px] font-mono">
                            <div className="text-[#657780]">Sample {sIdx + 1}:</div>
                            <div className="text-[#20313B] break-all">Input: {JSON.stringify(sc.input_args)}</div>
                            <div className="text-[#25836D] break-all">Expected: {JSON.stringify(sc.expected)}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    {currentTurn.expected_topics?.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[11px] text-[#657780]">Key areas:</span>
                        {currentTurn.expected_topics.map((topic, tIdx) => (
                          <span
                            key={tIdx}
                            className="rc-tag bg-white"
                          >
                            {topic}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Evaluation Banner if Current Turn Evaluated */}
                  {isTurnEvaluated ? (
                  <div className="p-4 rounded-[10px] bg-[#E8F4F0]/60 border border-[#CBE4DC] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[13px] font-semibold text-[#25836D]">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Evaluated · Score: {lastEvaluation.score}/100</span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-[#657780] tabular-nums">
                        <span>Tech: <strong className="text-[#20313B]">{lastEvaluation.technical_accuracy}%</strong></span>
                        <span>·</span>
                        <span>Clarity: <strong className="text-[#20313B]">{lastEvaluation.clarity_score}%</strong></span>
                        <span>·</span>
                        <span>Depth: <strong className="text-[#20313B]">{lastEvaluation.depth_score}%</strong></span>
                      </div>
                    </div>

                    <p className="text-[13px] text-[#20313B] leading-relaxed">{lastEvaluation.feedback}</p>

                    {lastEvaluation.missed_concepts?.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-[#8C4422] font-medium">Concepts to expand:</span>
                        {lastEvaluation.missed_concepts.map((mc, mIdx) => (
                          <span
                            key={mIdx}
                            className="rc-papaya-pill"
                          >
                            {mc}
                          </span>
                        ))}
                      </div>
                    )}

                    {lastEvaluation.follow_up_question && (
                      <div className="p-3 rounded-[8px] bg-white border border-[#DCE5E9] text-[12px] text-[#176B87]">
                        <strong>Follow-Up Probe:</strong> {lastEvaluation.follow_up_question}
                      </div>
                    )}

                    <div className="flex justify-end pt-1">
                      <button type="button" onClick={moveToNextUnanswered} className="rc-btn-primary h-8 px-4 text-[12px]">
                        Next Question
                      </button>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSubmitAnswer}
                    className={
                      isSplitMaximized
                        ? 'lg:col-span-8 xl:col-span-7 h-full flex flex-col min-h-0 p-4 gap-3 bg-[#F7F9FA] overflow-hidden'
                        : 'space-y-3'
                    }
                  >
                    {/* MODE B: MCQ OPTIONS */}
                    {activeTurnType === 'mcq' && (
                      <div className="space-y-2">
                        <label className="rc-label">
                          Select the best answer:
                        </label>
                        {(currentTurn.options || []).map((opt) => {
                          const isChosen = selectedOption === opt.id;
                          return (
                            <label
                              key={opt.id}
                              className={`flex items-start gap-3 p-3.5 rounded-[8px] border cursor-pointer transition-colors text-[13px] ${
                                isChosen
                                  ? 'bg-[#EAF1F4] border-[#176B87] text-[#20313B]'
                                  : 'bg-white hover:bg-[#F7F9FA] border-[#DCE5E9] text-[#20313B]'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`mcq-${currentTurn.turn_id}`}
                                value={opt.id}
                                checked={isChosen}
                                onChange={() => setSelectedOption(opt.id)}
                                className="mt-0.5 accent-[#176B87]"
                              />
                              <span>
                                <strong className="mr-1.5">{opt.id}.</strong>
                                {opt.text}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {/* MODE C: MULTI-LANGUAGE CODEMIRROR 6 LIVE CODE EDITOR */}
                    {activeTurnType === 'coding' && (
                      <div className={isSplitMaximized ? 'flex-1 flex flex-col min-h-0 gap-2.5' : 'space-y-3'}>
                        {!isSplitMaximized && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="text-[12px] font-semibold text-[#20313B] flex items-center gap-1.5">
                              <Code2 className="w-4 h-4 text-[#176B87]" />
                              <span>Live Code Editor</span>
                            </label>
                            <span className="text-[11px] text-[#657780]">
                              Choose Python, C, C++, or Java from the dropdown — drafts are saved per language
                            </span>
                          </div>
                        )}

                        <CodeEditor
                          value={codeDraft}
                          onChange={(val) => {
                            setCodeDraft(val);
                            setCodeDraftsByLang((prev) => ({ ...prev, [codeLang]: val }));
                          }}
                          language={codeLang}
                          onLanguageChange={handleCodeLangChange}
                          onReset={handleResetCode}
                          onRun={handleRunSampleTests}
                          isMaximized={isSplitMaximized}
                          onToggleMaximize={() => setEditorMaximized((v) => !v)}
                          fillHeight={isSplitMaximized}
                          height="340px"
                        />

                        {codeTestResult && (
                          <div
                            className={`p-3.5 rounded-[10px] bg-white border border-[#DCE5E9] space-y-2 text-[12px] ${
                              isSplitMaximized ? 'max-h-[32%] overflow-y-auto shrink-0' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between font-semibold">
                              <span className="flex items-center gap-1.5 text-[#20313B]">
                                <Terminal className="w-4 h-4 text-[#176B87]" />
                                <span>Test Runner Output</span>
                                {codeTestResult.language && (
                                  <span className="px-1.5 py-0.5 rounded-[4px] bg-[#EAF1F4] text-[#176B87] text-[10px] font-mono uppercase">
                                    {codeTestResult.language}
                                  </span>
                                )}
                              </span>
                              <span
                                className={
                                  codeTestResult.passed_count === codeTestResult.total_count && !codeTestResult.syntax_error && !codeTestResult.security_error
                                    ? 'text-[#25836D]'
                                    : 'text-[#B77932]'
                                }
                              >
                                {codeTestResult.passed_count}/{codeTestResult.total_count} Passed
                              </span>
                            </div>

                            {(codeTestResult.syntax_error || codeTestResult.security_error) && (
                              <pre className="p-2.5 rounded-[6px] bg-[#F9EBEB] border border-[#E7CACA] text-[#C45D5D] font-mono text-[11px] whitespace-pre-wrap overflow-x-auto">
                                {codeTestResult.security_error || codeTestResult.syntax_error}
                              </pre>
                            )}

                            {codeTestResult.results?.length > 0 && (
                              <div className="space-y-1.5">
                                {codeTestResult.results.map((r) => (
                                  <div
                                    key={r.case}
                                    className={`p-2 rounded-[6px] border font-mono text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                                      r.passed
                                        ? 'bg-[#E8F4F0]/60 border-[#CBE4DC] text-[#25836D]'
                                        : 'bg-[#F9EBEB]/60 border-[#E7CACA] text-[#C45D5D]'
                                    }`}
                                  >
                                    <span>
                                      Case #{r.case}: {r.passed ? 'PASS' : 'FAIL'} — Expected {JSON.stringify(r.expected)} | Got{' '}
                                      {r.error ? r.error : JSON.stringify(r.actual)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* MODE A: CONVERSATIONAL TEXT / MIC RESPONSE */}
                    {activeTurnType === 'conversational' && (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-[12px] font-semibold text-[#20313B]">
                            Your Structured Response
                          </label>
                          {speechSupported && (
                            <div className="flex items-center gap-2">
                              <select
                                value={speechLang}
                                onChange={(e) => setSpeechLang(e.target.value)}
                                disabled={isListening}
                                className="rc-input h-7 w-auto px-2 text-[11px]"
                                title="Dictation accent / locale"
                              >
                                <option value="en-IN">en-IN</option>
                                <option value="en-US">en-US</option>
                                <option value="en-GB">en-GB</option>
                                <option value="en-AU">en-AU</option>
                              </select>
                              <button
                                type="button"
                                onClick={toggleVoiceDictation}
                                className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-[6px] text-[11px] font-medium border transition-colors ${
                                  isListening
                                    ? 'bg-[#F9EBEB] text-[#C45D5D] border-[#E7CACA]'
                                    : 'bg-white text-[#20313B] border-[#DCE5E9] hover:bg-[#F7F9FA]'
                                }`}
                              >
                                {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-[#176B87]" />}
                                <span>{isListening ? 'Stop Dictation' : 'Voice Dictate'}</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {stt.error && (
                          <div className="p-2.5 rounded-[6px] bg-[#FBF1E4] border border-[#EDD8BC] text-[#B77932] text-[11px]">
                            {stt.error}
                          </div>
                        )}

                        {isListening && stt.interimText && (
                          <div className="px-3 py-2 rounded-[6px] bg-[#EAF1F4]/60 border border-dashed border-[#2C829C] text-[11px] text-[#176B87] italic">
                            Listening: {stt.interimText}
                          </div>
                        )}

                        <textarea
                          rows={5}
                          required
                          placeholder="Explain your technical architecture, implementation trade-offs, tools used, and measurable outcomes (STAR format)..."
                          value={answerText}
                          onChange={(e) => setAnswerText(e.target.value)}
                          className="rc-textarea"
                        />
                      </div>
                    )}

                    {/* Navigation Pills & Submit Buttons */}
                    <div
                      className={`flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DCE5E9] ${
                        isSplitMaximized ? 'shrink-0' : ''
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        {activeSession.turns.map((t, idx) => (
                          <button
                            key={t.turn_id}
                            type="button"
                            onClick={() => {
                              setCurrentTurnIdx(idx);
                              setLastEvaluation(t.candidate_answer ? t : null);
                            }}
                            className={`w-7 h-7 rounded-[6px] text-[11px] font-medium border transition-colors ${
                              idx === currentTurnIdx
                                ? 'bg-[#176B87] text-white border-[#176B87]'
                                : t.candidate_answer
                                ? 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]'
                                : 'bg-white text-[#657780] border-[#DCE5E9]'
                            }`}
                          >
                            {idx + 1}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        {activeTurnType === 'coding' && (
                          <button
                            type="button"
                            onClick={handleRunSampleTests}
                            disabled={runningTests || !codeDraft.trim()}
                            className="rc-btn-secondary"
                          >
                            <Terminal className="w-4 h-4 text-[#176B87]" />
                            <span>{runningTests ? 'Running Tests...' : 'Run Sample Tests'}</span>
                          </button>
                        )}

                        <button
                          type="submit"
                          disabled={
                            submitting ||
                            (activeTurnType === 'mcq' && !selectedOption) ||
                            (activeTurnType === 'coding' && !codeDraft.trim()) ||
                            (activeTurnType === 'conversational' && !answerText.trim())
                          }
                          className="rc-btn-primary"
                        >
                          <Send className="w-4 h-4" />
                          <span>
                            {submitting
                              ? 'Evaluating...'
                              : activeTurnType === 'coding'
                              ? 'Submit Code Solution'
                              : activeTurnType === 'mcq'
                              ? 'Submit Choice'
                              : 'Submit Answer'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* Past Interview Reports & Sessions History (hidden during active mock to keep focus) */}
      {sessions.length > 0 && (!activeSession || isCompleted) && (
        <div className="rc-panel overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE5E9] flex items-center gap-2">
            <Award className="w-4 h-4 text-[#176B87]" />
            <h3 className="text-[14px] font-semibold text-[#20313B]">
              Previous Practice Sessions ({sessions.length})
            </h3>
          </div>
          <div className="overflow-x-auto rc-scroll">
            <table className="rc-table text-[12px]">
              <thead>
                <tr>
                  <th>Job Role</th>
                  <th>Format</th>
                  <th>Difficulty</th>
                  <th>Progress</th>
                  <th>Status / Score</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.session_id}>
                    <td className="font-semibold text-[#20313B]">{s.job_title}</td>
                    <td>
                      <span className="rc-tag uppercase text-[10px]">
                        {s.interview_mode || 'conversational'}
                      </span>
                    </td>
                    <td className="text-[#657780]">{s.difficulty}</td>
                    <td className="text-[#657780] tabular-nums">{s.answered_questions}/{s.total_questions} answered</td>
                    <td className="tabular-nums">
                      {s.status === 'completed' ? (
                        <span className="font-semibold text-[#176B87]">
                          {s.overall_score}/100 <span className="text-[#657780] font-normal">({s.readiness_level})</span>
                        </span>
                      ) : (
                        <span className="text-[#B77932] font-medium">In Progress</span>
                      )}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => handleResumeOrView(s.session_id)}
                        className="inline-flex items-center gap-1 text-[#176B87] font-medium hover:text-[#10566F] hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{s.status === 'completed' ? 'View Report' : 'Resume'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
