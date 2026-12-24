import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Volume2,
} from 'lucide-react';
import { fetchVoiceAudioBlobUrl } from '../api/voice';
import ScoreBar from './ScoreBar';

function AudioClipPlayer({ audioUrl }) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [loading, setLoading] = useState(false);

  async function handleLoad() {
    if (blobUrl) return;
    setLoading(true);
    try {
      const url = await fetchVoiceAudioBlobUrl(audioUrl);
      setBlobUrl(url);
    } catch {
      // Ignore if clip missing
    } finally {
      setLoading(false);
    }
  }

  if (blobUrl) {
    return <audio controls src={blobUrl} className="w-full h-8 mt-2" />;
  }

  return (
    <button
      type="button"
      onClick={handleLoad}
      disabled={loading}
      className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#176B87] hover:underline"
    >
      <Volume2 className="w-3.5 h-3.5" />
      <span>{loading ? 'Loading recording...' : 'Play voice recording'}</span>
    </button>
  );
}

/**
 * Reusable Voice Screening Report Card (Ocean Blue × Cloud Gray × Papaya).
 */
export default function VoiceScreeningReportCard({ report, turns = null }) {
  const [expanded, setExpanded] = useState(false);

  if (!report) return null;

  const readinessClass =
    report.readiness_level === 'Interview Ready'
      ? 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]'
      : report.readiness_level === 'Promising'
      ? 'bg-[#EAF1F4] text-[#176B87] border-[#D0DFE5]'
      : 'bg-[#FBF1E4] text-[#B77932] border-[#EDD8BC]';

  return (
    <section className="rc-panel p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-[#DCE5E9]">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-[15px] font-semibold text-[#20313B]">Voice Screening Report</h3>
            <span className={`px-2 py-0.5 rounded-[6px] text-[11px] font-medium border ${readinessClass}`}>
              {report.readiness_level || 'Completed'}
            </span>
            {report.ats_status_after && (
              <span className="px-2 py-0.5 rounded-[6px] text-[11px] font-medium bg-[#EAF1F4] text-[#176B87] border border-[#D0DFE5]">
                ATS: {report.ats_status_after}
              </span>
            )}
          </div>
          <p className="text-[12px] text-[#657780]">
            {report.candidate_name} · {report.job_title} · {report.difficulty} ·{' '}
            <span className="font-mono text-[11px]">{report.scoring_engine || 'voice_local+minilm'}</span>
          </p>
        </div>

        <div className="px-3 py-1 rounded-[8px] bg-[#EAF1F4] border border-[#DCE5E9] text-right tabular-nums">
          <div className="text-[18px] font-semibold text-[#176B87] leading-tight">
            {report.overall_score ?? 0}
            <span className="text-[12px] font-normal text-[#657780]">/100</span>
          </div>
          <div className="text-[11px] font-medium text-[#657780]">
            {report.hiring_recommendation || 'Reviewed'}
          </div>
        </div>
      </div>

      {/* 3-Criteria Score Bars + Delivery Telemetry Strip */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-7 space-y-2.5">
          <ScoreBar label="Technical Knowledge" value={report.technical_knowledge_score} suffix="/100" tone="ocean" />
          <ScoreBar label="Communication Skill" value={report.communication_skill_score} suffix="/100" tone="success" />
          <ScoreBar label="Confidence" value={report.confidence_score} suffix="/100" tone="papaya" />
        </div>

        <div className="md:col-span-5 grid grid-cols-3 divide-x divide-[#DCE5E9] border border-[#DCE5E9] rounded-[8px] bg-[#F7F9FA]">
          <div className="p-2.5 text-center">
            <div className="text-[15px] font-semibold text-[#20313B] tabular-nums">{report.avg_wpm ?? 0}</div>
            <div className="text-[10px] text-[#657780]">Avg WPM</div>
          </div>
          <div className="p-2.5 text-center">
            <div className="text-[15px] font-semibold text-[#20313B] tabular-nums">{report.total_filler_words ?? 0}</div>
            <div className="text-[10px] text-[#657780]">Fillers</div>
          </div>
          <div className="p-2.5 text-center">
            <div className="text-[15px] font-semibold text-[#20313B] tabular-nums">
              {Math.round(report.total_duration_seconds || 0)}s
            </div>
            <div className="text-[10px] text-[#657780]">Duration</div>
          </div>
        </div>
      </div>

      {report.summary && (
        <p className="text-[12px] text-[#657780] leading-relaxed bg-[#F7F9FA] p-3 rounded-[8px] border border-[#DCE5E9]">
          {report.summary}
        </p>
      )}

      {(report.strengths?.length > 0 || report.improvement_areas?.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12px] pt-2 border-t border-[#DCE5E9]">
          {report.strengths?.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#25836D] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Voice Strengths</span>
              </div>
              {report.strengths.map((s, idx) => (
                <p key={idx} className="text-[#20313B]">• {s}</p>
              ))}
            </div>
          )}
          {report.improvement_areas?.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#B77932] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Coaching Areas</span>
              </div>
              {report.improvement_areas.map((a, idx) => (
                <p key={idx} className="text-[#20313B]">• {a}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {Array.isArray(turns) && turns.length > 0 && (
        <div className="pt-2 border-t border-[#DCE5E9]">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-[12px] font-medium text-[#176B87] hover:text-[#10566F] inline-flex items-center gap-1"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{expanded ? 'Hide spoken transcripts' : `View spoken transcripts (${turns.length})`}</span>
          </button>

          {expanded && (
            <div className="mt-3 divide-y divide-[#DCE5E9] border border-[#DCE5E9] rounded-[8px] overflow-hidden">
              {turns.map((t, idx) => (
                <div key={t.turn_id || idx} className="p-3.5 bg-white space-y-2 text-[12px]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-[#20313B]">
                      Q{idx + 1}. {t.question_text}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-[#EAF1F4] font-semibold text-[#176B87] tabular-nums flex-shrink-0">
                      {t.turn_score ?? 0}/100
                    </span>
                  </div>
                  <p className="text-[#20313B] bg-[#F7F9FA] p-2.5 rounded border border-[#DCE5E9]">
                    "{t.transcript_text || 'Not answered'}"
                  </p>
                  {t.has_audio && t.audio_url && <AudioClipPlayer audioUrl={t.audio_url} />}
                  <div className="flex flex-wrap gap-3 text-[11px] text-[#657780]">
                    <span>Technical: <strong className="text-[#20313B]">{t.technical_knowledge_score ?? 0}</strong></span>
                    <span>Communication: <strong className="text-[#20313B]">{t.communication_skill_score ?? 0}</strong></span>
                    <span>Confidence: <strong className="text-[#20313B]">{t.confidence_score ?? 0}</strong></span>
                    <span>{t.wpm ?? 0} WPM</span>
                    <span>{t.filler_word_count ?? 0} fillers</span>
                  </div>
                  {t.feedback && <p className="text-[#657780]">{t.feedback}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
