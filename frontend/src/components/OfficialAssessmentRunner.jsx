import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  AlertCircle,
  Clock,
  ListChecks,
  Mic,
  MicOff,
  Code2,
  MessageSquare,
  Play,
  Volume2,
  Terminal,
  Sparkles,
  RotateCcw,
  Send,
  Lock,
} from 'lucide-react';
import {
  listAvailableAssessmentsApi,
  startOfficialAssessmentApi,
  getOfficialAttemptApi,
  runOfficialCodeSamplesApi,
  respondOfficialQuestionApi,
  uploadOfficialVoiceClipApi,
  submitOfficialAssessmentApi,
} from '../api/assessments';
import { transcribeVoiceAudioApi } from '../api/voice';
import useSpeechToText, { detectDefaultSpeechLang } from '../hooks/useSpeechToText';

const SECTION_STYLE = {
  mcq: { label: 'MCQ', icon: ListChecks, pill: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  voice: { label: 'Voice Answer', icon: Mic, pill: 'bg-purple-50 text-[#7C3AED] border-purple-200' },
  coding: { label: 'Python Coding', icon: Code2, pill: 'bg-emerald-50 text-[#059669] border-emerald-200' },
  conversational: { label: 'Written Q&A', icon: MessageSquare, pill: 'bg-blue-50 text-[#1D4ED8] border-blue-200' },
};

export default function OfficialAssessmentRunner({ preselectedJobId = null, onSubmitted = null }) {
  const [available, setAvailable] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [attempt, setAttempt] = useState(null);
  const [currentIdx, setCurrentIdx] = useState(0);

  // Per-question draft inputs
  const [mcqChoice, setMcqChoice] = useState('');
  const [writtenText, setWrittenText] = useState('');
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [codeDraft, setCodeDraft] = useState('');
  const [codeTestResult, setCodeTestResult] = useState(null);
  const [savedIds, setSavedIds] = useState({});

  // Voice recording state (with Gemini verbatim STT refinement)
  const [speechLang, setSpeechLang] = useState(() => detectDefaultSpeechLang());
  const [isRecording, setIsRecording] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [refiningStt, setRefiningStt] = useState(false);
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const refineGenRef = useRef(0);
  const shouldRefineRef = useRef(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');

  const stt = useSpeechToText({
    lang: speechLang,
    onTranscriptChange: (merged) => {
      setVoiceTranscript(merged);
    },
  });

  useEffect(() => {
    loadAvailable();
    return () => stopVoiceAll(false);
  }, []);

  useEffect(() => {
    if (!preselectedJobId || available.length === 0) return;
    const target = available.find((a) => String(a.job_id) === String(preselectedJobId));
    if (target && target.attempt_status !== 'completed') {
      handleStartOrResume(target.job_id);
    }
  }, [preselectedJobId, available.length]);

  useEffect(() => {
    stopVoiceAll(false);
    setCodeTestResult(null);
    const q = attempt?.questions?.[currentIdx];
    if (!q) return;
    const existingResp = (attempt.responses || []).find((r) => r.question_id === q.question_id);
    if (q.question_type === 'mcq') setMcqChoice(existingResp?.answer_text || '');
    else if (q.question_type === 'coding') setCodeDraft(existingResp?.answer_text || q.starter_code || '');
    else if (q.question_type === 'voice') {
      setVoiceTranscript(existingResp?.transcript_text || '');
      setVoiceSeconds(Math.round(existingResp?.duration_seconds || 0));
      setRecordedBlob(null);
    } else setWrittenText(existingResp?.answer_text || '');
  }, [attempt?.attempt_id, currentIdx]);

  async function loadAvailable() {
    setLoadingList(true);
    try {
      const list = await listAvailableAssessmentsApi();
      setAvailable(list || []);
    } catch (err) {
      setError(err.message || 'Could not load official assessments.');
    } finally {
      setLoadingList(false);
    }
  }

  function releaseStream() {
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
      } catch {}
      streamRef.current = null;
    }
  }

  function stopVoiceAll(allowRefine = false) {
    refineGenRef.current += 1;
    shouldRefineRef.current = allowRefine;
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
    releaseStream();
    try {
      window.speechSynthesis?.cancel();
    } catch {}
    setIsRecording(false);
    setRefiningStt(false);
  }

  async function handleStartOrResume(jobId) {
    setError(null);
    setNotice('');
    setBusy(true);
    try {
      const att = await startOfficialAssessmentApi(jobId);
      setAttempt(att);
      const map = {};
      (att.responses || []).forEach((r) => {
        map[r.question_id] = true;
      });
      setSavedIds(map);
      setCurrentIdx(0);
    } catch (err) {
      setError(err.message || 'Could not open official assessment.');
    } finally {
      setBusy(false);
    }
  }

  async function handleViewCompleted(attemptId) {
    setError(null);
    setBusy(true);
    try {
      const att = await getOfficialAttemptApi(attemptId);
      setAttempt(att);
    } catch (err) {
      setError(err.message || 'Could not load report.');
    } finally {
      setBusy(false);
    }
  }

  function speakPrompt(text) {
    if (typeof window === 'undefined' || !window.speechSynthesis || !text) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = speechLang;
      window.speechSynthesis.speak(u);
    } catch {}
  }

  async function runGeminiRefine(blob, gen, q) {
    if (!blob || blob.size < 800) return;
    setRefiningStt(true);
    try {
      const hint = [attempt?.job_title || '', ...(q?.expected_topics || [])].filter(Boolean).join(', ');
      const res = await transcribeVoiceAudioApi(blob, hint, 'voice.webm');
      if (refineGenRef.current !== gen) return;
      if (res && !res.fallback_needed && res.transcript?.trim()) {
        setVoiceTranscript(res.transcript.trim());
      }
    } catch {
      // Keep live Web Speech transcript seamlessly
    } finally {
      if (refineGenRef.current === gen) setRefiningStt(false);
    }
  }

  async function startVoiceCapture() {
    const q = attempt?.questions?.[currentIdx];
    stopVoiceAll(false);
    chunksRef.current = [];
    setRecordedBlob(null);
    setVoiceSeconds(0);
    if (stt.supported) stt.start(voiceTranscript);
    setIsRecording(true);
    timerRef.current = setInterval(() => setVoiceSeconds((s) => s + 1), 1000);

    if (navigator?.mediaDevices?.getUserMedia && window.MediaRecorder) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        if (!timerRef.current) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
        const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        mr.ondataavailable = (ev) => {
          if (ev.data?.size > 0) chunksRef.current.push(ev.data);
        };
        mr.onstop = () => {
          const chunks = chunksRef.current;
          chunksRef.current = [];
          const type = mr.mimeType || 'audio/webm';
          releaseStream();
          mediaRecorderRef.current = null;
          if (chunks.length > 0) {
            const blob = new Blob(chunks, { type });
            setRecordedBlob(blob);
            if (shouldRefineRef.current) runGeminiRefine(blob, refineGenRef.current, q);
          }
        };
        mr.start(250);
        mediaRecorderRef.current = mr;
      } catch {}
    }
  }

  function stopVoiceCapture() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const gen = ++refineGenRef.current;
    shouldRefineRef.current = true;
    const local = stt.stop();
    if (local) setVoiceTranscript(local);
    setIsRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        releaseStream();
      }
    } else if (recordedBlob) {
      runGeminiRefine(recordedBlob, gen, attempt?.questions?.[currentIdx]);
    }
  }

  async function handleRunSampleTests() {
    const q = attempt?.questions?.[currentIdx];
    if (!q || !codeDraft.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runOfficialCodeSamplesApi(attempt.attempt_id, q.question_id, codeDraft);
      setCodeTestResult(res);
    } catch (err) {
      setError(err.message || 'Could not run sample tests.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveResponse() {
    const q = attempt?.questions?.[currentIdx];
    if (!q) return;
    if (isRecording) stopVoiceCapture();
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const payload = { use_llm: true };
      if (q.question_type === 'mcq') {
        if (!mcqChoice) throw new Error('Select an option first.');
        payload.answer_text = mcqChoice;
      } else if (q.question_type === 'coding') {
        if (!codeDraft.trim()) throw new Error('Write your Python solution first.');
        payload.answer_text = codeDraft;
      } else if (q.question_type === 'voice') {
        if (!voiceTranscript.trim()) throw new Error('Speak or type your answer first.');
        payload.transcript_text = voiceTranscript.trim();
        payload.answer_text = voiceTranscript.trim();
        payload.duration_seconds = Math.max(voiceSeconds, 1);
      } else {
        if (!writtenText.trim()) throw new Error('Enter your response first.');
        payload.answer_text = writtenText.trim();
      }

      await respondOfficialQuestionApi(attempt.attempt_id, q.question_id, payload);
      if (q.question_type === 'voice' && recordedBlob) {
        try {
          await uploadOfficialVoiceClipApi(attempt.attempt_id, q.question_id, recordedBlob, 'voice.webm');
        } catch {}
      }
      setSavedIds((prev) => ({ ...prev, [q.question_id]: true }));
      setNotice(`Saved Q${currentIdx + 1}!`);

      if (currentIdx < attempt.questions.length - 1) {
        setCurrentIdx((i) => i + 1);
      }
    } catch (err) {
      setError(err.message || 'Could not save response.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalSubmit() {
    if (!attempt) return;
    stopVoiceAll(false);
    setBusy(true);
    setError(null);
    try {
      const finalAtt = await submitOfficialAssessmentApi(attempt.attempt_id);
      setAttempt(finalAtt);
      await loadAvailable();
      if (onSubmitted) await onSubmitted();
    } catch (err) {
      setError(err.message || 'Submission failed.');
    } finally {
      setBusy(false);
    }
  }

  // Active Attempt View (In Progress or Locked Report)
  if (attempt) {
    if (attempt.status === 'completed') {
      return (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => {
              setAttempt(null);
              loadAvailable();
            }}
            className="rc-btn-secondary h-8 px-3 text-[12px]"
          >
            ← Back to Official Assessments
          </button>

          <div className="rc-panel p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#059669] border border-emerald-200 text-[11px] font-semibold mb-1">
                  <Lock className="w-3 h-3" />
                  Official Assessment Submitted &amp; Ranked
                </div>
                <h2 className="text-[18px] font-semibold text-[#111827]">{attempt.title}</h2>
                <p className="text-[12px] text-[#64748B]">{attempt.summary}</p>
              </div>
              <div className="text-right">
                <div className="text-[30px] font-bold text-[#2563EB] leading-none tabular-nums">
                  {attempt.overall_score}%
                </div>
                <div className="text-[11px] text-[#475569] mt-1">
                  {attempt.total_points_earned}/{attempt.total_points_possible} pts • {attempt.readiness_level}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-[12px]">
              <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                <div className="text-[#64748B]">MCQ</div>
                <div className="text-[18px] font-bold text-[#111827] tabular-nums">{attempt.mcq_score != null ? `${attempt.mcq_score}%` : '—'}</div>
              </div>
              <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                <div className="text-[#64748B]">Voice</div>
                <div className="text-[18px] font-bold text-[#7C3AED] tabular-nums">{attempt.voice_score != null ? `${attempt.voice_score}%` : '—'}</div>
              </div>
              <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                <div className="text-[#64748B]">Coding</div>
                <div className="text-[18px] font-bold text-[#059669] tabular-nums">{attempt.coding_score != null ? `${attempt.coding_score}%` : '—'}</div>
              </div>
              <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                <div className="text-[#64748B]">Written</div>
                <div className="text-[18px] font-bold text-[#2563EB] tabular-nums">{attempt.written_score != null ? `${attempt.written_score}%` : '—'}</div>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              {(attempt.questions || []).map((q, idx) => {
                const r = (attempt.responses || []).find((x) => x.question_id === q.question_id);
                return (
                  <div key={q.question_id} className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-[12px] space-y-1">
                    <div className="flex justify-between gap-2 font-semibold text-[#111827]">
                      <span>Q{idx + 1} [{q.question_type.toUpperCase()}]: {q.question_text}</span>
                      <span className="text-[#2563EB] flex-shrink-0">{r ? `${r.points_earned}/${q.points}` : `0/${q.points}`} pts</span>
                    </div>
                    {r?.feedback && <p className="text-[#475569]">{r.feedback}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    const q = attempt.questions?.[currentIdx];
    const sm = SECTION_STYLE[q?.question_type] || SECTION_STYLE.conversational;
    const SIcon = sm.icon;
    const answeredCount = Object.keys(savedIds).length;

    return (
      <div className="space-y-4">
        <div className="rc-panel p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase text-[#2563EB]">
              Official Assessment • Counts Toward Leaderboard
            </div>
            <h2 className="text-[16px] font-semibold text-[#111827]">{attempt.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-[#475569]">
              Saved <strong>{answeredCount}/{attempt.questions.length}</strong>
            </span>
            <button type="button" onClick={handleFinalSubmit} disabled={busy} className="h-9 px-4 rounded-[8px] bg-[#059669] hover:bg-emerald-700 text-white text-[12px] font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />
              Submit Official Assessment
            </button>
          </div>
        </div>

        {/* Question Navigation Strip */}
        <div className="flex flex-wrap gap-1.5">
          {attempt.questions.map((item, idx) => {
            const isSaved = Boolean(savedIds[item.question_id]);
            return (
              <button
                key={item.question_id}
                type="button"
                onClick={() => {
                  setCurrentIdx(idx);
                  setNotice('');
                  setError(null);
                }}
                className={`px-2.5 h-8 rounded-[8px] text-[11px] font-semibold border transition-colors ${
                  idx === currentIdx
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : isSaved
                    ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                    : 'bg-white text-[#64748B] border-[#E2E8F0]'
                }`}
              >
                Q{idx + 1} · {item.question_type.toUpperCase()}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="p-3 rounded-[8px] bg-red-50 border border-red-200 text-[#DC2626] text-[12px] flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="p-2.5 rounded-[8px] bg-emerald-50 border border-emerald-200 text-[#059669] text-[12px]">
            {notice}
          </div>
        )}

        {q && (
          <div className="rc-panel p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2 text-[11px]">
                <span className={`px-2 py-0.5 rounded border font-semibold inline-flex items-center gap-1 ${sm.pill}`}>
                  <SIcon className="w-3.5 h-3.5" />
                  {sm.label}
                </span>
                <span className="text-[#64748B]">{q.difficulty_level}</span>
                <span className="font-semibold text-[#111827]">{q.points} pts</span>
              </div>
              {q.question_type === 'voice' && (
                <button type="button" onClick={() => speakPrompt(q.question_text)} className="rc-btn-secondary h-7 px-2.5 text-[11px]">
                  <Volume2 className="w-3.5 h-3.5 text-[#7C3AED]" /> Speak Prompt
                </button>
              )}
            </div>

            <p className="text-[15px] font-medium text-[#111827] leading-snug whitespace-pre-wrap">
              {q.question_text}
            </p>

            {/* MCQ */}
            {q.question_type === 'mcq' && (
              <div className="space-y-2">
                {(q.options || []).map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-3 p-3 rounded-[8px] border cursor-pointer text-[13px] ${
                      mcqChoice === opt.id ? 'bg-[#EFF6FF] border-[#2563EB]' : 'bg-white border-[#E2E8F0]'
                    }`}
                  >
                    <input type="radio" name={`off-mcq-${q.question_id}`} checked={mcqChoice === opt.id} onChange={() => setMcqChoice(opt.id)} className="mt-0.5" />
                    <span><strong>{opt.id}.</strong> {opt.text}</span>
                  </label>
                ))}
              </div>
            )}

            {/* VOICE */}
            {q.question_type === 'voice' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {!isRecording ? (
                    <button type="button" onClick={startVoiceCapture} className="h-9 px-4 rounded-[8px] bg-[#7C3AED] text-white text-[12px] font-semibold inline-flex items-center gap-1.5">
                      <Mic className="w-4 h-4" /> Start Speaking
                    </button>
                  ) : (
                    <button type="button" onClick={stopVoiceCapture} className="h-9 px-4 rounded-[8px] bg-[#DC2626] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 animate-pulse">
                      <MicOff className="w-4 h-4" /> Stop Recording
                    </button>
                  )}
                  <span className="text-[12px] text-[#475569] inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {voiceSeconds}s
                  </span>
                  <select value={speechLang} onChange={(e) => setSpeechLang(e.target.value)} disabled={isRecording} className="h-8 px-2 rounded border border-[#E2E8F0] text-[11px] bg-white">
                    <option value="en-IN">en-IN</option>
                    <option value="en-US">en-US</option>
                    <option value="en-GB">en-GB</option>
                    <option value="en-AU">en-AU</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      stopVoiceAll(false);
                      setVoiceTranscript('');
                      setVoiceSeconds(0);
                      setRecordedBlob(null);
                    }}
                    className="rc-btn-secondary h-8 px-2.5 text-[11px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Clear
                  </button>
                </div>

                {stt.error && <p className="text-[11px] text-[#D97706]">{stt.error}</p>}
                {refiningStt && (
                  <p className="text-[11px] text-[#7C3AED] inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 animate-pulse" /> Refining transcript with Gemini AI...
                  </p>
                )}
                {isRecording && stt.interimText && (
                  <p className="text-[12px] italic text-[#6D28D9] bg-purple-50/50 border border-dashed border-purple-300 rounded px-2.5 py-1.5">
                    Listening: {stt.interimText}
                  </p>
                )}

                <textarea
                  rows={4}
                  value={voiceTranscript}
                  onChange={(e) => setVoiceTranscript(e.target.value)}
                  placeholder="Speak your answer or edit transcript..."
                  className="rc-input w-full text-[13px]"
                />
              </div>
            )}

            {/* CODING */}
            {q.question_type === 'coding' && (
              <div className="space-y-2.5">
                <textarea
                  rows={9}
                  spellCheck={false}
                  value={codeDraft}
                  onChange={(e) => setCodeDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      const s = e.target.selectionStart;
                      const end = e.target.selectionEnd;
                      setCodeDraft(codeDraft.slice(0, s) + '    ' + codeDraft.slice(end));
                      requestAnimationFrame(() => {
                        e.target.selectionStart = e.target.selectionEnd = s + 4;
                      });
                    }
                  }}
                  className="w-full p-3.5 rounded-[10px] border border-[#CBD5E1] bg-[#0F172A] text-[#F8FAFC] font-mono text-[12px]"
                />
                {codeTestResult && (
                  <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-[12px] space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <Terminal className="w-4 h-4 text-[#2563EB]" />
                      Sample Tests: {codeTestResult.passed_count}/{codeTestResult.total_count} passed
                    </div>
                    {(codeTestResult.syntax_error || codeTestResult.security_error) && (
                      <div className="text-[#DC2626]">{codeTestResult.syntax_error || codeTestResult.security_error}</div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* WRITTEN */}
            {q.question_type === 'conversational' && (
              <textarea
                rows={5}
                value={writtenText}
                onChange={(e) => setWrittenText(e.target.value)}
                placeholder="Write a clear, structured technical response..."
                className="rc-textarea"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {q.question_type === 'coding' ? (
                <button type="button" onClick={handleRunSampleTests} disabled={busy} className="rc-btn-secondary h-9 px-3 text-[12px]">
                  <Play className="w-3.5 h-3.5 text-[#059669]" /> Run Sample Tests
                </button>
              ) : (
                <span className="text-[11px] text-[#64748B]">You can revisit any saved question before final submit.</span>
              )}

              <button type="button" onClick={handleSaveResponse} disabled={busy} className="rc-btn-primary h-9 px-4 text-[12px]">
                <Send className="w-3.5 h-3.5" />
                <span>{busy ? 'Saving...' : 'Save & Continue'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Available Official Assessments List
  return (
    <div className="space-y-5">
      <div className="rc-panel p-5 space-y-1">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1D4ED8] border border-blue-200 text-[11px] font-semibold">
          <Award className="w-3.5 h-3.5" />
          Official Job Assessments • Counts Toward Recruiter Leaderboard
        </div>
        <h2 className="text-[17px] font-semibold text-[#111827] pt-1">
          Published Assessments for Your Applied Jobs
        </h2>
        <p className="text-[12px] text-[#64748B]">
          Each official assessment combines MCQs, Voice Answers, Python Coding, and Written Q&amp;A. Need to warm up first? Use <strong>Mock Interview</strong> or <strong>Voice Practice</strong> — those remain 100% private to you.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-[8px] bg-red-50 border border-red-200 text-[#DC2626] text-[12px]">
          {error}
        </div>
      )}

      {loadingList ? (
        <div className="rc-panel p-6 text-center text-[13px] text-[#64748B]">Loading available assessments...</div>
      ) : available.length === 0 ? (
        <div className="rc-panel p-8 text-center text-[13px] text-[#64748B]">
          No published official assessments are assigned to your applied jobs yet. Apply to open jobs or practice privately in the meantime!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {available.map((a) => {
            const c = a.section_counts || {};
            return (
              <div key={a.assessment_id} className="rc-panel p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-[#64748B] font-medium">{a.company} • {a.job_title}</div>
                      <h3 className="text-[15px] font-semibold text-[#111827]">{a.title}</h3>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                        a.attempt_status === 'completed'
                          ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                          : a.attempt_status === 'in_progress'
                          ? 'bg-amber-50 text-[#D97706] border-amber-200'
                          : 'bg-blue-50 text-[#1D4ED8] border-blue-200'
                      }`}
                    >
                      {a.attempt_status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#64748B]">{a.description}</p>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-cyan-50 text-cyan-700 border border-cyan-200">MCQ: {c.mcq || 0}</span>
                    <span className="px-2 py-0.5 rounded bg-purple-50 text-[#7C3AED] border border-purple-200">Voice: {c.voice || 0}</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#059669] border border-emerald-200">Coding: {c.coding || 0}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-[#1D4ED8] border border-blue-200">Written: {c.conversational || 0}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#64748B]">
                    {a.total_points} pts • Pass: {a.passing_score}%
                  </span>
                  {a.attempt_status === 'completed' ? (
                    <button type="button" onClick={() => handleViewCompleted(a.attempt_id)} className="rc-btn-secondary h-8 px-3 text-[12px]">
                      View Score ({a.overall_score}%)
                    </button>
                  ) : (
                    <button type="button" onClick={() => handleStartOrResume(a.job_id)} disabled={busy} className="rc-btn-primary h-8 px-3.5 text-[12px]">
                      <Play className="w-3.5 h-3.5" />
                      <span>{a.attempt_status === 'in_progress' ? 'Resume Official Assessment' : 'Start Official Assessment'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
