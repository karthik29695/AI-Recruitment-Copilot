import React, { useEffect, useState } from 'react';
import {
  Award,
  Eye,
  RotateCcw,
  Users,
  CheckCircle2,
  X,
  Volume2,
  RefreshCw,
} from 'lucide-react';
import {
  getJobLeaderboardApi,
  getOfficialAttemptApi,
  resetOfficialAttemptApi,
  fetchProtectedAudioUrl,
} from '../api/assessments';
import { updateHRCandidateStatusApi } from '../api/hr';

function AudioButton({ audioUrl }) {
  const [url, setUrl] = useState(null);
  async function load() {
    try {
      const obj = await fetchProtectedAudioUrl(audioUrl);
      setUrl(obj);
    } catch {}
  }
  if (url) return <audio controls src={url} className="w-full h-8 mt-1.5" />;
  return (
    <button type="button" onClick={load} className="inline-flex items-center gap-1 text-[11px] text-[#7C3AED] hover:underline mt-1">
      <Volume2 className="w-3.5 h-3.5" />
      Play voice clip
    </button>
  );
}

export default function AssessmentLeaderboardPanel({ jobs = [], selectedJobId = '', onJobChange = null, onStatusChanged = null }) {
  const [localJobId, setLocalJobId] = useState('');
  const jobId = selectedJobId || localJobId;

  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!jobId && jobs.length > 0) setLocalJobId(String(jobs[0].job_id));
  }, [jobs, jobId]);

  useEffect(() => {
    if (jobId) loadLeaderboard(jobId);
  }, [jobId]);

  async function loadLeaderboard(jid) {
    setLoading(true);
    setMsg('');
    try {
      const res = await getJobLeaderboardApi(jid);
      setBoard(res);
    } catch (err) {
      setMsg(err.message || 'Could not load leaderboard.');
    } finally {
      setLoading(false);
    }
  }

  async function handleInspect(attemptId) {
    try {
      const res = await getOfficialAttemptApi(attemptId);
      setDetail(res);
    } catch (err) {
      setMsg(err.message || 'Failed to load attempt breakdown.');
    }
  }

  async function handleReset(attemptId, name) {
    try {
      await resetOfficialAttemptApi(attemptId);
      setMsg(`Reset official attempt for ${name}. They can now retake it.`);
      setDetail(null);
      await loadLeaderboard(jobId);
    } catch (err) {
      setMsg(err.message || 'Could not reset attempt.');
    }
  }

  async function handleDecision(matchId, newStatus, name) {
    if (!matchId) return;
    try {
      await updateHRCandidateStatusApi(matchId, newStatus);
      setMsg(`Updated ${name} to '${newStatus}'.`);
      await loadLeaderboard(jobId);
      if (onStatusChanged) onStatusChanged();
    } catch (err) {
      setMsg(err.message || 'Status update failed.');
    }
  }

  if (jobs.length === 0) {
    return (
      <div className="rc-panel p-6 text-center text-[13px] text-[#64748B]">
        Post a job requisition and publish an official assessment to populate the ranked leaderboard.
      </div>
    );
  }

  const entries = board?.entries || [];

  return (
    <div className="space-y-5">
      <div className="rc-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <select
            value={jobId}
            onChange={(e) => {
              if (onJobChange) onJobChange(e.target.value);
              else setLocalJobId(e.target.value);
              setDetail(null);
            }}
            className="rc-input h-9 text-[12px] min-w-[220px]"
          >
            {jobs.map((j) => (
              <option key={j.job_id} value={String(j.job_id)}>
                {j.job_title}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-[#64748B]">
            Official published assessment results only (practice mocks excluded)
          </span>
        </div>

        <button type="button" onClick={() => loadLeaderboard(jobId)} className="rc-btn-secondary h-8 px-3 text-[12px]">
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {msg && (
        <div className="p-3 rounded-[8px] bg-blue-50 border border-blue-200 text-[#1D4ED8] text-[12px]">
          {msg}
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rc-card p-4">
          <div className="flex items-center justify-between text-[11px] uppercase text-[#64748B] font-semibold">
            <span>Completed Official Runs</span>
            <Users className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div className="text-[24px] font-semibold text-[#111827] mt-1 tabular-nums">
            {board?.total_completed ?? 0}
          </div>
        </div>
        <div className="rc-card p-4">
          <div className="flex items-center justify-between text-[11px] uppercase text-[#64748B] font-semibold">
            <span>Average Composite Score</span>
            <Award className="w-4 h-4 text-[#059669]" />
          </div>
          <div className="text-[24px] font-semibold text-[#059669] mt-1 tabular-nums">
            {board?.avg_score ?? 0}%
          </div>
        </div>
        <div className="rc-card p-4">
          <div className="flex items-center justify-between text-[11px] uppercase text-[#64748B] font-semibold">
            <span>Pass Rate</span>
            <CheckCircle2 className="w-4 h-4 text-[#7C3AED]" />
          </div>
          <div className="text-[24px] font-semibold text-[#7C3AED] mt-1 tabular-nums">
            {board?.pass_rate_pct ?? 0}%
          </div>
        </div>
      </div>

      {/* Leaderboard Table */}
      <div className="rc-panel p-5 space-y-3">
        <h3 className="text-[14px] font-semibold text-[#111827] pb-2 border-b border-[#E2E8F0]">
          Official Candidate Leaderboard — {board?.job_title || ''}
        </h3>

        {loading ? (
          <p className="text-[12px] text-[#64748B]">Loading leaderboard...</p>
        ) : entries.length === 0 ? (
          <p className="text-[12px] text-[#64748B]">
            No candidates have completed the official assessment for this role yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="text-[#64748B] uppercase text-[10px] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 pr-2">Rank</th>
                  <th className="py-2 pr-3">Candidate</th>
                  <th className="py-2 pr-3">Overall</th>
                  <th className="py-2 pr-2">MCQ</th>
                  <th className="py-2 pr-2">Voice</th>
                  <th className="py-2 pr-2">Coding</th>
                  <th className="py-2 pr-2">Written</th>
                  <th className="py-2 pr-3">Stage</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {entries.map((e) => (
                  <tr key={e.attempt_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 pr-2 font-bold text-[#111827] tabular-nums">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] ${
                          e.rank === 1
                            ? 'bg-amber-100 text-amber-800 border border-amber-300'
                            : 'bg-[#F1F5F9] text-[#475569]'
                        }`}
                      >
                        {e.rank}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-[#111827]">{e.candidate_name}</div>
                      <div className="text-[11px] text-[#64748B]">{e.candidate_email}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="font-bold text-[#2563EB] text-[14px] tabular-nums">{e.overall_score}%</span>
                      <div className="text-[10px] text-[#64748B]">{e.total_points_earned}/{e.total_points_possible} pts</div>
                    </td>
                    <td className="py-2.5 pr-2 tabular-nums">{e.mcq_score != null ? `${e.mcq_score}%` : '—'}</td>
                    <td className="py-2.5 pr-2 tabular-nums">{e.voice_score != null ? `${e.voice_score}%` : '—'}</td>
                    <td className="py-2.5 pr-2 tabular-nums">{e.coding_score != null ? `${e.coding_score}%` : '—'}</td>
                    <td className="py-2.5 pr-2 tabular-nums">{e.written_score != null ? `${e.written_score}%` : '—'}</td>
                    <td className="py-2.5 pr-3">
                      <span className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#334155] text-[11px] font-medium">
                        {e.match_status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                      <button type="button" onClick={() => handleInspect(e.attempt_id)} className="text-[#2563EB] font-medium hover:underline inline-flex items-center gap-0.5">
                        <Eye className="w-3.5 h-3.5" /> Review
                      </button>
                      {e.match_id && (
                        <>
                          <button type="button" onClick={() => handleDecision(e.match_id, 'Shortlisted', e.candidate_name)} className="text-[#059669] font-medium hover:underline">
                            Shortlist
                          </button>
                          <button type="button" onClick={() => handleDecision(e.match_id, 'Hired', e.candidate_name)} className="text-[#111827] font-semibold hover:underline">
                            Hire
                          </button>
                        </>
                      )}
                      <button type="button" onClick={() => handleReset(e.attempt_id, e.candidate_name)} className="text-[#D97706] hover:underline inline-flex items-center gap-0.5" title="Reset attempt so candidate can retake">
                        <RotateCcw className="w-3 h-3" /> Retake
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inspect Full Mixed-Format Response Breakdown */}
      {detail && (
        <div className="rc-panel p-5 space-y-4 border-blue-200">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
            <div>
              <h4 className="text-[15px] font-semibold text-[#111827]">
                {detail.candidate_name} — Official Assessment Breakdown ({detail.overall_score}%)
              </h4>
              <p className="text-[12px] text-[#64748B]">{detail.summary}</p>
            </div>
            <button type="button" onClick={() => setDetail(null)} className="rc-btn-secondary h-7 px-2 text-[11px]">
              <X className="w-3.5 h-3.5" /> Close
            </button>
          </div>

          <div className="space-y-3">
            {(detail.questions || []).map((q, idx) => {
              const r = (detail.responses || []).find((x) => x.question_id === q.question_id);
              return (
                <div key={q.question_id} className="p-3.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5 text-[12px]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-[#111827]">
                      Q{idx + 1} [{q.question_type.toUpperCase()}]: {q.question_text}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] font-semibold text-[#2563EB] flex-shrink-0">
                      {r ? `${r.points_earned}/${q.points} pts` : `0/${q.points} pts`}
                    </span>
                  </div>
                  {r ? (
                    <>
                      <div className="p-2 rounded bg-white border border-[#E2E8F0] font-mono text-[11px] whitespace-pre-wrap text-[#334155]">
                        {r.transcript_text || r.answer_text || '(empty)'}
                      </div>
                      {r.has_audio && r.audio_url && <AudioButton audioUrl={r.audio_url} />}
                      {r.execution_result && (
                        <div className="text-[11px] font-semibold text-[#059669]">
                          Tests Passed: {r.execution_result.passed_count}/{r.execution_result.total_count}
                        </div>
                      )}
                      {r.feedback && <p className="text-[#475569]">{r.feedback}</p>}
                    </>
                  ) : (
                    <p className="text-[#94A3B8] italic">Not answered.</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
