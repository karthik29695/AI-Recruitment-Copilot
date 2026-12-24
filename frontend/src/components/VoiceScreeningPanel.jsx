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
  Sparkles,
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

  return (
    <div className="space-y-6">
      {/* Header & Session Launcher */}
      <form onSubmit={handleStartSession} className="rc-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-[#475569] border border-[#CBD5E1] text-[11px] font-semibold mb-1 mr-2">
              <span>Private Practice — Only You Can See Results</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-50 text-[#7C3AED] border border-purple-200 text-[11px] font-semibold mb-1">
              <Mic className="w-3.5 h-3.5" />
              <span>AI Voice Practice Studio • Speech-to-Text + 3-Criteria Coaching</span>
            </div>
            <h2 className="text-[16px] font-semibold text-[#111827]">
              Hands-Free Voice Interview Practice
            </h2>
            <p className="text-[12px] text-[#64748B]">
              Speak answers aloud (or type transcript fallback). AI grades <strong>Technical Knowledge</strong>,{' '}
              <strong>Communication Skill</strong>, and <strong>Confidence</strong> with WPM &amp; filler-word coaching.
            </p>
          </div>
          {!sttSupported && (
            <span className="px-2.5 py-1 rounded-[8px] bg-amber-50 text-[#D97706] border border-amber-200 text-[11px] font-medium">
              Browser STT unavailable — Manual transcript enabled
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-[12px]">
          <div className="md:col-span-4 space-y-1">
            <label className="text-[11px] font-medium text-[#64748B]">Target Job Role</label>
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
                    {j.job_title}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-2 space-y-1">
            <label className="text-[11px] font-medium text-[#64748B]">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="rc-input h-9 text-[12px]"
            >
              <option value="Mixed">Mixed</option>
              <option value="Basic">Basic</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>

          <div className="md:col-span-2 space-y-1">
            <label className="text-[11px] font-medium text-[#64748B]">Questions</label>
            <select
              value={numQuestions}
              onChange={(e) => setNumQuestions(Number(e.target.value))}
              className="rc-input h-9 text-[12px]"
            >
              <option value={2}>2 Spoken Prompts</option>
              <option value={3}>3 Spoken Prompts</option>
              <option value={4}>4 Spoken Prompts</option>
            </select>
          </div>

          <div className="md:col-span-2 flex items-center gap-3 h-9 text-[11px] text-[#475569]">
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSpeak}
                onChange={(e) => setAutoSpeak(e.target.checked)}
              />
              <span>Read Aloud</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={useLlm}
                onChange={(e) => setUseLlm(e.target.checked)}
              />
              <span>AI Eval</span>
            </label>
          </div>

          <div className="md:col-span-2">
            <button type="submit" disabled={starting || jobs.length === 0} className="rc-btn-primary w-full h-9 justify-center text-[12px]">
              <Play className="w-3.5 h-3.5" />
              <span>{starting ? 'Starting...' : 'Start Voice Screen'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-[8px] bg-red-50 border border-red-200 text-[#DC2626] text-[12px] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </form>

      {/* Active Voice Screening Room */}
      {activeSession && !isCompleted && activeTurn && (
        <div className="rc-panel p-5 space-y-4 border-purple-200/80">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              {activeSession.turns.map((t, idx) => (
                <button
                  key={t.turn_id}
                  type="button"
                  onClick={() => {
                    stopAllAudio();
                    setCurrentIdx(idx);
                    setLastTurnResult(null);
                  }}
                  className={`w-8 h-8 rounded-[8px] text-[12px] font-semibold border transition-colors ${
                    idx === currentIdx
                      ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                      : t.transcript_text
                      ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                      : 'bg-white text-[#64748B] border-[#E2E8F0]'
                  }`}
                >
                  {idx + 1}
                </button>
              ))}
              <span className="text-[12px] text-[#64748B] ml-2">
                {activeTurn.category} • {activeTurn.difficulty_level}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {ttsSupported && (
                <select
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="h-7 px-2 rounded border border-[#E2E8F0] text-[11px] bg-white"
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
                <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
                <span>{completing ? 'Finalizing...' : 'Finish & Generate Report'}</span>
              </button>
            </div>
          </div>

          {/* Spoken Question Prompt */}
          <div className="p-4 rounded-[10px] bg-purple-50/50 border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[15px] font-medium text-[#111827] leading-snug">
              "{activeTurn.question_text}"
            </p>
            {ttsSupported && (
              <button
                type="button"
                onClick={() => speakQuestion(activeTurn.question_text)}
                className="rc-btn-secondary h-8 px-3 text-[12px] flex-shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5 text-[#7C3AED]" />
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
                className="h-10 px-4 rounded-[10px] bg-[#7C3AED] hover:bg-purple-700 text-white text-[13px] font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Mic className="w-4 h-4" />
                <span>Start Speaking</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopSpeaking}
                className="h-10 px-4 rounded-[10px] bg-[#DC2626] hover:bg-red-700 text-white text-[13px] font-semibold inline-flex items-center gap-2 animate-pulse"
              >
                <MicOff className="w-4 h-4" />
                <span>Stop Recording</span>
              </button>
            )}

            <div className="flex items-center gap-3 text-[12px] text-[#475569] bg-[#F8FAFC] px-3 py-2 rounded-[8px] border border-[#E2E8F0] tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#2563EB]" />
                {String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:{String(elapsedSeconds % 60).padStart(2, '0')}
              </span>
              <span>Words: <strong>{wordCount}</strong></span>
              <span className="inline-flex items-center gap-1">
                <Gauge className="w-3.5 h-3.5 text-[#059669]" />
                {estWpm} WPM
              </span>
            </div>

            {recordedBlob && !isRecording && (
              <div className="inline-flex items-center gap-2 text-[11px] font-medium text-[#059669]">
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Clip ({Math.round(recordedBlob.size / 1024)} KB)
                </span>
                {!refining && (
                  <button
                    type="button"
                    onClick={() => runGeminiTranscribe(recordedBlob, ++refineGenRef.current)}
                    className="text-[#7C3AED] hover:underline font-semibold"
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
              className="h-8 px-2 rounded-[8px] border border-[#E2E8F0] bg-white text-[11px] text-[#334155]"
              title="Speech recognition accent / locale"
            >
              <option value="en-IN">English (India)</option>
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="en-AU">English (AU)</option>
            </select>

            <label
              className="inline-flex items-center gap-1.5 text-[11px] text-[#475569] cursor-pointer px-2.5 py-1.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]"
              title="Refine recorded audio with Gemini AI verbatim Speech-to-Text after stopping"
            >
              <input
                type="checkbox"
                checked={aiRefineStt}
                onChange={(e) => setAiRefineStt(e.target.checked)}
              />
              <span>AI Refine STT</span>
            </label>
          </div>

          {stt.error && (
            <div className="p-2.5 rounded-[8px] bg-amber-50 border border-amber-200 text-[#D97706] text-[12px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{stt.error}</span>
            </div>
          )}

          {refining && (
            <div className="px-3 py-2 rounded-[8px] bg-purple-50 border border-purple-200 text-[#7C3AED] text-[12px] font-medium flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 animate-pulse" />
              <span>Refining verbatim transcript with Gemini AI (preserving technical terms &amp; filler words)...</span>
            </div>
          )}

          {!refining && transcriptEngine && (
            <div className="text-[11px] text-[#64748B]">
              Transcript source:{' '}
              <strong className={transcriptEngine.includes('gemini') ? 'text-[#059669]' : 'text-[#334155]'}>
                {transcriptEngine.includes('gemini') ? `AI Refined (${transcriptEngine})` : 'Live Browser Speech-to-Text'}
              </strong>
            </div>
          )}

          {isRecording && stt.interimText && (
            <div className="px-3 py-2 rounded-[8px] bg-purple-50/40 border border-dashed border-purple-300 text-[12px] text-[#6D28D9] italic">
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
              className="rc-input w-full text-[13px] leading-relaxed"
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
            <div className="p-4 rounded-[10px] bg-emerald-50/50 border border-emerald-200 space-y-2.5 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#059669] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  Instant AI Voice Evaluation ({lastTurnResult.scoring_engine})
                </span>
                <span className="text-[15px] font-bold text-[#111827] tabular-nums">
                  {lastTurnResult.turn_score}/100
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="bg-white p-2 rounded border border-[#E2E8F0]">
                  <span className="text-[#64748B]">Technical Knowledge</span>
                  <div className="font-bold text-[#2563EB] text-[15px]">{lastTurnResult.technical_knowledge_score}/100</div>
                </div>
                <div className="bg-white p-2 rounded border border-[#E2E8F0]">
                  <span className="text-[#64748B]">Communication Skill</span>
                  <div className="font-bold text-[#059669] text-[15px]">{lastTurnResult.communication_skill_score}/100</div>
                </div>
                <div className="bg-white p-2 rounded border border-[#E2E8F0]">
                  <span className="text-[#64748B]">Confidence</span>
                  <div className="font-bold text-[#7C3AED] text-[15px]">{lastTurnResult.confidence_score}/100</div>
                </div>
              </div>
              <p className="text-[#334155]">
                <strong>Feedback:</strong> {lastTurnResult.feedback}
              </p>
              <div className="flex flex-wrap gap-2 text-[11px] text-[#475569]">
                <span>Pace: <strong>{lastTurnResult.wpm} WPM</strong></span>
                <span>Fillers: <strong>{lastTurnResult.filler_word_count}</strong></span>
                {Object.entries(lastTurnResult.filler_words || {}).map(([w, c]) => (
                  <span key={w} className="px-1.5 py-0.5 rounded bg-amber-100 text-[#D97706] font-medium">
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

      {/* Voice Screening History */}
      <div className="rc-panel p-5 space-y-3">
        <h3 className="text-[14px] font-semibold text-[#111827] pb-2 border-b border-[#E2E8F0]">
          Voice Screening History ({sessions.length})
        </h3>
        {sessions.length === 0 ? (
          <p className="text-[12px] text-[#64748B]">
            No voice screenings yet. Start one above to practice spoken technical responses and receive AI feedback.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="text-[#64748B] uppercase text-[10px] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 pr-3">Job Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2 pr-3">Avg WPM</th>
                  <th className="py-2 pr-3">Readiness</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {sessions.map((s) => (
                  <tr key={s.screening_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 pr-3 font-medium text-[#111827]">{s.job_title}</td>
                    <td className="py-2 pr-3 capitalize text-[#475569]">{s.status.replace('_', ' ')}</td>
                    <td className="py-2 pr-3 font-semibold text-[#2563EB] tabular-nums">
                      {s.overall_score != null ? `${s.overall_score}/100` : '—'}
                    </td>
                    <td className="py-2 pr-3 text-[#475569] tabular-nums">{s.avg_wpm ?? '—'}</td>
                    <td className="py-2 pr-3 text-[#334155]">{s.readiness_level || 'In Progress'}</td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenSession(s.screening_id)}
                        className="inline-flex items-center gap-1 text-[#2563EB] font-medium hover:underline"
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
    </div>
  );
}
