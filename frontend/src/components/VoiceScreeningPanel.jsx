import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  Play,
  Send,
  Clock,
  CheckCircle2,
  AlertCircle,
  Gauge,
  RotateCcw,
  Eye,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';
import {
  startVoiceScreeningApi,
  listVoiceScreeningsApi,
  getVoiceScreeningApi,
  submitVoiceTurnApi,
  uploadVoiceAudioApi,
  transcribeVoiceAudioApi,
  completeVoiceScreeningApi,
} from '../api/voice';
import useSpeechToText, { detectDefaultSpeechLang } from '../hooks/useSpeechToText';
import VoiceScreeningReportCard from './VoiceScreeningReportCard';

/**
 * Dedicated AI Voice Screening Studio (Milestone 4):
 * Candidate -> Speech Input -> Speech-to-Text -> LLM Evaluation
 * (1. Technical Knowledge, 2. Communication Skill, 3. Confidence)
 * -> Score Generation (+ WPM & Filler Word Telemetry) -> Feedback
 */
export default function VoiceScreeningPanel({
  jobs = [],
  applications = [],
  preselectedJobId = null,
  embedded = false,
  onActiveSessionChange = null,
  onScreeningCompleted = null,
}) {
  const [selectedJobId, setSelectedJobId] = useState('');
  const [difficulty, setDifficulty] = useState('Mixed');
  const [numQuestions, setNumQuestions] = useState(3);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [speechLang, setSpeechLang] = useState(() => detectDefaultSpeechLang());
  const [aiRefineStt, setAiRefineStt] = useState(true);
  const [useLlm, setUseLlm] = useState(true);

  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null); // { report, turns }
  const [currentIdx, setCurrentIdx] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [lastTurnResult, setLastTurnResult] = useState(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [refining, setRefining] = useState(false);
  const [transcriptEngine, setTranscriptEngine] = useState('');
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState(null);

  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const timerRef = useRef(null);
  const shouldRefineOnStopRef = useRef(false);
  const refineGenRef = useRef(0);
  const aiRefineRef = useRef(aiRefineStt);
  const activeSessionRef = useRef(activeSession);
  const currentIdxRef = useRef(currentIdx);

  const stt = useSpeechToText({
    lang: speechLang,
    onTranscriptChange: (mergedFinal) => {
      setTranscript(mergedFinal);
    },
  });
  const sttSupported = stt.supported;
  const ttsSupported =
    typeof window !== 'undefined' && Boolean(window.speechSynthesis);

  useEffect(() => {
    aiRefineRef.current = aiRefineStt;
  }, [aiRefineStt]);

  useEffect(() => {
    activeSessionRef.current = activeSession;
  }, [activeSession]);

  useEffect(() => {
    currentIdxRef.current = currentIdx;
  }, [currentIdx]);

  useEffect(() => {
    if (onActiveSessionChange) {
      onActiveSessionChange(Boolean(activeSession));
    }
  }, [activeSession, onActiveSessionChange]);

  useEffect(() => {
    loadSessions();
    return () => {
      stopAllAudio();
    };
  }, []);

  useEffect(() => {
    if (preselectedJobId) {
      setSelectedJobId(String(preselectedJobId));
    } else if (!selectedJobId) {
      if (applications.length > 0) setSelectedJobId(String(applications[0].job_id));
      else if (jobs.length > 0) setSelectedJobId(String(jobs[0].job_id));
    }
  }, [preselectedJobId, applications, jobs, selectedJobId]);

  useEffect(() => {
    const turn = activeSession?.turns?.[currentIdx];
    if (!turn) return;
    stopAllAudio(false);
    setTranscript(turn.transcript_text || '');
    setElapsedSeconds(Math.round(turn.duration_seconds || 0));
    setRecordedBlob(null);
    setTranscriptEngine('');
    if (autoSpeak && !turn.transcript_text && activeSession?.report?.status !== 'completed') {
      speakQuestion(turn.question_text);
    }
  }, [activeSession?.report?.screening_id, currentIdx]);

  function releaseMediaStream() {
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      } catch {}
      mediaStreamRef.current = null;
    }
  }

  function stopAllAudio(allowRefine = false) {
    refineGenRef.current += 1;
    shouldRefineOnStopRef.current = allowRefine;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stt.reset();
    try {
      const mr = mediaRecorderRef.current;
      mediaRecorderRef.current = null;
      if (mr && mr.state !== 'inactive') {
        mr.onstop = null;
        mr.ondataavailable = null;
        mr.stop();
      }
    } catch {}
    releaseMediaStream();
    try {
      window.speechSynthesis?.cancel();
    } catch {}
    setRefining(false);
    setIsRecording(false);
  }

  function speakQuestion(text) {
    if (!ttsSupported || !text) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = speechRate;
      utter.lang = speechLang || 'en-IN';
      window.speechSynthesis.speak(utter);
    } catch {}
  }

  async function runGeminiTranscribe(blob, gen) {
    if (!blob || blob.size < 800) return;
    setRefining(true);
    try {
      const sess = activeSessionRef.current;
      const turn = sess?.turns?.[currentIdxRef.current];
      const hintParts = [
        sess?.report?.job_title || '',
        ...(Array.isArray(turn?.expected_topics) ? turn.expected_topics : []),
      ].filter(Boolean);
      const res = await transcribeVoiceAudioApi(blob, hintParts.join(', '), 'response.webm');
      if (refineGenRef.current !== gen) return;
      if (res && !res.fallback_needed && res.transcript && res.transcript.trim()) {
        setTranscript(res.transcript.trim());
        setTranscriptEngine(res.engine || 'google_gemini');
      }
    } catch {
      // Keep the cleaned-up live Web Speech transcript silently on fallback
    } finally {
      if (refineGenRef.current === gen) {
        setRefining(false);
      }
    }
  }

  async function loadSessions() {
    try {
      const list = await listVoiceScreeningsApi();
      setSessions(list || []);
    } catch (err) {
      console.warn('Could not load voice screenings:', err);
    }
  }

  async function handleStartSession(e) {
    e.preventDefault();
    if (!selectedJobId) {
      setError('Select a target job role to start voice screening.');
      return;
    }
    stopAllAudio();
    setStarting(true);
    setError(null);
    setLastTurnResult(null);
    try {
      const detail = await startVoiceScreeningApi({
        job_id: Number(selectedJobId),
        difficulty,
        num_questions: Number(numQuestions),
      });
      setActiveSession(detail);
      setCurrentIdx(0);
      setTranscript('');
      setElapsedSeconds(0);
      await loadSessions();
    } catch (err) {
      setError(err.message || 'Could not start voice screening session.');
    } finally {
      setStarting(false);
    }
  }

  async function handleOpenSession(screeningId) {
    stopAllAudio();
    setError(null);
    setLastTurnResult(null);
    try {
      const detail = await getVoiceScreeningApi(screeningId);
      setActiveSession(detail);
      const firstOpen = (detail.turns || []).findIndex((t) => !t.transcript_text);
      setCurrentIdx(firstOpen >= 0 ? firstOpen : 0);
    } catch (err) {
      setError(err.message || 'Could not load voice screening session.');
    }
  }

  async function handleStartSpeaking() {
    setError(null);
    setTranscriptEngine('');
    setRecordedBlob(null);
    setRefining(false);
    refineGenRef.current += 1;
    shouldRefineOnStopRef.current = false;
    audioChunksRef.current = [];

    // Ensure any previous recorder/stream is fully released before starting again
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.stop();
      }
    } catch {}
    mediaRecorderRef.current = null;
    releaseMediaStream();

    // Stop AI TTS voice before listening
    try {
      window.speechSynthesis?.cancel();
    } catch {}

    // 1. Start live browser SpeechRecognition FIRST so opening words are never dropped
    if (sttSupported) {
      stt.start(transcript);
    }

    setIsRecording(true);
    setElapsedSeconds(0);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);

    // 2. Attach MediaRecorder cleanly for recruiter playback + Gemini verbatim STT refinement
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        // Guard against user pressing Stop/Clear before getUserMedia resolved
        if (!timerRef.current) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        mediaStreamRef.current = stream;
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
        const mr = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        mr.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        mr.onstop = () => {
          const chunks = audioChunksRef.current;
          audioChunksRef.current = [];
          const finalType = mr.mimeType || 'audio/webm';
          releaseMediaStream();
          mediaRecorderRef.current = null;
          if (chunks.length > 0) {
            const blob = new Blob(chunks, { type: finalType });
            setRecordedBlob(blob);
            if (shouldRefineOnStopRef.current && aiRefineRef.current) {
              const gen = refineGenRef.current;
              runGeminiTranscribe(blob, gen);
            }
          }
        };
        mr.start(250);
        mediaRecorderRef.current = mr;
      } catch {
        // Proceed gracefully with Web Speech STT / manual fallback if MediaRecorder unavailable
      }
    }
  }

  function handleStopSpeaking() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const gen = ++refineGenRef.current;
    shouldRefineOnStopRef.current = true;
    const finalLocal = stt.stop();
    if (finalLocal) {
      setTranscript(finalLocal);
      setTranscriptEngine('browser_stt');
    }
    setIsRecording(false);

    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') {
      try {
        mr.stop();
      } catch {
        releaseMediaStream();
        mediaRecorderRef.current = null;
      }
    } else {
      releaseMediaStream();
      mediaRecorderRef.current = null;
      if (recordedBlob && aiRefineRef.current && gen === refineGenRef.current) {
        runGeminiTranscribe(recordedBlob, gen);
      }
    }
  }

  function handleClearAnswer() {
    stopAllAudio(false);
    setTranscript('');
    setElapsedSeconds(0);
    setRecordedBlob(null);
    setTranscriptEngine('');
    setLastTurnResult(null);
    setError(null);
    stt.setError(null);
  }

  async function handleSubmitTurn(e) {
    e.preventDefault();
    if (!activeSession || !transcript.trim()) return;
    if (isRecording) handleStopSpeaking();

    const turn = activeSession.turns?.[currentIdx];
    if (!turn) return;
    setSubmitting(true);
    setError(null);
    try {
      if (recordedBlob) {
        try {
          await uploadVoiceAudioApi(activeSession.report.screening_id, turn.turn_id, recordedBlob, 'response.webm');
        } catch {
          // Non-fatal: still evaluate transcript even if audio clip upload fails
        }
      }

      const res = await submitVoiceTurnApi(activeSession.report.screening_id, turn.turn_id, {
        transcript_text: transcript.trim(),
        duration_seconds: Math.max(elapsedSeconds, 1),
        use_llm: useLlm,
      });

      setLastTurnResult(res.turn);
      const updatedTurns = activeSession.turns.map((t) =>
        t.turn_id === res.turn.turn_id ? res.turn : t
      );
      setActiveSession({
        report: res.report || {
          ...activeSession.report,
          answered_questions: updatedTurns.filter((t) => t.transcript_text).length,
        },
        turns: updatedTurns,
      });
      await loadSessions();
      if (res.session_completed && onScreeningCompleted) {
        await onScreeningCompleted();
      }
    } catch (err) {
      setError(err.message || 'Voice answer evaluation failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFinishEarly() {
    if (!activeSession) return;
    stopAllAudio();
    setCompleting(true);
    setError(null);
    try {
      const detail = await completeVoiceScreeningApi(activeSession.report.screening_id);
      setActiveSession(detail);
      await loadSessions();
      if (onScreeningCompleted) await onScreeningCompleted();
    } catch (err) {
      setError(err.message || 'Could not finalize voice screening.');
    } finally {
      setCompleting(false);
    }
  }

  const wordCount = transcript.trim() ? transcript.trim().split(/\s+/).length : 0;
  const estWpm = elapsedSeconds > 2 && wordCount > 0 ? Math.round((wordCount / elapsedSeconds) * 60) : 0;
  const activeTurn = activeSession?.turns?.[currentIdx];
  const isCompleted = activeSession?.report?.status === 'completed';

  function handleExitToSetup() {
    stopAllAudio(false);
    setActiveSession(null);
    setLastTurnResult(null);
    setTranscript('');
    setElapsedSeconds(0);
    setRecordedBlob(null);
  }

  return (
    <div className="space-y-5 min-w-0 w-full overflow-x-hidden">
      {/* Standalone Header (hidden when embedded inside UnifiedMockInterviewPanel or while session is open) */}
      {!embedded && !activeSession && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-[18px] font-semibold text-[#20313B]">Voice Interview</h2>
            <p className="text-[13px] text-[#657780]">
              Speak answers aloud or edit transcripts. Evaluated on <strong className="text-[#20313B]">Technical Knowledge</strong>,{' '}
              <strong className="text-[#20313B]">Communication Skill</strong>, and <strong className="text-[#20313B]">Confidence</strong> with pace and filler-word coaching.
            </p>
          </div>
          {!sttSupported && (
            <span className="px-2.5 py-1 rounded-[8px] bg-[#FBF1E4] text-[#B77932] border border-[#EDD8BC] text-[11px] font-medium">
              Browser STT unavailable — Manual transcript enabled
            </span>
          )}
        </div>
      )}

      {/* Session Configuration Bar (hidden while a voice session or report is active) */}
      {!activeSession ? (
        <form onSubmit={handleStartSession} className="rc-panel p-5 space-y-4">
          {embedded && !sttSupported && (
            <div className="px-3 py-2 rounded-[8px] bg-[#FBF1E4] text-[#B77932] border border-[#EDD8BC] text-[11px] font-medium">
              Browser STT unavailable — Manual transcript enabled
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-[12px] items-end">
            <div className="md:col-span-5 min-w-0">
              <label className="rc-label mb-1">Target Role Requisition</label>
              <select
                value={selectedJobId}
                onChange={(e) => setSelectedJobId(e.target.value)}
                className="rc-input h-9 text-[12px]"
                required
              >
                {jobs.length === 0 ? (
                  <option value="">No jobs posted yet</option>
                ) : (
                  jobs.map((j) => (
                    <option key={j.job_id} value={String(j.job_id)}>
                      {j.job_title} {j.department ? `(${j.department})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="md:col-span-3 min-w-0">
              <label className="rc-label mb-1">Difficulty Tier</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="rc-input h-9 text-[12px]"
              >
                <option value="Mixed">Mixed (Progressive)</option>
                <option value="Basic">Basic (Foundational)</option>
                <option value="Intermediate">Intermediate (Applied)</option>
                <option value="Advanced">Advanced (System Design)</option>
              </select>
            </div>

            <div className="md:col-span-4 min-w-0">
              <label className="rc-label mb-1">Questions</label>
              <select
                value={numQuestions}
                onChange={(e) => setNumQuestions(Number(e.target.value))}
                className="rc-input h-9 text-[12px]"
              >
                {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} Spoken Prompts
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#657780]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSpeak}
                  onChange={(e) => setAutoSpeak(e.target.checked)}
                  className="rounded border-[#C4D2D8] accent-[#176B87]"
                />
                <span>Read Questions Aloud</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useLlm}
                  onChange={(e) => setUseLlm(e.target.checked)}
                  className="rounded border-[#C4D2D8] accent-[#176B87]"
                />
                <span>AI Rubric Evaluation</span>
              </label>
            </div>

            <button type="submit" disabled={starting || jobs.length === 0} className="rc-btn-primary h-9 px-4 text-[13px]">
              <Play className="w-4 h-4" />
              <span>{starting ? 'Starting...' : 'Start Voice Interview'}</span>
            </button>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-[8px] bg-[#F9EBEB] border border-[#E7CACA] text-[#C45D5D] text-[12px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </form>
      ) : (
        <div className="space-y-3">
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
              <h2 className="text-[16px] font-semibold text-[#20313B] truncate">
                {activeSession.report.job_title}
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#EAF1F4] text-[#657780] border border-[#DCE5E9] text-[11px] font-medium">
                {isCompleted ? 'Voice Report' : 'Active Voice Practice'} · {activeSession.report.difficulty}
              </span>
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

          {error && (
            <div className="px-3.5 py-2.5 rounded-[8px] bg-[#F9EBEB] border border-[#E7CACA] text-[#C45D5D] text-[12px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      )}

      {/* Active Voice Screening Room */}
      {activeSession && !isCompleted && activeTurn && (
        <div className="rc-panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCE5E9]">
            <div className="flex items-center gap-1.5">
              {activeSession.turns.map((t, idx) => (
                <button
                  key={t.turn_id}
                  type="button"
                  onClick={() => {
                    stopAllAudio();
                    setCurrentIdx(idx);
                    setLastTurnResult(null);
                  }}
                  className={`w-8 h-8 rounded-[8px] text-[12px] font-medium border transition-colors ${
                    idx === currentIdx
                      ? 'bg-[#176B87] text-white border-[#176B87]'
                      : t.transcript_text
                      ? 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]'
                      : 'bg-white text-[#657780] border-[#DCE5E9]'
                  }`}
                >
                  {idx + 1}
                </button>
              ))}
              <span className="text-[12px] text-[#657780] ml-2">
                {activeTurn.category} · {activeTurn.difficulty_level}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {ttsSupported && (
                <select
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="rc-input h-8 w-auto px-2 text-[11px]"
                  title="AI Voice speed"
                >
                  <option value={0.9}>0.9x</option>
                  <option value={1.0}>1.0x</option>
                  <option value={1.15}>1.15x</option>
                </select>
              )}
              <button
                type="button"
                onClick={handleFinishEarly}
                disabled={completing}
                className="rc-btn-secondary h-8 px-3 text-[11px]"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#25836D]" />
                <span>{completing ? 'Finalizing...' : 'Finish & Generate Report'}</span>
              </button>
            </div>
          </div>

          {/* Spoken Question Prompt */}
          <div className="p-4 rounded-[10px] bg-[#F7F9FA] border border-[#DCE5E9] border-l-[3px] border-l-[#FFAB80] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[15px] font-medium text-[#20313B] leading-snug">
              "{activeTurn.question_text}"
            </p>
            {ttsSupported && (
              <button
                type="button"
                onClick={() => speakQuestion(activeTurn.question_text)}
                className="rc-btn-secondary h-8 px-3 text-[12px] flex-shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5 text-[#176B87]" />
                <span>Speak Question</span>
              </button>
            )}
          </div>

          {/* Live Microphone Controls + Real-Time Telemetry */}
          <div className="flex flex-wrap items-center gap-3">
            {!isRecording ? (
              <button
                type="button"
                onClick={handleStartSpeaking}
                className="rc-btn-primary h-10 px-4 text-[13px]"
              >
                <Mic className="w-4 h-4" />
                <span>Start Speaking</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopSpeaking}
                className="h-10 px-4 rounded-[8px] bg-[#C45D5D] hover:bg-[#AD4B4B] text-white text-[13px] font-medium inline-flex items-center gap-2 transition-colors"
              >
                <MicOff className="w-4 h-4" />
                <span>Stop Recording</span>
              </button>
            )}

            <div className="inline-flex flex-wrap items-center divide-x divide-[#DCE5E9] text-[12px] text-[#657780] bg-[#F7F9FA] rounded-[8px] border border-[#DCE5E9] tabular-nums max-w-full">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-2">
                <Clock className="w-3.5 h-3.5 text-[#176B87]" />
                {String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:{String(elapsedSeconds % 60).padStart(2, '0')}
              </span>
              <span className="px-2.5 py-2">Words: <strong className="text-[#20313B]">{wordCount}</strong></span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-2">
                <Gauge className="w-3.5 h-3.5 text-[#25836D]" />
                {estWpm} WPM
              </span>
            </div>

            {recordedBlob && !isRecording && (
              <div className="inline-flex items-center gap-2 text-[11px] font-medium text-[#25836D]">
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Clip ({Math.round(recordedBlob.size / 1024)} KB)
                </span>
                {!refining && (
                  <button
                    type="button"
                    onClick={() => runGeminiTranscribe(recordedBlob, ++refineGenRef.current)}
                    className="text-[#176B87] hover:underline font-medium"
                  >
                    Re-transcribe AI
                  </button>
                )}
              </div>
            )}

            <select
              value={speechLang}
              onChange={(e) => setSpeechLang(e.target.value)}
              disabled={isRecording}
              className="rc-input h-8 w-auto px-2 text-[11px]"
              title="Speech recognition accent / locale"
            >
              <option value="en-IN">English (India)</option>
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="en-AU">English (AU)</option>
            </select>

            <label
              className="inline-flex items-center gap-1.5 text-[11px] text-[#657780] cursor-pointer px-2.5 py-1.5 rounded-[8px] bg-[#F7F9FA] border border-[#DCE5E9]"
              title="Refine recorded audio with Gemini AI verbatim Speech-to-Text after stopping"
            >
              <input
                type="checkbox"
                checked={aiRefineStt}
                onChange={(e) => setAiRefineStt(e.target.checked)}
                className="rounded border-[#C4D2D8] accent-[#176B87]"
              />
              <span>AI Refine STT</span>
            </label>
          </div>

          {stt.error && (
            <div className="px-3 py-2.5 rounded-[8px] bg-[#FBF1E4] border border-[#EDD8BC] text-[#B77932] text-[12px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{stt.error}</span>
            </div>
          )}

          {refining && (
            <div className="px-3 py-2 rounded-[8px] bg-[#EAF1F4] border border-[#DCE5E9] text-[#176B87] text-[12px] font-medium flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Refining verbatim transcript with AI (preserving technical terms &amp; filler words)...</span>
            </div>
          )}

          {!refining && transcriptEngine && (
            <div className="text-[11px] text-[#657780]">
              Transcript source:{' '}
              <strong className={transcriptEngine.includes('gemini') ? 'text-[#25836D]' : 'text-[#20313B]'}>
                {transcriptEngine.includes('gemini') ? `AI Refined (${transcriptEngine})` : 'Live Browser Speech-to-Text'}
              </strong>
            </div>
          )}

          {isRecording && stt.interimText && (
            <div className="px-3 py-2 rounded-[8px] bg-[#EAF1F4]/60 border border-dashed border-[#2C829C] text-[12px] text-[#176B87] italic">
              Listening: {stt.interimText}
            </div>
          )}

          {/* Speech-to-Text Transcript Form */}
          <form onSubmit={handleSubmitTurn} className="space-y-3">
            <textarea
              rows={4}
              value={transcript}
              onChange={(e) => {
                setTranscript(e.target.value);
                if (transcriptEngine === 'browser_stt') setTranscriptEngine('');
              }}
              placeholder="Your Speech-to-Text transcript will appear here as you speak (or type/edit manually)..."
              className="rc-textarea text-[13px] leading-relaxed"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleClearAnswer}
                className="rc-btn-secondary h-9 px-3 text-[12px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Answer</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={submitting || !transcript.trim()}
                  className="rc-btn-primary h-9 px-4 text-[12px]"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Evaluating...' : 'Submit & Evaluate Voice Answer'}</span>
                </button>
                {currentIdx < activeSession.turns.length - 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      stopAllAudio();
                      setCurrentIdx((i) => i + 1);
                      setLastTurnResult(null);
                    }}
                    className="rc-btn-secondary h-9 px-3 text-[12px]"
                  >
                    Next Question
                  </button>
                )}
              </div>
            </div>
          </form>

          {/* Instant 3-Criteria Evaluation Feedback */}
          {lastTurnResult && (
            <div className="p-4 rounded-[10px] bg-[#E8F4F0]/50 border border-[#CBE4DC] space-y-3 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#25836D] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Voice Evaluation ({lastTurnResult.scoring_engine})
                </span>
                <span className="text-[15px] font-semibold text-[#20313B] tabular-nums">
                  {lastTurnResult.turn_score}/100
                </span>
              </div>
              <div className="rc-metric-strip grid-cols-1 sm:grid-cols-3">
                <div className="px-3.5 py-2.5">
                  <span className="text-[11px] text-[#657780]">Technical Knowledge</span>
                  <div className="font-semibold text-[#176B87] text-[15px] tabular-nums">{lastTurnResult.technical_knowledge_score}/100</div>
                </div>
                <div className="px-3.5 py-2.5">
                  <span className="text-[11px] text-[#657780]">Communication Skill</span>
                  <div className="font-semibold text-[#25836D] text-[15px] tabular-nums">{lastTurnResult.communication_skill_score}/100</div>
                </div>
                <div className="px-3.5 py-2.5">
                  <span className="text-[11px] text-[#657780]">Confidence</span>
                  <div className="font-semibold text-[#8C4422] text-[15px] tabular-nums">{lastTurnResult.confidence_score}/100</div>
                </div>
              </div>
              <p className="text-[#20313B] leading-relaxed">
                <strong>Feedback:</strong> {lastTurnResult.feedback}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#657780]">
                <span>Pace: <strong className="text-[#20313B]">{lastTurnResult.wpm} WPM</strong></span>
                <span>Fillers: <strong className="text-[#20313B]">{lastTurnResult.filler_word_count}</strong></span>
                {Object.entries(lastTurnResult.filler_words || {}).map(([w, c]) => (
                  <span key={w} className="rc-papaya-pill">
                    "{w}" ×{c}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Active Completed Voice Screening Report */}
      {activeSession && isCompleted && (
        <VoiceScreeningReportCard report={activeSession.report} turns={activeSession.turns} />
      )}

      {/* Voice Screening History (hidden during active voice session to keep focus) */}
      {(!activeSession || isCompleted) && (
      <div className="rc-panel overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE5E9]">
          <h3 className="text-[14px] font-semibold text-[#20313B]">
            Voice Practice History ({sessions.length})
          </h3>
        </div>
        {sessions.length === 0 ? (
          <p className="p-5 text-[12px] text-[#657780]">
            No voice screenings yet. Start one above to practice spoken technical responses and receive AI feedback.
          </p>
        ) : (
          <div className="overflow-x-auto rc-scroll">
            <table className="rc-table text-[12px]">
              <thead>
                <tr>
                  <th>Job Role</th>
                  <th>Status</th>
                  <th>Score</th>
                  <th>Avg WPM</th>
                  <th>Readiness</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.screening_id}>
                    <td className="font-semibold text-[#20313B]">{s.job_title}</td>
                    <td className="capitalize text-[#657780]">{s.status.replace('_', ' ')}</td>
                    <td className="font-semibold text-[#176B87] tabular-nums">
                      {s.overall_score != null ? `${s.overall_score}/100` : '—'}
                    </td>
                    <td className="text-[#657780] tabular-nums">{s.avg_wpm ?? '—'}</td>
                    <td className="text-[#20313B]">{s.readiness_level || 'In Progress'}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenSession(s.screening_id)}
                        className="inline-flex items-center gap-1 text-[#176B87] font-medium hover:text-[#10566F] hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{s.status === 'completed' ? 'Report' : 'Resume'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
