import React, { useState } from 'react';
import {
  Mic,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Volume2,
  Gauge,
  MessageSquare,
} from 'lucide-react';
import { fetchVoiceAudioBlobUrl } from '../api/voice';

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
      className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2563EB] hover:underline"
    >
      <Volume2 className="w-3.5 h-3.5" />
      <span>{loading ? 'Loading recording...' : 'Play voice recording'}</span>
    </button>
  );
}

function MeterBar({ label, value, colorClass = 'bg-[#2563EB]' }) {
  const pct = Math.max(0, Math.min(100, Number(value || 0)));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#475569] font-medium">{label}</span>
        <span className="font-semibold text-[#111827] tabular-nums">{pct}/100</span>
      </div>
      <div className="w-full h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
        <div className={`h-full rounded-full ${colorClass} transition-all`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/**
 * Reusable Voice Screening Report Card displaying the 3 official LLM criteria:
 *   1. Technical Knowledge
 *   2. Communication Skill
 *   3. Confidence
 * Plus speaking delivery telemetry (WPM, filler words, duration) & optional audio clip playback.
 */
export default function VoiceScreeningReportCard({ report, turns = null }) {
  const [expanded, setExpanded] = useState(false);

  if (!report) return null;

  const readinessClass =
    report.readiness_level === 'Interview Ready'
      ? 'bg-emerald-50 text-[#059669] border-emerald-200'
      : report.readiness_level === 'Promising'
      ? 'bg-blue-50 text-[#1D4ED8] border-blue-200'
      : 'bg-amber-50 text-[#D97706] border-amber-200';

  return (
    <section className="rc-panel p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <Mic className="w-4 h-4 text-[#2563EB]" />
            <h3 className="text-[15px] font-semibold text-[#111827]">AI Voice Screening Report</h3>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${readinessClass}`}>
              {report.readiness_level || 'Completed'}
            </span>
            {report.ats_status_after && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0]">
                ATS: {report.ats_status_after}
              </span>
            )}
          </div>
          <p className="text-[12px] text-[#64748B]">
            {report.candidate_name} • {report.job_title} • Difficulty: {report.difficulty} • Engine:{' '}
            <span className="font-medium text-[#334155]">{report.scoring_engine || 'voice_local+minilm'}</span>
          </p>
        </div>

        <div className="text-right">
          <div className="text-[26px] font-bold text-[#111827] leading-none tabular-nums">
            {report.overall_score ?? 0}
            <span className="text-[13px] font-medium text-[#64748B]">/100</span>
          </div>
          <div className="text-[11px] font-medium text-[#059669] mt-0.5">
            {report.hiring_recommendation || 'Reviewed'}
          </div>
        </div>
      </div>

      {/* 3-Criteria Score Bars + Delivery Telemetry */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <div className="md:col-span-7 space-y-2.5">
          <MeterBar label="1. Technical Knowledge" value={report.technical_knowledge_score} colorClass="bg-[#2563EB]" />
          <MeterBar label="2. Communication Skill" value={report.communication_skill_score} colorClass="bg-[#059669]" />
          <MeterBar label="3. Confidence" value={report.confidence_score} colorClass="bg-[#7C3AED]" />
        </div>

        <div className="md:col-span-5 grid grid-cols-3 gap-2">
          <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-center">
            <Gauge className="w-3.5 h-3.5 text-[#2563EB] mx-auto mb-1" />
            <div className="text-[15px] font-semibold text-[#111827] tabular-nums">{report.avg_wpm ?? 0}</div>
            <div className="text-[10px] text-[#64748B]">Avg WPM</div>
          </div>
          <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-center">
            <MessageSquare className="w-3.5 h-3.5 text-[#D97706] mx-auto mb-1" />
            <div className="text-[15px] font-semibold text-[#111827] tabular-nums">{report.total_filler_words ?? 0}</div>
            <div className="text-[10px] text-[#64748B]">Fillers</div>
          </div>
          <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-center">
            <Mic className="w-3.5 h-3.5 text-[#059669] mx-auto mb-1" />
            <div className="text-[15px] font-semibold text-[#111827] tabular-nums">
              {Math.round(report.total_duration_seconds || 0)}s
            </div>
            <div className="text-[10px] text-[#64748B]">Duration</div>
          </div>
        </div>
      </div>

      {report.summary && (
        <p className="text-[13px] text-[#334155] leading-relaxed bg-[#F8FAFC] p-3 rounded-[8px] border border-[#E2E8F0]">
          {report.summary}
        </p>
      )}

      {(report.strengths?.length > 0 || report.improvement_areas?.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
          {report.strengths?.length > 0 && (
            <div className="p-3 rounded-[8px] bg-emerald-50/60 border border-emerald-200 space-y-1">
              <div className="font-semibold text-[#059669] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Voice Strengths</span>
              </div>
              {report.strengths.map((s, idx) => (
                <p key={idx} className="text-[#334155]">• {s}</p>
              ))}
            </div>
          )}
          {report.improvement_areas?.length > 0 && (
            <div className="p-3 rounded-[8px] bg-amber-50/60 border border-amber-200 space-y-1">
              <div className="font-semibold text-[#D97706] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Coaching Areas</span>
              </div>
              {report.improvement_areas.map((a, idx) => (
                <p key={idx} className="text-[#334155]">• {a}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {Array.isArray(turns) && turns.length > 0 && (
        <div className="pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-[12px] font-semibold text-[#2563EB] inline-flex items-center gap-1"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{expanded ? 'Hide Spoken Transcripts' : `View Spoken Transcripts (${turns.length})`}</span>
          </button>

          {expanded && (
            <div className="mt-3 space-y-3">
              {turns.map((t, idx) => (
                <div key={t.turn_id || idx} className="p-3.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-[12px]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-[#111827]">
                      Q{idx + 1}. {t.question_text}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] font-semibold text-[#2563EB] tabular-nums flex-shrink-0">
                      {t.turn_score ?? 0}/100
                    </span>
                  </div>
                  <p className="text-[#334155] italic bg-white p-2.5 rounded border border-[#E2E8F0]">
                    "{t.transcript_text || 'Not answered'}"
                  </p>
                  {t.has_audio && t.audio_url && <AudioClipPlayer audioUrl={t.audio_url} />}
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#475569]">
                    <span>Technical: <strong>{t.technical_knowledge_score ?? 0}</strong></span>
                    <span>Communication: <strong>{t.communication_skill_score ?? 0}</strong></span>
                    <span>Confidence: <strong>{t.confidence_score ?? 0}</strong></span>
                    <span>• {t.wpm ?? 0} WPM</span>
                    <span>• {t.filler_word_count ?? 0} fillers</span>
                  </div>
                  {t.feedback && <p className="text-[#475569]">{t.feedback}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
