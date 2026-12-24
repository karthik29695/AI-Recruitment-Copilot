import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  PlusCircle,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Lock,
  Send,
  ListChecks,
  Mic,
  Code2,
  MessageSquare,
} from 'lucide-react';
import {
  getJobAssessmentApi,
  updateJobAssessmentMetaApi,
  generateMixedAssessmentApi,
  addCustomAssessmentQuestionApi,
  deleteAssessmentQuestionApi,
  publishJobAssessmentApi,
  closeJobAssessmentApi,
} from '../api/assessments';

const TYPE_META = {
  mcq: { label: 'MCQ', icon: ListChecks, badge: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  voice: { label: 'Voice Answer', icon: Mic, badge: 'bg-purple-50 text-[#7C3AED] border-purple-200' },
  coding: { label: 'Python Coding', icon: Code2, badge: 'bg-emerald-50 text-[#059669] border-emerald-200' },
  conversational: { label: 'Written Q&A', icon: MessageSquare, badge: 'bg-blue-50 text-[#1D4ED8] border-blue-200' },
};

export default function AssessmentBuilderPanel({ jobs = [], selectedJobId = '', onJobChange = null, onPublished = null }) {
  const [localJobId, setLocalJobId] = useState('');
  const jobId = selectedJobId || localJobId;

  const [assessment, setAssessment] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);

  // Meta form
  const [meta, setMeta] = useState({
    title: '',
    description: '',
    difficulty: 'Mixed',
    time_limit_minutes: '',
    passing_score: 60,
  });

  // AI Mix Generator
  const [mix, setMix] = useState({
    mcq_count: 2,
    voice_count: 2,
    coding_count: 1,
    written_count: 1,
    difficulty: 'Mixed',
    use_llm: false,
    replace_existing: false,
  });

  // Custom Question Form
  const [showAddForm, setShowAddForm] = useState(false);
  const [customQ, setCustomQ] = useState({
    question_type: 'mcq',
    difficulty_level: 'Intermediate',
    points: 10,
    category: 'Custom',
    question_text: '',
    expected_topics: '',
    optA: '',
    optB: '',
    optC: '',
    optD: '',
    correct_option: 'A',
    explanation: '',
    starter_code: 'def solve(nums: list) -> int:\n    # Write your solution here\n    return sum(nums)\n',
    function_name: 'solve',
    sample_cases_json: '[{"input_args": [[1, 2, 3]], "expected": 6}]',
  });

  useEffect(() => {
    if (!jobId && jobs.length > 0) {
      setLocalJobId(String(jobs[0].job_id));
    }
  }, [jobs, jobId]);

  useEffect(() => {
    if (jobId) loadAssessment(jobId);
  }, [jobId]);

  async function loadAssessment(jid) {
    setLoading(true);
    setBanner(null);
    try {
      const data = await getJobAssessmentApi(jid);
      setAssessment(data);
      setMeta({
        title: data.title || '',
        description: data.description || '',
        difficulty: data.difficulty || 'Mixed',
        time_limit_minutes: data.time_limit_minutes || '',
        passing_score: data.passing_score ?? 60,
      });
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Could not load job assessment.' });
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveMeta(e) {
    e.preventDefault();
    if (!jobId) return;
    setBusy(true);
    setBanner(null);
    try {
      const updated = await updateJobAssessmentMetaApi(jobId, {
        title: meta.title,
        description: meta.description,
        difficulty: meta.difficulty,
        time_limit_minutes: meta.time_limit_minutes ? Number(meta.time_limit_minutes) : null,
        passing_score: Number(meta.passing_score || 60),
        require_applied: true,
      });
      setAssessment(updated);
      setBanner({ type: 'success', message: 'Assessment settings saved.' });
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Save failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateMix() {
    if (!jobId) return;
    setBusy(true);
    setBanner(null);
    try {
      const updated = await generateMixedAssessmentApi(jobId, {
        ...mix,
        mcq_count: Number(mix.mcq_count),
        voice_count: Number(mix.voice_count),
        coding_count: Number(mix.coding_count),
        written_count: Number(mix.written_count),
      });
      setAssessment(updated);
      setBanner({
        type: 'success',
        message: `Added mixed question pack! Total questions: ${updated.total_questions} (${updated.total_points} pts).`,
      });
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'AI generation failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddCustom(e) {
    e.preventDefault();
    if (!jobId || !customQ.question_text.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const payload = {
        question_type: customQ.question_type,
        difficulty_level: customQ.difficulty_level,
        points: Number(customQ.points || 10),
        category: customQ.category || 'Custom',
        question_text: customQ.question_text.trim(),
        expected_topics: customQ.expected_topics
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };

      if (customQ.question_type === 'mcq') {
        payload.options = [
          { id: 'A', text: customQ.optA || 'Option A' },
          { id: 'B', text: customQ.optB || 'Option B' },
          { id: 'C', text: customQ.optC || 'Option C' },
          { id: 'D', text: customQ.optD || 'Option D' },
        ];
        payload.correct_option = customQ.correct_option;
        payload.explanation = customQ.explanation;
      } else if (customQ.question_type === 'coding') {
        let cases = [];
        try {
          cases = JSON.parse(customQ.sample_cases_json || '[]');
        } catch {
          throw new Error('Test cases must be valid JSON array of {input_args, expected}.');
        }
        payload.starter_code = customQ.starter_code;
        payload.test_spec = {
          function_name: customQ.function_name.trim() || 'solve',
          sample_cases: cases,
          test_cases: cases,
        };
      }

      const updated = await addCustomAssessmentQuestionApi(jobId, payload);
      setAssessment(updated);
      setShowAddForm(false);
      setCustomQ((prev) => ({
        ...prev,
        question_text: '',
        expected_topics: '',
        optA: '',
        optB: '',
        optC: '',
        optD: '',
        explanation: '',
      }));
      setBanner({ type: 'success', message: 'Custom question added to official assessment.' });
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Could not add question.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteQuestion(qid) {
    setBusy(true);
    try {
      const updated = await deleteAssessmentQuestionApi(qid);
      setAssessment(updated);
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Delete failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish() {
    setBusy(true);
    setBanner(null);
    try {
      const updated = await publishJobAssessmentApi(jobId);
      setAssessment(updated);
      setBanner({
        type: 'success',
        message: 'Official assessment published! Only candidates who applied for this job can take it (1 official attempt).',
      });
      if (onPublished) onPublished(updated);
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Could not publish.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleClose() {
    setBusy(true);
    try {
      const updated = await closeJobAssessmentApi(jobId);
      setAssessment(updated);
      setBanner({ type: 'success', message: 'Assessment closed to new attempts.' });
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Could not close assessment.' });
    } finally {
      setBusy(false);
    }
  }

  if (jobs.length === 0) {
    return (
      <div className="rc-panel p-6 text-center text-[13px] text-[#64748B]">
        Post a job requisition first to author its official mixed-format assessment.
      </div>
    );
  }

  const sc = assessment?.section_counts || {};

  return (
    <div className="space-y-5">
      {/* Selector & Publish Controls */}
      <div className="rc-panel p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={jobId}
            onChange={(e) => {
              if (onJobChange) onJobChange(e.target.value);
              else setLocalJobId(e.target.value);
            }}
            className="rc-input h-9 text-[12px] min-w-[220px]"
          >
            {jobs.map((j) => (
              <option key={j.job_id} value={String(j.job_id)}>
                {j.job_title}
              </option>
            ))}
          </select>

          {assessment && (
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border uppercase ${
                assessment.status === 'published'
                  ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                  : assessment.status === 'closed'
                  ? 'bg-slate-200 text-[#475569] border-slate-300'
                  : 'bg-amber-50 text-[#D97706] border-amber-200'
              }`}
            >
              {assessment.status}
            </span>
          )}
          <span className="text-[11px] text-[#64748B]">
            Applied candidates only • 1 official attempt
          </span>
        </div>

        <div className="flex items-center gap-2">
          {assessment?.status === 'published' && (
            <button type="button" onClick={handleClose} disabled={busy} className="rc-btn-secondary h-9 px-3 text-[12px]">
              <Lock className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePublish}
            disabled={busy || !assessment?.total_questions}
            className="rc-btn-primary h-9 px-4 text-[12px]"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{assessment?.status === 'published' ? 'Update & Re-Publish' : 'Publish Official Assessment'}</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-[10px] text-[12px] flex items-center gap-2 border ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-[#059669] border-emerald-200'
              : 'bg-red-50 text-[#DC2626] border-red-200'
          }`}
        >
          {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{banner.message}</span>
        </div>
      )}

      {loading ? (
        <div className="rc-panel p-6 text-center text-[13px] text-[#64748B]">Loading assessment builder...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Meta Settings & AI Mixed Generator */}
          <div className="lg:col-span-4 space-y-4">
            <form onSubmit={handleSaveMeta} className="rc-panel p-4 space-y-2.5 text-[12px]">
              <h3 className="font-semibold text-[#111827] text-[13px]">Assessment Settings</h3>
              <input
                type="text"
                value={meta.title}
                onChange={(e) => setMeta({ ...meta, title: e.target.value })}
                placeholder="Assessment Title"
                className="rc-input h-8 text-[12px]"
              />
              <textarea
                rows={2}
                value={meta.description}
                onChange={(e) => setMeta({ ...meta, description: e.target.value })}
                placeholder="Candidate instructions..."
                className="rc-input text-[12px]"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-[#64748B]">Passing %</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={meta.passing_score}
                    onChange={(e) => setMeta({ ...meta, passing_score: e.target.value })}
                    className="rc-input h-8 text-[12px]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[#64748B]">Time Limit (min, optional)</label>
                  <input
                    type="number"
                    min="5"
                    max="240"
                    placeholder="Untimed"
                    value={meta.time_limit_minutes}
                    onChange={(e) => setMeta({ ...meta, time_limit_minutes: e.target.value })}
                    className="rc-input h-8 text-[12px]"
                  />
                </div>
              </div>
              <button type="submit" disabled={busy} className="rc-btn-secondary w-full h-8 justify-center text-[12px]">
                Save Settings
              </button>
            </form>

            <div className="rc-panel p-4 space-y-2.5 text-[12px]">
              <h3 className="font-semibold text-[#111827] text-[13px] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#2563EB]" />
                <span>Auto-Generate Mixed Pack</span>
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-[#64748B]">MCQs (10 pts)</label>
                  <input type="number" min="0" max="6" value={mix.mcq_count} onChange={(e) => setMix({ ...mix, mcq_count: e.target.value })} className="rc-input h-8 text-[12px]" />
                </div>
                <div>
                  <label className="text-[10px] text-[#64748B]">Voice Prompts (20 pts)</label>
                  <input type="number" min="0" max="4" value={mix.voice_count} onChange={(e) => setMix({ ...mix, voice_count: e.target.value })} className="rc-input h-8 text-[12px]" />
                </div>
                <div>
                  <label className="text-[10px] text-[#64748B]">Coding (30 pts)</label>
                  <input type="number" min="0" max="3" value={mix.coding_count} onChange={(e) => setMix({ ...mix, coding_count: e.target.value })} className="rc-input h-8 text-[12px]" />
                </div>
                <div>
                  <label className="text-[10px] text-[#64748B]">Written Q&amp;A (15 pts)</label>
                  <input type="number" min="0" max="4" value={mix.written_count} onChange={(e) => setMix({ ...mix, written_count: e.target.value })} className="rc-input h-8 text-[12px]" />
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#475569]">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={mix.use_llm} onChange={(e) => setMix({ ...mix, use_llm: e.target.checked })} />
                  <span>Use AI LLM</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={mix.replace_existing} onChange={(e) => setMix({ ...mix, replace_existing: e.target.checked })} />
                  <span>Replace existing</span>
                </label>
              </div>
              <button type="button" onClick={handleGenerateMix} disabled={busy} className="rc-btn-primary w-full h-8 justify-center text-[12px]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{busy ? 'Generating...' : 'Generate Mixed Assessment'}</span>
              </button>
            </div>
          </div>

          {/* Right: Question List & Custom Question Authoring */}
          <div className="lg:col-span-8 space-y-4">
            <div className="rc-panel p-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-semibold text-[#111827] text-[13px] mr-1">
                  {assessment?.total_questions || 0} Questions ({assessment?.total_points || 0} pts)
                </span>
                <span className="px-2 py-0.5 rounded border bg-cyan-50 text-cyan-700 border-cyan-200">MCQ: {sc.mcq || 0}</span>
                <span className="px-2 py-0.5 rounded border bg-purple-50 text-[#7C3AED] border-purple-200">Voice: {sc.voice || 0}</span>
                <span className="px-2 py-0.5 rounded border bg-emerald-50 text-[#059669] border-emerald-200">Coding: {sc.coding || 0}</span>
                <span className="px-2 py-0.5 rounded border bg-blue-50 text-[#1D4ED8] border-blue-200">Written: {sc.conversational || 0}</span>
              </div>

              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="rc-btn-secondary h-8 px-3 text-[12px]"
              >
                <PlusCircle className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>{showAddForm ? 'Cancel' : 'Add Custom Question'}</span>
              </button>
            </div>

            {showAddForm && (
              <form onSubmit={handleAddCustom} className="rc-panel p-4 space-y-3 border-blue-200 text-[12px]">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={customQ.question_type}
                    onChange={(e) => setCustomQ({ ...customQ, question_type: e.target.value })}
                    className="rc-input h-8 text-[12px]"
                  >
                    <option value="mcq">Technical MCQ</option>
                    <option value="voice">Voice Answer Prompt</option>
                    <option value="coding">Python Coding Challenge</option>
                    <option value="conversational">Open-Ended Written Q&amp;A</option>
                  </select>
                  <select
                    value={customQ.difficulty_level}
                    onChange={(e) => setCustomQ({ ...customQ, difficulty_level: e.target.value })}
                    className="rc-input h-8 text-[12px]"
                  >
                    <option value="Basic">Basic</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    placeholder="Points"
                    value={customQ.points}
                    onChange={(e) => setCustomQ({ ...customQ, points: e.target.value })}
                    className="rc-input h-8 text-[12px]"
                  />
                </div>

                <textarea
                  rows={2}
                  required
                  placeholder="Write your custom question prompt..."
                  value={customQ.question_text}
                  onChange={(e) => setCustomQ({ ...customQ, question_text: e.target.value })}
                  className="rc-input text-[12px]"
                />

                {customQ.question_type === 'mcq' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input type="text" required placeholder="Option A" value={customQ.optA} onChange={(e) => setCustomQ({ ...customQ, optA: e.target.value })} className="rc-input h-8 text-[12px]" />
                      <input type="text" required placeholder="Option B" value={customQ.optB} onChange={(e) => setCustomQ({ ...customQ, optB: e.target.value })} className="rc-input h-8 text-[12px]" />
                      <input type="text" required placeholder="Option C" value={customQ.optC} onChange={(e) => setCustomQ({ ...customQ, optC: e.target.value })} className="rc-input h-8 text-[12px]" />
                      <input type="text" required placeholder="Option D" value={customQ.optD} onChange={(e) => setCustomQ({ ...customQ, optD: e.target.value })} className="rc-input h-8 text-[12px]" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select value={customQ.correct_option} onChange={(e) => setCustomQ({ ...customQ, correct_option: e.target.value })} className="rc-input h-8 text-[12px]">
                        <option value="A">Correct: A</option>
                        <option value="B">Correct: B</option>
                        <option value="C">Correct: C</option>
                        <option value="D">Correct: D</option>
                      </select>
                      <input type="text" placeholder="Explanation (shown after submit)" value={customQ.explanation} onChange={(e) => setCustomQ({ ...customQ, explanation: e.target.value })} className="rc-input h-8 text-[12px] sm:col-span-2" />
                    </div>
                  </div>
                )}

                {customQ.question_type === 'coding' && (
                  <div className="space-y-2">
                    <input type="text" placeholder="Function name (e.g. solve)" value={customQ.function_name} onChange={(e) => setCustomQ({ ...customQ, function_name: e.target.value })} className="rc-input h-8 text-[12px]" />
                    <textarea rows={3} placeholder="Starter Python code" value={customQ.starter_code} onChange={(e) => setCustomQ({ ...customQ, starter_code: e.target.value })} className="rc-input font-mono text-[11px] bg-[#0F172A] text-white" />
                    <textarea rows={2} placeholder='JSON test cases: [{"input_args": [[1,2]], "expected": 3}]' value={customQ.sample_cases_json} onChange={(e) => setCustomQ({ ...customQ, sample_cases_json: e.target.value })} className="rc-input font-mono text-[11px]" />
                  </div>
                )}

                {(customQ.question_type === 'voice' || customQ.question_type === 'conversational') && (
                  <input type="text" placeholder="Expected rubric topics (comma-separated, e.g. FastAPI, caching, latency)" value={customQ.expected_topics} onChange={(e) => setCustomQ({ ...customQ, expected_topics: e.target.value })} className="rc-input h-8 text-[12px]" />
                )}

                <div className="flex justify-end">
                  <button type="submit" disabled={busy} className="rc-btn-primary h-8 px-4 text-[12px]">
                    Add Question to Assessment
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {(assessment?.questions || []).length === 0 ? (
                <div className="rc-panel p-8 text-center text-[13px] text-[#64748B]">
                  No questions added yet. Click <strong>Generate Mixed Assessment</strong> on the left or <strong>Add Custom Question</strong> above.
                </div>
              ) : (
                assessment.questions.map((q, idx) => {
                  const tm = TYPE_META[q.question_type] || TYPE_META.conversational;
                  const Icon = tm.icon;
                  return (
                    <div key={q.question_id} className="rc-panel p-4 flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-bold text-[#111827]">Q{idx + 1}</span>
                          <span className={`px-2 py-0.5 rounded border font-semibold inline-flex items-center gap-1 ${tm.badge}`}>
                            <Icon className="w-3 h-3" />
                            {tm.label}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">{q.difficulty_level}</span>
                          <span className="font-semibold text-[#111827]">{q.points} pts</span>
                          <span className="text-[#94A3B8] uppercase text-[10px]">{q.source}</span>
                        </div>
                        <p className="text-[13px] text-[#111827] leading-snug whitespace-pre-wrap">{q.question_text}</p>
                        {q.question_type === 'mcq' && q.correct_option && (
                          <div className="text-[11px] text-[#059669] font-medium">
                            Answer key: Option {q.correct_option}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteQuestion(q.question_id)}
                        disabled={busy}
                        className="p-1.5 rounded hover:bg-red-50 text-[#94A3B8] hover:text-[#DC2626]"
                        title="Remove question"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
