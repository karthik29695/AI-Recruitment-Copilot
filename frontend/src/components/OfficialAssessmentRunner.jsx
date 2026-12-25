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
  RefreshCw,
  RotateCcw,
  Send,
  Lock,
  Minimize2,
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
import CodeEditor from './CodeEditor';

const SECTION_STYLE = {
  mcq: { label: 'MCQ', icon: ListChecks, pill: 'bg-[#EAF1F4] text-[#176B87] border-[#DCE5E9]' },
  voice: { label: 'Voice Answer', icon: Mic, pill: 'bg-[#FFF0E8] text-[#8C4422] border-[#FFD6C0]' },
  coding: { label: 'Coding Challenge', icon: Code2, pill: 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]' },
  conversational: { label: 'Written Q&A', icon: MessageSquare, pill: 'bg-[#F7F9FA] text-[#20313B] border-[#C4D2D8]' },
};

function getQuestionStarterCode(q, lang) {
  if (!q) return '';
  if (q.starter_codes && q.starter_codes[lang]) return q.starter_codes[lang];
  if (lang === 'python') return q.starter_code || '';
  return '';
}

export default function OfficialAssessmentRunner({ preselectedJobId = null, onSubmitted = null }) {
  const [available, setAvailable] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [attempt, setAttempt] = useState(null);
  const [currentIdx, setCurrentIdx] = useState(0);

  // Per-question draft inputs
  const [mcqChoice, setMcqChoice] = useState('');
  const [writtenText, setWrittenText] = useState('');
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [codeLang, setCodeLang] = useState('python');
  const [codeDraft, setCodeDraft] = useState('');
  const [codeDraftsByLang, setCodeDraftsByLang] = useState({});
  const [codeTestResult, setCodeTestResult] = useState(null);
  const [editorMaximized, setEditorMaximized] = useState(false);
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
    setEditorMaximized(false);
    setCodeTestResult(null);
    const q = attempt?.questions?.[currentIdx];
    if (!q) return;
    const existingResp = (attempt.responses || []).find((r) => r.question_id === q.question_id);
    if (q.question_type === 'mcq') setMcqChoice(existingResp?.answer_text || '');
    else if (q.question_type === 'coding') {
      const initLang = existingResp?.execution_result?.language || 'python';
      const initCode = existingResp?.answer_text || getQuestionStarterCode(q, initLang);
      setCodeLang(initLang);
      setCodeDraft(initCode);
      setCodeDraftsByLang({ [initLang]: initCode });
    }
    else if (q.question_type === 'voice') {
      setVoiceTranscript(existingResp?.transcript_text || '');
      setVoiceSeconds(Math.round(existingResp?.duration_seconds || 0));
      setRecordedBlob(null);
    } else setWrittenText(existingResp?.answer_text || '');
  }, [attempt?.attempt_id, currentIdx]);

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

  function handleCodeLangChange(nextLang) {
    const q = attempt?.questions?.[currentIdx];
    const updatedMap = { ...codeDraftsByLang, [codeLang]: codeDraft };
    const nextCode = Object.prototype.hasOwnProperty.call(updatedMap, nextLang)
      ? updatedMap[nextLang]
      : getQuestionStarterCode(q, nextLang);
    updatedMap[nextLang] = nextCode;
    setCodeDraftsByLang(updatedMap);
    setCodeLang(nextLang);
    setCodeDraft(nextCode);
    setCodeTestResult(null);
  }

  function handleResetCode() {
    const q = attempt?.questions?.[currentIdx];
    const starter = getQuestionStarterCode(q, codeLang);
    setCodeDraft(starter);
    setCodeDraftsByLang((prev) => ({ ...prev, [codeLang]: starter }));
    setCodeTestResult(null);
  }

  async function handleRunSampleTests() {
    const q = attempt?.questions?.[currentIdx];
    if (!q || !codeDraft.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runOfficialCodeSamplesApi(attempt.attempt_id, q.question_id, codeDraft, codeLang);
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
        if (!codeDraft.trim()) throw new Error('Write your code solution first.');
        payload.answer_text = codeDraft;
        payload.language = codeLang;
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

          <div className="rc-panel overflow-hidden">
            <div className="p-6 flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5E9]">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#E8F4F0] text-[#25836D] border border-[#CBE4DC] text-[11px] font-medium">
                  <Lock className="w-3 h-3" />
                  Submitted &amp; Ranked
                </div>
                <h2 className="text-[18px] font-semibold text-[#20313B]">{attempt.title}</h2>
                <p className="text-[12px] text-[#657780]">{attempt.summary}</p>
              </div>
              <div className="text-right">
                <div className="text-[28px] font-semibold text-[#176B87] leading-none tabular-nums">
                  {attempt.overall_score}%
                </div>
                <div className="text-[11px] text-[#657780] mt-1 tabular-nums">
                  {attempt.total_points_earned}/{attempt.total_points_possible} pts · {attempt.readiness_level}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#DCE5E9] border-b border-[#DCE5E9] text-center text-[12px] bg-[#F7F9FA]">
              <div className="py-3.5 px-4">
                <div className="text-[11px] uppercase tracking-wider text-[#657780] font-medium">MCQ</div>
                <div className="text-[18px] font-semibold text-[#20313B] tabular-nums mt-0.5">{attempt.mcq_score != null ? `${attempt.mcq_score}%` : '—'}</div>
              </div>
              <div className="py-3.5 px-4">
                <div className="text-[11px] uppercase tracking-wider text-[#657780] font-medium">Voice</div>
                <div className="text-[18px] font-semibold text-[#8C4422] tabular-nums mt-0.5">{attempt.voice_score != null ? `${attempt.voice_score}%` : '—'}</div>
              </div>
              <div className="py-3.5 px-4">
                <div className="text-[11px] uppercase tracking-wider text-[#657780] font-medium">Coding</div>
                <div className="text-[18px] font-semibold text-[#25836D] tabular-nums mt-0.5">{attempt.coding_score != null ? `${attempt.coding_score}%` : '—'}</div>
              </div>
              <div className="py-3.5 px-4">
                <div className="text-[11px] uppercase tracking-wider text-[#657780] font-medium">Written</div>
                <div className="text-[18px] font-semibold text-[#176B87] tabular-nums mt-0.5">{attempt.written_score != null ? `${attempt.written_score}%` : '—'}</div>
              </div>
            </div>

            <div className="divide-y divide-[#DCE5E9]">
              {(attempt.questions || []).map((q, idx) => {
                const r = (attempt.responses || []).find((x) => x.question_id === q.question_id);
                return (
                  <div key={q.question_id} className="px-6 py-4 text-[12px] space-y-1">
                    <div className="flex justify-between gap-3 font-semibold text-[#20313B]">
                      <span>Q{idx + 1} [{q.question_type.toUpperCase()}]: {q.question_text}</span>
                      <span className="text-[#176B87] flex-shrink-0 tabular-nums">{r ? `${r.points_earned}/${q.points}` : `0/${q.points}`} pts</span>
                    </div>
                    {r?.feedback && <p className="text-[#657780]">{r.feedback}</p>}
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
    const isSplitMaximized = Boolean(q && q.question_type === 'coding' && editorMaximized);

    return (
      <div className="space-y-4">
        <div className="rc-panel px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#176B87]">
              Official Assessment · Counts Toward Leaderboard
            </div>
            <h2 className="text-[16px] font-semibold text-[#20313B] mt-0.5">{attempt.title}</h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[12px] text-[#657780] tabular-nums">
              Saved <strong className="text-[#20313B]">{answeredCount}/{attempt.questions.length}</strong>
            </span>
            <button type="button" onClick={handleFinalSubmit} disabled={busy} className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] bg-[#25836D] hover:bg-[#1E6D5A] text-white text-[12px] font-medium transition-colors disabled:opacity-50">
              <CheckCircle2 className="w-3.5 h-3.5" />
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
                className={`px-2.5 h-8 rounded-[8px] text-[11px] font-medium border transition-colors ${
                  idx === currentIdx
                    ? 'bg-[#176B87] text-white border-[#176B87]'
                    : isSaved
                    ? 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]'
                    : 'bg-white text-[#657780] border-[#DCE5E9] hover:border-[#C4D2D8]'
                }`}
              >
                Q{idx + 1} · {item.question_type.toUpperCase()}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="px-4 py-3 rounded-[8px] bg-[#F9EBEB] border border-[#E7CACA] text-[#C45D5D] text-[12px] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="px-4 py-2.5 rounded-[8px] bg-[#E8F4F0] border border-[#CBE4DC] text-[#25836D] text-[12px]">
            {notice}
          </div>
        )}

        {q && (
          <div
            className={
              isSplitMaximized
                ? 'fixed inset-0 z-50 bg-[#F7F9FA] flex flex-col'
                : 'rc-panel p-5 space-y-4'
            }
          >
            <div
              className={
                isSplitMaximized
                  ? 'flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 bg-white border-b border-[#DCE5E9] shrink-0'
                  : 'flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCE5E9]'
              }
            >
              <div className="flex items-center gap-2 text-[11px]">
                <span className={`px-2 py-0.5 rounded-[5px] border font-medium inline-flex items-center gap-1 ${sm.pill}`}>
                  <SIcon className="w-3.5 h-3.5" />
                  {sm.label}
                </span>
                <span className="text-[#657780]">Q{currentIdx + 1} / {attempt.questions.length}</span>
                <span className="text-[#657780]">{q.difficulty_level}</span>
                <span className="font-semibold text-[#20313B] tabular-nums">{q.points} pts</span>
              </div>
              <div className="flex items-center gap-2">
                {q.question_type === 'voice' && (
                  <button type="button" onClick={() => speakPrompt(q.question_text)} className="rc-btn-secondary h-8 px-2.5 text-[11px]">
                    <Volume2 className="w-3.5 h-3.5 text-[#176B87]" /> Speak Prompt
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

            <div
              className={
                isSplitMaximized
                  ? 'flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden'
                  : 'space-y-4'
              }
            >
              <div
                className={
                  isSplitMaximized
                    ? 'lg:col-span-4 xl:col-span-5 h-full overflow-y-auto bg-white border-b lg:border-b-0 lg:border-r border-[#DCE5E9] p-5 space-y-4'
                    : 'space-y-2'
                }
              >
                {isSplitMaximized && (
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-[#657780]">
                    Problem Statement
                  </div>
                )}
                <p className="text-[15px] font-medium text-[#20313B] leading-relaxed whitespace-pre-wrap">
                  {q.question_text}
                </p>
                {q.question_type === 'coding' && q.sample_cases?.length > 0 && (
                  <div className={isSplitMaximized ? 'space-y-2 pt-1' : 'grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1'}>
                    {q.sample_cases.map((sc, sIdx) => (
                      <div key={sIdx} className="p-2.5 rounded-[8px] bg-[#F7F9FA] border border-[#DCE5E9] text-[11px] font-mono">
                        <div className="text-[#657780]">Sample {sIdx + 1}:</div>
                        <div className="text-[#20313B] break-all">Input: {JSON.stringify(sc.input_args)}</div>
                        <div className="text-[#25836D] break-all">Expected: {JSON.stringify(sc.expected)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div
                className={
                  isSplitMaximized
                    ? 'lg:col-span-8 xl:col-span-7 h-full flex flex-col min-h-0 p-4 gap-3 bg-[#F7F9FA] overflow-hidden'
                    : 'space-y-4'
                }
              >

            {/* MCQ */}
            {q.question_type === 'mcq' && (
              <div className="space-y-2">
                {(q.options || []).map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-3 p-3.5 rounded-[8px] border cursor-pointer text-[13px] transition-colors ${
                      mcqChoice === opt.id ? 'bg-[#EAF1F4] border-[#176B87] text-[#20313B]' : 'bg-white border-[#DCE5E9] hover:border-[#C4D2D8] text-[#20313B]'
                    }`}
                  >
                    <input type="radio" name={`off-mcq-${q.question_id}`} checked={mcqChoice === opt.id} onChange={() => setMcqChoice(opt.id)} className="mt-0.5 accent-[#176B87]" />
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
                    <button type="button" onClick={startVoiceCapture} className="rc-btn-primary h-9 px-4 text-[12px]">
                      <Mic className="w-4 h-4" /> Start Speaking
                    </button>
                  ) : (
                    <button type="button" onClick={stopVoiceCapture} className="h-9 px-4 rounded-[8px] bg-[#C45D5D] hover:bg-[#AD4B4B] text-white text-[12px] font-medium inline-flex items-center gap-1.5">
                      <MicOff className="w-4 h-4" /> Stop Recording
                    </button>
                  )}
                  <span className="text-[12px] text-[#657780] inline-flex items-center gap-1 tabular-nums px-2.5 py-1 rounded-[6px] bg-[#F7F9FA] border border-[#DCE5E9]">
                    <Clock className="w-3.5 h-3.5 text-[#176B87]" /> {voiceSeconds}s
                  </span>
                  <select value={speechLang} onChange={(e) => setSpeechLang(e.target.value)} disabled={isRecording} className="rc-input h-8 w-auto px-2 text-[11px]">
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

                {stt.error && <p className="text-[11px] text-[#B77932]">{stt.error}</p>}
                {refiningStt && (
                  <p className="text-[11px] text-[#176B87] inline-flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Refining verbatim transcript with AI...
                  </p>
                )}
                {isRecording && stt.interimText && (
                  <p className="text-[12px] italic text-[#176B87] bg-[#EAF1F4]/60 border border-dashed border-[#2C829C] rounded-[8px] px-3 py-2">
                    Listening: {stt.interimText}
                  </p>
                )}

                <textarea
                  rows={4}
                  value={voiceTranscript}
                  onChange={(e) => setVoiceTranscript(e.target.value)}
                  placeholder="Speak your answer or edit transcript..."
                  className="rc-textarea text-[13px]"
                />
              </div>
            )}

            {/* CODING */}
            {q.question_type === 'coding' && (
              <div className={isSplitMaximized ? 'flex-1 flex flex-col min-h-0 gap-2.5' : 'space-y-3'}>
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
                  height="320px"
                />
                {codeTestResult && (
                  <div
                    className={`p-3 rounded-[8px] bg-white border border-[#DCE5E9] text-[12px] space-y-2 ${
                      isSplitMaximized ? 'max-h-[32%] overflow-y-auto shrink-0' : ''
                    }`}
                  >
                    <div className="font-semibold text-[#20313B] flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <Terminal className="w-4 h-4 text-[#176B87]" />
                        <span>Sample Tests</span>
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
                        {codeTestResult.passed_count}/{codeTestResult.total_count} passed
                      </span>
                    </div>
                    {(codeTestResult.syntax_error || codeTestResult.security_error) && (
                      <pre className="p-2.5 rounded-[6px] bg-[#F9EBEB] border border-[#E7CACA] text-[#C45D5D] font-mono text-[11px] whitespace-pre-wrap overflow-x-auto">
                        {codeTestResult.security_error || codeTestResult.syntax_error}
                      </pre>
                    )}
                    {codeTestResult.results?.length > 0 && (
                      <div className="space-y-1">
                        {codeTestResult.results.map((r) => (
                          <div
                            key={r.case}
                            className={`p-2 rounded-[6px] border font-mono text-[11px] ${
                              r.passed
                                ? 'bg-[#E8F4F0]/60 border-[#CBE4DC] text-[#25836D]'
                                : 'bg-[#F9EBEB]/60 border-[#E7CACA] text-[#C45D5D]'
                            }`}
                          >
                            Case #{r.case}: {r.passed ? 'PASS' : 'FAIL'} — Expected {JSON.stringify(r.expected)} | Got{' '}
                            {r.error ? r.error : JSON.stringify(r.actual)}
                          </div>
                        ))}
                      </div>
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

            <div
              className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE5E9] ${
                isSplitMaximized ? 'shrink-0' : ''
              }`}
            >
              {q.question_type === 'coding' ? (
                <button type="button" onClick={handleRunSampleTests} disabled={busy} className="rc-btn-secondary h-9 px-3 text-[12px]">
                  <Play className="w-3.5 h-3.5 text-[#25836D]" /> Run Sample Tests
                </button>
              ) : (
                <span className="text-[11px] text-[#657780]">You can revisit any saved question before final submit.</span>
              )}

              <button type="button" onClick={handleSaveResponse} disabled={busy} className="rc-btn-primary h-9 px-4 text-[12px]">
                <Send className="w-3.5 h-3.5" />
                <span>{busy ? 'Saving...' : 'Save & Continue'}</span>
              </button>
            </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Available Official Assessments List
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#EAF1F4] text-[#176B87] border border-[#DCE5E9] text-[11px] font-medium">
          <Award className="w-3.5 h-3.5" />
          Official Assessments · Ranked Leaderboard
        </div>
        <h2 className="text-[17px] font-semibold text-[#20313B] pt-1">
          Published Assessments for Your Applied Jobs
        </h2>
        <p className="text-[13px] text-[#657780] max-w-2xl">
          Each official assessment combines MCQs, Voice Answers, Live Coding (C, C++, Java, Python), and Written Q&amp;A. Need to warm up first? Use <strong className="text-[#20313B]">Mock Interview</strong> or <strong className="text-[#20313B]">Voice Practice</strong> — those remain private to you.
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-[8px] bg-[#F9EBEB] border border-[#E7CACA] text-[#C45D5D] text-[12px]">
          {error}
        </div>
      )}

      {loadingList ? (
        <div className="rc-panel p-6 text-center text-[13px] text-[#657780]">Loading available assessments...</div>
      ) : available.length === 0 ? (
        <div className="rc-panel p-8 text-center text-[13px] text-[#657780]">
          No published official assessments are assigned to your applied jobs yet. Apply to open jobs or practice privately in the meantime.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {available.map((a) => {
            const c = a.section_counts || {};
            return (
              <div key={a.assessment_id} className="rc-panel p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-[#657780] font-medium">{a.company} · {a.job_title}</div>
                      <h3 className="text-[15px] font-semibold text-[#20313B] mt-0.5">{a.title}</h3>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-[5px] text-[10px] font-medium uppercase tracking-wide border flex-shrink-0 ${
                        a.attempt_status === 'completed'
                          ? 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]'
                          : a.attempt_status === 'in_progress'
                          ? 'bg-[#FBF1E4] text-[#B77932] border-[#EDD8BC]'
                          : 'bg-[#EAF1F4] text-[#176B87] border-[#DCE5E9]'
                      }`}
                    >
                      {a.attempt_status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#657780] leading-relaxed">{a.description}</p>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className={`px-2 py-0.5 rounded-[5px] border font-medium ${SECTION_STYLE.mcq.pill}`}>MCQ: {c.mcq || 0}</span>
                    <span className={`px-2 py-0.5 rounded-[5px] border font-medium ${SECTION_STYLE.voice.pill}`}>Voice: {c.voice || 0}</span>
                    <span className={`px-2 py-0.5 rounded-[5px] border font-medium ${SECTION_STYLE.coding.pill}`}>Coding: {c.coding || 0}</span>
                    <span className={`px-2 py-0.5 rounded-[5px] border font-medium ${SECTION_STYLE.conversational.pill}`}>Written: {c.conversational || 0}</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#DCE5E9] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#657780] tabular-nums">
                    {a.total_points} pts · Pass: {a.passing_score}%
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
