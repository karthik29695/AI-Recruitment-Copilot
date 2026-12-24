import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Send,
  Mic,
  MicOff,
  CheckCircle2,
  AlertCircle,
  Clock,
  Sparkles,
  Award,
  RotateCcw,
  Eye,
  MessageSquare,
  ListChecks,
  Code2,
  Terminal,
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
    label: 'Live Python Coding',
    desc: 'Write code & run automated unit test cases',
    icon: Code2,
  },
];

/**
 * Interactive 3-Mode AI Interview Simulator for Candidates:
 * - Mode 1: Conversational Q&A (text or optional Web Speech dictation)
 * - Mode 2: Role-specific MCQs with instant answer grading & explanation
 * - Mode 3: Interactive Python Coding Challenge with sandboxed test runner
 */
export default function InterviewSimulatorPanel({
  jobs = [],
  applications = [],
  preselectedJobId = null,
  onInterviewCompleted = null,
}) {
  const [selectedJobId, setSelectedJobId] = useState('');
  const [interviewMode, setInterviewMode] = useState('conversational');
  const [difficulty, setDifficulty] = useState('Mixed');
  const [numQuestions, setNumQuestions] = useState(5);
  const [useAiQuestions, setUseAiQuestions] = useState(true);

  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null); // { report, turns }
  const [currentTurnIdx, setCurrentTurnIdx] = useState(0);
  const [answerText, setAnswerText] = useState('');
  const [selectedOption, setSelectedOption] = useState('');
  const [codeDraft, setCodeDraft] = useState('');
  const [codeTestResult, setCodeTestResult] = useState(null);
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

  // Adjust sensible question count when switching between Q&A/MCQ vs Coding
  useEffect(() => {
    if (interviewMode === 'coding' && numQuestions > 3) {
      setNumQuestions(2);
    } else if (interviewMode !== 'coding' && numQuestions < 3) {
      setNumQuestions(5);
    }
  }, [interviewMode, numQuestions]);

  // Sync starter code / draft when switching active turn
  useEffect(() => {
    stt.reset();
    const turn = activeSession?.turns?.[currentTurnIdx];
    if (!turn) return;
    setCodeTestResult(turn.execution_result || null);
    if (turn.question_type === 'coding') {
      setCodeDraft(turn.candidate_answer || turn.starter_code || '');
    } else if (turn.question_type === 'mcq') {
      setSelectedOption(turn.candidate_answer || '');
    } else {
      setAnswerText(turn.candidate_answer || '');
    }
  }, [activeSession?.report?.session_id, currentTurnIdx]);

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
        num_questions: Number(numQuestions),
        use_llm: interviewMode === 'coding' ? false : useAiQuestions,
      });
      setActiveSession(detail);
      setCurrentTurnIdx(0);
      const firstTurn = detail.turns?.[0];
      if (firstTurn?.question_type === 'coding') {
        setCodeDraft(firstTurn.starter_code || '');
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
        setCodeDraft(targetTurn.candidate_answer || targetTurn.starter_code || '');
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

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-[10px] bg-red-50 border border-red-200 text-[#DC2626] text-[13px] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Setup / Launch New Simulation */}
      <form onSubmit={handleStartSimulation} className="rc-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-[#475569] border border-[#CBD5E1] text-[11px] font-semibold mb-1.5">
              <span>Private Practice Mode — Visible Only to You (Does Not Affect Hiring Status)</span>
            </div>
            <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#2563EB]" />
              <span>AI Mock Interview Studio — Choose Practice Format</span>
            </h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Practice role-specific Open-Ended Q&amp;A, Multiple Choice Questions (MCQs), or Live Python Coding Challenges freely before taking Official Assessments.
            </p>
          </div>
          {activeSession && (
            <button
              type="button"
              onClick={() => {
                setActiveSession(null);
                setLastEvaluation(null);
                setCodeTestResult(null);
              }}
              className="rc-btn-secondary h-8 px-3 text-[12px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>New Setup</span>
            </button>
          )}
        </div>

        {/* 3 Mode Selection Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {INTERVIEW_MODES.map((m) => {
            const Icon = m.icon;
            const selected = interviewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setInterviewMode(m.id)}
                className={`p-3.5 rounded-[10px] border text-left transition-all ${
                  selected
                    ? 'bg-[#EFF6FF] border-[#2563EB] ring-2 ring-blue-500/10'
                    : 'bg-[#F8FAFC] hover:bg-white border-[#E2E8F0]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <div
                    className={`w-7 h-7 rounded-[7px] flex items-center justify-center ${
                      selected ? 'bg-[#2563EB] text-white' : 'bg-white border border-[#E2E8F0] text-[#475569]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-semibold text-[13px] text-[#111827]">{m.label}</span>
                </div>
                <p className="text-[11px] text-[#64748B] mt-1.5 leading-snug">{m.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-[12px]">
          <div className="md:col-span-2">
            <label className="block font-semibold text-[#111827] mb-1">Target Role Requisition</label>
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
            <label className="block font-semibold text-[#111827] mb-1">Difficulty Tier</label>
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="rc-input">
              <option value="Mixed">Mixed (Progressive)</option>
              <option value="Basic">Basic (Foundational)</option>
              <option value="Intermediate">Intermediate (Applied)</option>
              <option value="Advanced">Advanced (System Design)</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#111827] mb-1">
              {interviewMode === 'coding' ? 'Challenges' : 'Questions'}
            </label>
            <select
              value={numQuestions}
              onChange={(e) => setNumQuestions(Number(e.target.value))}
              className="rc-input"
            >
              {interviewMode === 'coding' ? (
                <>
                  <option value={1}>1 Coding Problem</option>
                  <option value={2}>2 Coding Problems</option>
                  <option value={3}>3 Coding Problems</option>
                </>
              ) : (
                <>
                  <option value={3}>3 Questions (Quick)</option>
                  <option value={4}>4 Questions (Standard)</option>
                  <option value={5}>5 Questions (Comprehensive)</option>
                </>
              )}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {interviewMode !== 'coding' ? (
            <label className="flex items-center gap-2 text-[12px] text-[#475569] cursor-pointer">
              <input
                type="checkbox"
                checked={useAiQuestions}
                onChange={(e) => setUseAiQuestions(e.target.checked)}
                className="rounded border-[#CBD5E1]"
              />
              <span>Use AI Question Generator (automatically falls back offline)</span>
            </label>
          ) : (
            <span className="text-[12px] text-[#64748B]">
              Sandboxed Python 3 execution • Automated visible + hidden test grading
            </span>
          )}

          <button type="submit" disabled={starting || !selectedJobId} className="rc-btn-primary">
            <Play className="w-4 h-4" />
            <span>{starting ? 'Preparing Session...' : 'Start Simulation'}</span>
          </button>
        </div>
      </form>

      {/* Active Simulator Runner OR Completed Report */}
      {activeSession && (
        <div className="space-y-5">
          {isCompleted ? (
            <InterviewReportCard report={activeSession.report} turns={activeSession.turns} />
          ) : (
            currentTurn && (
              <div className="rc-panel p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-[6px] bg-[#111827] text-white text-[11px] font-semibold tabular-nums">
                      {activeTurnType === 'coding' ? 'Challenge' : 'Question'} {currentTurnIdx + 1} / {activeSession.turns.length}
                    </span>
                    <span className="px-2 py-0.5 rounded-[6px] bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200 text-[11px] font-medium">
                      {currentTurn.category}
                    </span>
                    <span className="px-2 py-0.5 rounded-[6px] bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0] text-[11px] font-medium">
                      {currentTurn.difficulty_level}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {currentTurn.response_time}
                    </span>
                    {activeSession.report.answered_questions > 0 && (
                      <button
                        type="button"
                        onClick={handleFinishEarly}
                        disabled={completing}
                        className="rc-btn-secondary h-7 px-2.5 text-[11px]"
                      >
                        {completing ? 'Compiling...' : 'Finish & Generate Report'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Question Statement */}
                <div className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                  <p className="text-[14px] font-semibold text-[#111827] leading-relaxed whitespace-pre-line">
                    {currentTurn.question_text}
                  </p>

                  {activeTurnType === 'coding' && currentTurn.sample_cases?.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {currentTurn.sample_cases.map((sc, sIdx) => (
                        <div key={sIdx} className="p-2.5 rounded-[8px] bg-white border border-[#E2E8F0] text-[11px] font-mono">
                          <div className="text-[#64748B]">Sample {sIdx + 1}:</div>
                          <div className="text-[#111827]">Input: {JSON.stringify(sc.input_args)}</div>
                          <div className="text-[#059669]">Expected: {JSON.stringify(sc.expected)}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {currentTurn.expected_topics?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-[#64748B]">Key areas:</span>
                      {currentTurn.expected_topics.map((topic, tIdx) => (
                        <span
                          key={tIdx}
                          className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] text-[11px] text-[#475569]"
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Evaluation Banner if Current Turn Evaluated */}
                {lastEvaluation && lastEvaluation.turn_id === currentTurn.turn_id ? (
                  <div className="p-4 rounded-[10px] bg-emerald-50/50 border border-emerald-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[13px] font-semibold text-[#059669]">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Evaluated • Score: {lastEvaluation.score}/100</span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-[#475569]">
                        <span>Tech: <strong>{lastEvaluation.technical_accuracy}%</strong></span>
                        <span>•</span>
                        <span>Clarity: <strong>{lastEvaluation.clarity_score}%</strong></span>
                        <span>•</span>
                        <span>Depth: <strong>{lastEvaluation.depth_score}%</strong></span>
                      </div>
                    </div>

                    <p className="text-[13px] text-[#111827] leading-relaxed">{lastEvaluation.feedback}</p>

                    {lastEvaluation.missed_concepts?.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-[#D97706] font-semibold">Concepts to expand:</span>
                        {lastEvaluation.missed_concepts.map((mc, mIdx) => (
                          <span
                            key={mIdx}
                            className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[#D97706]"
                          >
                            {mc}
                          </span>
                        ))}
                      </div>
                    )}

                    {lastEvaluation.follow_up_question && (
                      <div className="p-2.5 rounded-[8px] bg-white border border-blue-200 text-[12px] text-[#1D4ED8]">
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
                  <form onSubmit={handleSubmitAnswer} className="space-y-3">
                    {/* MODE B: MCQ OPTIONS */}
                    {activeTurnType === 'mcq' && (
                      <div className="space-y-2.5">
                        <label className="block text-[12px] font-semibold text-[#111827]">
                          Select the best answer:
                        </label>
                        {(currentTurn.options || []).map((opt) => {
                          const isChosen = selectedOption === opt.id;
                          return (
                            <label
                              key={opt.id}
                              className={`flex items-start gap-3 p-3.5 rounded-[10px] border cursor-pointer transition-all text-[13px] ${
                                isChosen
                                  ? 'bg-[#EFF6FF] border-[#2563EB] text-[#111827]'
                                  : 'bg-white hover:bg-[#F8FAFC] border-[#E2E8F0] text-[#334155]'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`mcq-${currentTurn.turn_id}`}
                                value={opt.id}
                                checked={isChosen}
                                onChange={() => setSelectedOption(opt.id)}
                                className="mt-0.5"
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

                    {/* MODE C: PYTHON LIVE CODE EDITOR */}
                    {activeTurnType === 'coding' && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[12px] font-semibold text-[#111827] flex items-center gap-1.5">
                            <Code2 className="w-4 h-4 text-[#2563EB]" />
                            <span>Python 3 Solution Editor</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setCodeDraft(currentTurn.starter_code || '')}
                            className="text-[11px] text-[#64748B] hover:text-[#111827]"
                          >
                            Reset Starter Code
                          </button>
                        </div>

                        <textarea
                          rows={10}
                          required
                          spellCheck={false}
                          value={codeDraft}
                          onChange={(e) => setCodeDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Tab') {
                              e.preventDefault();
                              const start = e.target.selectionStart;
                              const end = e.target.selectionEnd;
                              const updated = codeDraft.slice(0, start) + '    ' + codeDraft.slice(end);
                              setCodeDraft(updated);
                              requestAnimationFrame(() => {
                                e.target.selectionStart = e.target.selectionEnd = start + 4;
                              });
                            }
                          }}
                          className="w-full p-3.5 rounded-[10px] border border-[#CBD5E1] bg-[#0F172A] text-[#F8FAFC] font-mono text-[12px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                        />

                        {codeTestResult && (
                          <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-[12px]">
                            <div className="flex items-center justify-between font-semibold">
                              <span className="flex items-center gap-1.5 text-[#111827]">
                                <Terminal className="w-4 h-4 text-[#2563EB]" />
                                <span>Test Runner Output</span>
                              </span>
                              <span
                                className={
                                  codeTestResult.passed_count === codeTestResult.total_count && !codeTestResult.syntax_error
                                    ? 'text-[#059669]'
                                    : 'text-[#D97706]'
                                }
                              >
                                {codeTestResult.passed_count}/{codeTestResult.total_count} Passed
                              </span>
                            </div>

                            {(codeTestResult.syntax_error || codeTestResult.security_error) && (
                              <div className="p-2.5 rounded bg-red-50 border border-red-200 text-[#DC2626] font-mono text-[11px]">
                                {codeTestResult.security_error || codeTestResult.syntax_error}
                              </div>
                            )}

                            {codeTestResult.results?.length > 0 && (
                              <div className="space-y-1.5">
                                {codeTestResult.results.map((r) => (
                                  <div
                                    key={r.case}
                                    className={`p-2 rounded border font-mono text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                                      r.passed
                                        ? 'bg-emerald-50/50 border-emerald-200 text-[#059669]'
                                        : 'bg-red-50/50 border-red-200 text-[#DC2626]'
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
                          <label className="text-[12px] font-semibold text-[#111827]">
                            Your Structured Response
                          </label>
                          {speechSupported && (
                            <div className="flex items-center gap-2">
                              <select
                                value={speechLang}
                                onChange={(e) => setSpeechLang(e.target.value)}
                                disabled={isListening}
                                className="h-7 px-2 rounded-[6px] border border-[#E2E8F0] bg-white text-[11px] text-[#334155]"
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
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[11px] font-medium border transition-colors ${
                                  isListening
                                    ? 'bg-rose-50 text-[#DC2626] border-rose-200'
                                    : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                                }`}
                              >
                                {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-[#2563EB]" />}
                                <span>{isListening ? 'Stop Dictation' : 'Voice Dictate'}</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {stt.error && (
                          <div className="p-2 rounded-[6px] bg-amber-50 border border-amber-200 text-[#D97706] text-[11px]">
                            {stt.error}
                          </div>
                        )}

                        {isListening && stt.interimText && (
                          <div className="px-2.5 py-1.5 rounded-[6px] bg-blue-50/50 border border-dashed border-blue-300 text-[11px] text-[#1D4ED8] italic">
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
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-1.5">
                        {activeSession.turns.map((t, idx) => (
                          <button
                            key={t.turn_id}
                            type="button"
                            onClick={() => {
                              setCurrentTurnIdx(idx);
                              setLastEvaluation(t.candidate_answer ? t : null);
                            }}
                            className={`w-7 h-7 rounded-[6px] text-[11px] font-semibold border transition-colors ${
                              idx === currentTurnIdx
                                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                : t.candidate_answer
                                ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                                : 'bg-white text-[#64748B] border-[#E2E8F0]'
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
                            <Terminal className="w-4 h-4 text-[#2563EB]" />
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
            )
          )}
        </div>
      )}

      {/* Past Interview Reports & Sessions History */}
      {sessions.length > 0 && (
        <div className="rc-panel p-5 space-y-3">
          <h3 className="text-[14px] font-semibold text-[#111827] flex items-center gap-2 pb-2.5 border-b border-[#E2E8F0]">
            <Award className="w-4 h-4 text-[#2563EB]" />
            <span>Your Simulation Sessions & Reports ({sessions.length})</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {sessions.map((s) => (
              <div
                key={s.session_id}
                className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-[13px] text-[#111827]">{s.job_title}</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">
                    {(s.interview_mode || 'conversational').toUpperCase()} • {s.difficulty} • {s.answered_questions}/{s.total_questions} answered •{' '}
                    {s.status === 'completed' ? `${s.overall_score}/100 (${s.readiness_level})` : 'In Progress'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleResumeOrView(s.session_id)}
                  className="rc-btn-secondary h-7 px-2.5 text-[11px] flex-shrink-0"
                >
                  <Eye className="w-3 h-3 text-[#2563EB]" />
                  <span>{s.status === 'completed' ? 'View Report' : 'Resume'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
