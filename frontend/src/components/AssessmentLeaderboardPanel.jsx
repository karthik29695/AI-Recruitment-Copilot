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
    <button type="button" onClick={load} className="inline-flex items-center gap-1 text-[11px] font-medium text-[#176B87] hover:text-[#10566F] hover:underline mt-1">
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
      <div className="rc-panel p-6 text-center text-[13px] text-[#657780]">
        Post a job requisition and publish an official assessment to populate the ranked leaderboard.
      </div>
    );
  }

  const entries = board?.entries || [];

  return (
    <div className="space-y-5">
      <div className="rc-panel px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={jobId}
            onChange={(e) => {
              if (onJobChange) onJobChange(e.target.value);
              else setLocalJobId(e.target.value);
              setDetail(null);
            }}
            className="rc-input h-9 text-[12px] w-auto min-w-[220px]"
          >
            {jobs.map((j) => (
              <option key={j.job_id} value={String(j.job_id)}>
                {j.job_title}
              </option>
            ))}
          </select>
          <span className="text-[12px] text-[#657780]">
            Official published assessment results only (practice mocks excluded)
          </span>
        </div>

        <button type="button" onClick={() => loadLeaderboard(jobId)} className="rc-btn-secondary h-8 px-3 text-[12px]">
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {msg && (
        <div className="px-4 py-2.5 rounded-[8px] bg-[#EAF1F4] border border-[#DCE5E9] text-[#176B87] text-[12px]">
          {msg}
        </div>
      )}

      {/* Summary KPIs */}
      <div className="rc-metric-strip grid-cols-1 sm:grid-cols-3">
        <div className="px-5 py-4">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[#657780] font-medium">
            <span>Completed Official Runs</span>
            <Users className="w-3.5 h-3.5 text-[#91A0A8]" />
          </div>
          <div className="text-[22px] font-semibold text-[#20313B] mt-1 tabular-nums">
            {board?.total_completed ?? 0}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[#657780] font-medium">
            <span>Average Composite Score</span>
            <Award className="w-3.5 h-3.5 text-[#91A0A8]" />
          </div>
          <div className="text-[22px] font-semibold text-[#176B87] mt-1 tabular-nums">
            {board?.avg_score ?? 0}%
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[#657780] font-medium">
            <span>Pass Rate</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-[#91A0A8]" />
          </div>
          <div className="text-[22px] font-semibold text-[#25836D] mt-1 tabular-nums">
            {board?.pass_rate_pct ?? 0}%
          </div>
        </div>
      </div>

      {/* Leaderboard Table */}
      <div className="rc-panel overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE5E9]">
          <h3 className="text-[14px] font-semibold text-[#20313B]">
            Official Candidate Leaderboard — {board?.job_title || ''}
          </h3>
        </div>

        {loading ? (
          <p className="p-5 text-[12px] text-[#657780]">Loading leaderboard...</p>
        ) : entries.length === 0 ? (
          <p className="p-5 text-[12px] text-[#657780]">
            No candidates have completed the official assessment for this role yet.
          </p>
        ) : (
          <div className="overflow-x-auto rc-scroll">
            <table className="rc-table text-[12px]">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Candidate</th>
                  <th>Overall</th>
                  <th>MCQ</th>
                  <th>Voice</th>
                  <th>Coding</th>
                  <th>Written</th>
                  <th>Stage</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.attempt_id}>
                    <td className="font-semibold text-[#20313B] tabular-nums">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-[6px] text-[11px] border ${
                          e.rank === 1
                            ? 'bg-[#FFF0E8] text-[#8C4422] border-[#FFD6C0]'
                            : 'bg-[#EAF1F4] text-[#657780] border-[#DCE5E9]'
                        }`}
                      >
                        {e.rank}
                      </span>
                    </td>
                    <td>
                      <div className="font-semibold text-[#20313B]">{e.candidate_name}</div>
                      <div className="text-[11px] text-[#657780]">{e.candidate_email}</div>
                    </td>
                    <td>
                      <span className="font-semibold text-[#176B87] text-[13px] tabular-nums">{e.overall_score}%</span>
                      <div className="text-[10px] text-[#657780] tabular-nums">{e.total_points_earned}/{e.total_points_possible} pts</div>
                    </td>
                    <td className="tabular-nums">{e.mcq_score != null ? `${e.mcq_score}%` : '—'}</td>
                    <td className="tabular-nums">{e.voice_score != null ? `${e.voice_score}%` : '—'}</td>
                    <td className="tabular-nums">{e.coding_score != null ? `${e.coding_score}%` : '—'}</td>
                    <td className="tabular-nums">{e.written_score != null ? `${e.written_score}%` : '—'}</td>
                    <td>
                      <span className="rc-tag">
                        {e.match_status}
                      </span>
                    </td>
                    <td className="text-right whitespace-nowrap space-x-2.5">
                      <button type="button" onClick={() => handleInspect(e.attempt_id)} className="text-[#176B87] font-medium hover:text-[#10566F] hover:underline inline-flex items-center gap-0.5">
                        <Eye className="w-3.5 h-3.5" /> Review
                      </button>
                      {e.match_id && (
                        <>
                          <button type="button" onClick={() => handleDecision(e.match_id, 'Shortlisted', e.candidate_name)} className="text-[#25836D] font-medium hover:underline">
                            Shortlist
                          </button>
                          <button type="button" onClick={() => handleDecision(e.match_id, 'Hired', e.candidate_name)} className="text-[#20313B] font-semibold hover:underline">
                            Hire
                          </button>
                        </>
                      )}
                      <button type="button" onClick={() => handleReset(e.attempt_id, e.candidate_name)} className="text-[#B77932] hover:underline inline-flex items-center gap-0.5" title="Reset attempt so candidate can retake">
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
        <div className="rc-panel overflow-hidden border-[#C4D2D8]">
          <div className="px-5 py-4 flex items-start justify-between gap-2 border-b border-[#DCE5E9] bg-[#F7F9FA]">
            <div>
              <h4 className="text-[15px] font-semibold text-[#20313B]">
                {detail.candidate_name} — Official Assessment Breakdown ({detail.overall_score}%)
              </h4>
              <p className="text-[12px] text-[#657780] mt-0.5">{detail.summary}</p>
            </div>
            <button type="button" onClick={() => setDetail(null)} className="rc-btn-secondary h-8 px-2.5 text-[11px]">
              <X className="w-3.5 h-3.5" /> Close
            </button>
          </div>

          <div className="divide-y divide-[#DCE5E9]">
            {(detail.questions || []).map((q, idx) => {
              const r = (detail.responses || []).find((x) => x.question_id === q.question_id);
              return (
                <div key={q.question_id} className="px-5 py-4 space-y-2 text-[12px]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="font-semibold text-[#20313B]">
                      Q{idx + 1} [{q.question_type.toUpperCase()}]: {q.question_text}
                    </div>
                    <span className="px-2 py-0.5 rounded-[6px] bg-[#EAF1F4] border border-[#DCE5E9] font-semibold text-[#176B87] flex-shrink-0 tabular-nums">
                      {r ? `${r.points_earned}/${q.points} pts` : `0/${q.points} pts`}
                    </span>
                  </div>
                  {r ? (
                    <>
                      <div className="p-2.5 rounded-[8px] bg-[#F7F9FA] border border-[#DCE5E9] font-mono text-[11px] whitespace-pre-wrap text-[#20313B]">
                        {r.transcript_text || r.answer_text || '(empty)'}
                      </div>
                      {r.has_audio && r.audio_url && <AudioButton audioUrl={r.audio_url} />}
                      {r.execution_result && (
                        <div className="text-[11px] font-medium text-[#25836D]">
                          Tests Passed: {r.execution_result.passed_count}/{r.execution_result.total_count}
                        </div>
                      )}
                      {r.feedback && <p className="text-[#657780]">{r.feedback}</p>}
                    </>
                  ) : (
                    <p className="text-[#91A0A8] italic">Not answered.</p>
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
