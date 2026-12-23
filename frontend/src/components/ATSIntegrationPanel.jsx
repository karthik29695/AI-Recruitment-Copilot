import React, { useEffect, useState } from 'react';
import {
  Link2,
  PlusCircle,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Download,
  Activity,
  ToggleLeft,
  ToggleRight,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  UserPlus,
  ArrowRightLeft,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import {
  listATSProvidersApi,
  listATSConnectionsApi,
  createATSConnectionApi,
  toggleATSConnectionApi,
  batchSyncJobToATSApi,
  importCandidateFromATSApi,
  simulateATSWebhookApi,
  listATSSyncLogsApi,
  listATSPipelineMatchesApi,
  exportATSPipelineCsvApi,
} from '../api/ats';

const INTERNAL_ATS_PRESET = {
  id: 'internal_ats',
  name: 'Internal Enterprise ATS',
  desc: 'Active by default — free local stage tracking, post-interview auto-shortlisting, CSV export, and audit logs.',
};

const EXTERNAL_PRESETS = [
  {
    id: 'greenhouse',
    name: 'Greenhouse ATS',
    desc: 'Sync candidates & scorecards to Greenhouse via Harvest/Webhook URL + API Key',
    urlPlaceholder: 'https://hooks.yourcompany.com/greenhouse-ingest',
    tokenPlaceholder: 'Greenhouse API Key / Bearer Secret',
  },
  {
    id: 'lever',
    name: 'Lever ATS',
    desc: 'Push opportunities & interview notes to Lever via Webhook/API credentials',
    urlPlaceholder: 'https://hooks.yourcompany.com/lever-ingest',
    tokenPlaceholder: 'Lever API Token / Signing Secret',
  },
  {
    id: 'workday',
    name: 'Workday Recruiting',
    desc: 'Sync recruiting prospects & disposition stages using Workday endpoint + token',
    urlPlaceholder: 'https://hooks.yourcompany.com/workday-recruiting',
    tokenPlaceholder: 'Workday OAuth Bearer Token',
  },
  {
    id: 'zoho_recruit',
    name: 'Zoho Recruit',
    desc: 'Sync Candidate modules & Interview_Score using Zoho Recruit credentials',
    urlPlaceholder: 'https://hooks.yourcompany.com/zoho-recruit',
    tokenPlaceholder: 'Zoho OAuth / Webhook Token',
  },
];

/**
 * User-friendly, 100% Free & Zero-Webhook-Required ATS Integration Panel:
 * - 1-click toggle cards for Greenhouse, Lever, Workday, Zoho Recruit & Internal ATS (no paid keys needed)
 * - 1-click Export CSV compatible with every ATS platform
 * - Friendly Candidate+Job dropdown stage management (no raw numeric DB IDs)
 * - Optional collapsed Custom Webhook section for developers
 */
export default function ATSIntegrationPanel({ jobs = [], onDataSynced = null }) {
  const [providers, setProviders] = useState([]);
  const [connections, setConnections] = useState([]);
  const [pipelineMatches, setPipelineMatches] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);

  const [connectingProvider, setConnectingProvider] = useState(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [editingProviderId, setEditingProviderId] = useState(null);
  const [credForm, setCredForm] = useState({ webhook_url: '', api_key: '' });

  // Batch sync job
  const [selectedSyncJobId, setSelectedSyncJobId] = useState('');
  const [syncingBatch, setSyncingBatch] = useState(false);

  // Friendly Stage Update (using Candidate+Role dropdown instead of raw Match ID)
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [stageTargetProvider, setStageTargetProvider] = useState('greenhouse');
  const [newStage, setNewStage] = useState('Interview Scheduled');
  const [updatingStage, setUpdatingStage] = useState(false);

  // Quick Add / Import Candidate Profile
  const [importForm, setImportForm] = useState({
    provider: 'zoho_recruit',
    name: '',
    email: '',
    skills: '',
    experience: '2 years',
    job_id: '',
  });
  const [importing, setImporting] = useState(false);

  // Optional collapsed custom webhook setup (hidden from non-technical users by default)
  const [showAdvancedWebhook, setShowAdvancedWebhook] = useState(false);
  const [webhookForm, setWebhookForm] = useState({
    display_name: 'Custom External ATS',
    webhook_url: '',
    api_key: '',
  });
  const [savingWebhook, setSavingWebhook] = useState(false);

  useEffect(() => {
    loadATSState();
  }, []);

  useEffect(() => {
    if (jobs.length > 0 && !selectedSyncJobId) {
      setSelectedSyncJobId(String(jobs[0].job_id));
      setImportForm((prev) => ({ ...prev, job_id: prev.job_id || String(jobs[0].job_id) }));
    }
  }, [jobs, selectedSyncJobId]);

  useEffect(() => {
    if (pipelineMatches.length > 0 && !selectedMatchId) {
      setSelectedMatchId(String(pipelineMatches[0].match_id));
    }
  }, [pipelineMatches, selectedMatchId]);

  async function loadATSState() {
    setLoading(true);
    try {
      const [prov, conns, matchesList, syncLogs] = await Promise.all([
        listATSProvidersApi(),
        listATSConnectionsApi(),
        listATSPipelineMatchesApi(),
        listATSSyncLogsApi(30),
      ]);
      setProviders(prov || []);
      setConnections(conns || []);
      setPipelineMatches(matchesList || []);
      setLogs(syncLogs || []);
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Failed to load ATS integration state.' });
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleConnector(preset) {
    setConnectingProvider(preset.id);
    setBanner(null);
    try {
      const existing = connections.find((c) => c.provider === preset.id);
      if (existing) {
        await toggleATSConnectionApi(existing.connection_id);
        setBanner({
          type: 'success',
          message: `${preset.name} is now ${existing.is_active ? 'paused' : 'active'}.`,
        });
      } else {
        await createATSConnectionApi({
          provider: preset.id,
          display_name: preset.name,
          webhook_url: null,
          api_key: null,
          auto_sync_after_interview: true,
        });
        setBanner({
          type: 'success',
          message:
            preset.id === 'internal_ats'
              ? 'Internal Enterprise ATS activated (100% free built-in pipeline).'
              : `${preset.name} enabled in local Sandbox Mode (add org credentials anytime for live delivery).`,
        });
      }
      await loadATSState();
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Could not update ATS connector.' });
    } finally {
      setConnectingProvider(null);
    }
  }

  function openCredentialEditor(preset, existing) {
    if (editingProviderId === preset.id) {
      setEditingProviderId(null);
      return;
    }
    setEditingProviderId(preset.id);
    setCredForm({
      webhook_url: existing?.webhook_url || '',
      api_key: '',
    });
  }

  async function handleSaveProviderCredentials(e, preset) {
    e.preventDefault();
    if (!credForm.webhook_url.trim()) return;
    setConnectingProvider(preset.id);
    setBanner(null);
    try {
      await createATSConnectionApi({
        provider: preset.id,
        display_name: preset.name,
        webhook_url: credForm.webhook_url.trim(),
        api_key: credForm.api_key.trim() || null,
        auto_sync_after_interview: true,
      });
      setBanner({
        type: 'success',
        message: `${preset.name} connected with your organization credentials (live outbound HTTP sync active).`,
      });
      setEditingProviderId(null);
      setCredForm({ webhook_url: '', api_key: '' });
      await loadATSState();
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Could not save provider credentials.' });
    } finally {
      setConnectingProvider(null);
    }
  }

  async function handleExportCSV() {
    setExportingCsv(true);
    setBanner(null);
    try {
      const csvText = await exportATSPipelineCsvApi();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ats_candidate_pipeline.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBanner({
        type: 'success',
        message: 'Exported ats_candidate_pipeline.csv (compatible with Greenhouse, Lever, Workday & Zoho Recruit).',
      });
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'CSV export failed.' });
    } finally {
      setExportingCsv(false);
    }
  }

  async function handleBatchSync() {
    if (!selectedSyncJobId) return;
    setSyncingBatch(true);
    setBanner(null);
    try {
      const res = await batchSyncJobToATSApi(Number(selectedSyncJobId));
      setBanner({
        type: 'success',
        message: `Synced ${res.candidates_synced} candidate(s) for '${res.job_title}' across connected ATS platforms.`,
      });
      await loadATSState();
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Requisition sync failed.' });
    } finally {
      setSyncingBatch(false);
    }
  }

  async function handleImportCandidate(e) {
    e.preventDefault();
    if (!importForm.name.trim() || !importForm.email.trim()) return;
    setImporting(true);
    setBanner(null);
    try {
      const res = await importCandidateFromATSApi({
        ...importForm,
        job_id: importForm.job_id ? Number(importForm.job_id) : null,
      });
      setBanner({ type: 'success', message: res.message || 'Candidate imported & screened cleanly.' });
      setImportForm((prev) => ({ ...prev, name: '', email: '', skills: '' }));
      await loadATSState();
      if (onDataSynced) await onDataSynced();
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Candidate import failed.' });
    } finally {
      setImporting(false);
    }
  }

  async function handleFriendlyStageUpdate(e) {
    e.preventDefault();
    if (!selectedMatchId) return;
    setUpdatingStage(true);
    setBanner(null);
    try {
      const res = await simulateATSWebhookApi({
        provider: stageTargetProvider,
        match_id: Number(selectedMatchId),
        new_status: newStage,
        notes: 'Updated via ATS Integration Workspace',
      });
      setBanner({
        type: 'success',
        message: `Updated stage via ${stageTargetProvider}: '${res.old_status}' -> '${res.new_status}'.`,
      });
      await loadATSState();
      if (onDataSynced) await onDataSynced();
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Stage update failed.' });
    } finally {
      setUpdatingStage(false);
    }
  }

  async function handleSaveCustomWebhook(e) {
    e.preventDefault();
    if (!webhookForm.webhook_url.trim()) return;
    setSavingWebhook(true);
    setBanner(null);
    try {
      const created = await createATSConnectionApi({
        provider: 'custom_webhook',
        display_name: webhookForm.display_name.trim() || 'Custom External Webhook',
        webhook_url: webhookForm.webhook_url.trim(),
        api_key: webhookForm.api_key.trim() || null,
        auto_sync_after_interview: true,
      });
      setBanner({ type: 'success', message: `Added custom webhook connector '${created.display_name}'.` });
      setWebhookForm({ display_name: 'Custom External ATS', webhook_url: '', api_key: '' });
      setShowAdvancedWebhook(false);
      await loadATSState();
    } catch (err) {
      setBanner({ type: 'error', message: err.message || 'Could not save custom webhook.' });
    } finally {
      setSavingWebhook(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Built-In Default + Optional External ATS Header */}
      <div className="rc-panel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-[#F8FAFC] to-white">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#059669] border border-emerald-200 text-[11px] font-semibold mb-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Built-In Internal ATS Active by Default • 100% Free</span>
          </div>
          <h2 className="text-[16px] font-semibold text-[#111827]">
            ATS Pipeline Management &amp; Optional External Connectors
          </h2>
          <p className="text-[12px] text-[#64748B] mt-0.5">
            Internal Enterprise ATS tracks stages, interview updates, and CSV exports out of the box. Have Greenhouse, Lever, Workday, or Zoho Recruit credentials? Connect them anytime below.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          disabled={exportingCsv}
          className="rc-btn-primary flex-shrink-0"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>{exportingCsv ? 'Exporting CSV...' : 'Export ATS Pipeline (CSV)'}</span>
        </button>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-[10px] text-[13px] flex items-center gap-2 border ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#059669]'
              : 'bg-red-50 border-red-200 text-[#DC2626]'
          }`}
        >
          {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{banner.message}</span>
        </div>
      )}

      {/* 1-Click Free Provider Cards + Candidate Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rc-panel p-5 space-y-3.5">
          <div className="flex items-center justify-between pb-2.5 border-b border-[#E2E8F0]">
            <h3 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#2563EB]" />
              <span>ATS Platforms</span>
            </h3>
            <span className="text-[11px] text-[#64748B]">
              {connections.filter((c) => c.is_active).length || 1} active
            </span>
          </div>

          {/* Built-in Internal ATS Card (Active by Default) */}
          {(() => {
            const internalConn = connections.find((c) => c.provider === INTERNAL_ATS_PRESET.id);
            const isInternalActive = internalConn ? Boolean(internalConn.is_active) : true;
            const busy = connectingProvider === INTERNAL_ATS_PRESET.id;

            return (
              <div
                className={`p-3.5 rounded-[10px] border flex items-center justify-between gap-3 ${
                  isInternalActive ? 'bg-emerald-50/60 border-emerald-200' : 'bg-[#F8FAFC] border-[#E2E8F0]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-[13px] text-[#111827]">
                      {INTERNAL_ATS_PRESET.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        isInternalActive
                          ? 'bg-emerald-100 text-[#059669]'
                          : 'bg-slate-200 text-[#475569]'
                      }`}
                    >
                      {isInternalActive ? 'Active by Default (Free)' : 'Paused'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#64748B] mt-0.5 leading-snug">
                    {INTERNAL_ATS_PRESET.desc}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleConnector(INTERNAL_ATS_PRESET)}
                  disabled={busy}
                  className={`h-8 px-3 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1.5 flex-shrink-0 border ${
                    isInternalActive
                      ? 'bg-white hover:bg-slate-50 text-[#059669] border-emerald-200'
                      : 'bg-[#111827] hover:bg-slate-800 text-white border-[#111827]'
                  }`}
                >
                  {isInternalActive ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                  <span>{busy ? '...' : isInternalActive ? 'Active' : 'Enable'}</span>
                </button>
              </div>
            );
          })()}

          <div className="pt-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-2">
              External ATS Integrations (If Your Org Has Credentials)
            </p>
            <div className="space-y-2.5">
              {EXTERNAL_PRESETS.map((preset) => {
                const existing = connections.find((c) => c.provider === preset.id);
                const isConnectedActive = Boolean(existing?.is_active);
                const hasLiveWebhook = Boolean(existing?.webhook_url);
                const busy = connectingProvider === preset.id;
                const isEditing = editingProviderId === preset.id;

                return (
                  <div
                    key={preset.id}
                    className={`p-3 rounded-[10px] border transition-colors ${
                      isConnectedActive
                        ? hasLiveWebhook
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : 'bg-blue-50/30 border-blue-200'
                        : 'bg-[#F8FAFC] border-[#E2E8F0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-[13px] text-[#111827]">{preset.name}</span>
                          {existing ? (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                !isConnectedActive
                                  ? 'bg-slate-200 text-[#475569]'
                                  : hasLiveWebhook
                                  ? 'bg-emerald-100 text-[#059669]'
                                  : 'bg-blue-100 text-[#1D4ED8]'
                              }`}
                            >
                              {!isConnectedActive
                                ? 'Paused'
                                : hasLiveWebhook
                                ? `Live${existing.api_key_masked ? ` (${existing.api_key_masked})` : ''}`
                                : 'Sandbox Mode'}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[#64748B] text-[10px] font-medium">
                              Optional
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#64748B] truncate mt-0.5">{preset.desc}</p>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => openCredentialEditor(preset, existing)}
                          className="h-8 px-2.5 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1 border border-[#E2E8F0] bg-white hover:bg-slate-50 text-[#111827]"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-[#2563EB]" />
                          <span>{existing ? 'Credentials' : 'Connect'}</span>
                        </button>

                        {existing && (
                          <button
                            type="button"
                            onClick={() => handleToggleConnector(preset)}
                            disabled={busy}
                            className={`h-8 px-2.5 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1 border ${
                              isConnectedActive
                                ? 'bg-white text-[#059669] border-emerald-200'
                                : 'bg-[#2563EB] text-white border-[#2563EB]'
                            }`}
                          >
                            {isConnectedActive ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                            <span>{busy ? '...' : isConnectedActive ? 'On' : 'Off'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing && (
                      <form
                        onSubmit={(e) => handleSaveProviderCredentials(e, preset)}
                        className="mt-3 pt-3 border-t border-[#E2E8F0] space-y-2 text-[12px]"
                      >
                        <input
                          type="url"
                          required
                          placeholder={preset.urlPlaceholder}
                          value={credForm.webhook_url}
                          onChange={(e) => setCredForm({ ...credForm, webhook_url: e.target.value })}
                          className="rc-input h-8 text-[12px]"
                        />
                        <input
                          type="password"
                          placeholder={`${preset.tokenPlaceholder} (optional)`}
                          value={credForm.api_key}
                          onChange={(e) => setCredForm({ ...credForm, api_key: e.target.value })}
                          className="rc-input h-8 text-[12px]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setEditingProviderId(null);
                              handleToggleConnector(preset);
                            }}
                            className="text-[11px] text-[#64748B] hover:text-[#111827] underline"
                          >
                            {existing ? 'Toggle Sandbox' : 'Test in Sandbox Mode (No Keys)'}
                          </button>
                          <button
                            type="submit"
                            disabled={busy}
                            className="rc-btn-primary h-8 px-3 text-[11px]"
                          >
                            {busy ? 'Saving...' : 'Save & Connect Live'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional Custom Webhook Accordion */}
          <div className="pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setShowAdvancedWebhook((v) => !v)}
              className="text-[12px] text-[#64748B] hover:text-[#111827] inline-flex items-center gap-1 font-medium"
            >
              {showAdvancedWebhook ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>Custom Webhook / REST ATS Endpoint</span>
            </button>

            {showAdvancedWebhook && (
              <form onSubmit={handleSaveCustomWebhook} className="mt-3 space-y-2.5 text-[12px]">
                <input
                  type="text"
                  placeholder="Label (e.g. Company Webhook)"
                  value={webhookForm.display_name}
                  onChange={(e) => setWebhookForm({ ...webhookForm, display_name: e.target.value })}
                  className="rc-input h-8 text-[12px]"
                />
                <input
                  type="url"
                  required
                  placeholder="https://hooks.example.com/ats"
                  value={webhookForm.webhook_url}
                  onChange={(e) => setWebhookForm({ ...webhookForm, webhook_url: e.target.value })}
                  className="rc-input h-8 text-[12px]"
                />
                <input
                  type="password"
                  placeholder="Optional Bearer token"
                  value={webhookForm.api_key}
                  onChange={(e) => setWebhookForm({ ...webhookForm, api_key: e.target.value })}
                  className="rc-input h-8 text-[12px]"
                />
                <button type="submit" disabled={savingWebhook} className="rc-btn-secondary w-full h-8 justify-center text-[12px]">
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>{savingWebhook ? 'Saving...' : 'Save External Webhook'}</span>
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Right Side: Requisition Sync, Friendly Stage Update & Quick Candidate Import */}
        <div className="lg:col-span-7 space-y-5">
          {/* Batch Sync Requisition */}
          <div className="rc-panel p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold text-[#111827] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#059669]" />
                <span>Sync Job Requisition to Connected ATS Platforms</span>
              </h3>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                Push all evaluated candidates, scores, and interview reports in one click.
              </p>
            </div>

            {jobs.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={selectedSyncJobId}
                  onChange={(e) => setSelectedSyncJobId(e.target.value)}
                  className="h-8 px-2.5 rounded-[8px] border border-[#E2E8F0] text-[12px] bg-white"
                >
                  {jobs.map((j) => (
                    <option key={j.job_id} value={String(j.job_id)}>
                      {j.job_title} ({j.applicants_count || 0})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleBatchSync}
                  disabled={syncingBatch}
                  className="rc-btn-secondary h-8 px-3 text-[12px]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingBatch ? 'animate-spin' : ''}`} />
                  <span>{syncingBatch ? 'Syncing...' : 'Sync All Applicants'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Import Candidate */}
            <form onSubmit={handleImportCandidate} className="rc-panel p-4 space-y-2.5 text-[12px]">
              <h4 className="font-semibold text-[#111827] flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-[#2563EB]" />
                <span>Quick Import Candidate Profile</span>
              </h4>
              <select
                value={importForm.provider}
                onChange={(e) => setImportForm({ ...importForm, provider: e.target.value })}
                className="rc-input h-8 text-[12px]"
              >
                <option value="zoho_recruit">From Zoho Recruit</option>
                <option value="greenhouse">From Greenhouse</option>
                <option value="lever">From Lever</option>
                <option value="workday">From Workday</option>
              </select>
              <input
                type="text"
                required
                placeholder="Candidate Full Name"
                value={importForm.name}
                onChange={(e) => setImportForm({ ...importForm, name: e.target.value })}
                className="rc-input h-8 text-[12px]"
              />
              <input
                type="email"
                required
                placeholder="Email address"
                value={importForm.email}
                onChange={(e) => setImportForm({ ...importForm, email: e.target.value })}
                className="rc-input h-8 text-[12px]"
              />
              <input
                type="text"
                placeholder="Skills (e.g. Python, FastAPI, SQL)"
                value={importForm.skills}
                onChange={(e) => setImportForm({ ...importForm, skills: e.target.value })}
                className="rc-input h-8 text-[12px]"
              />
              <select
                value={importForm.job_id}
                onChange={(e) => setImportForm({ ...importForm, job_id: e.target.value })}
                className="rc-input h-8 text-[12px]"
              >
                <option value="">Profile only (no job selected)</option>
                {jobs.map((j) => (
                  <option key={j.job_id} value={String(j.job_id)}>
                    Auto-Screen for: {j.job_title}
                  </option>
                ))}
              </select>
              <button type="submit" disabled={importing} className="rc-btn-secondary w-full h-8 justify-center text-[12px]">
                <Download className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>{importing ? 'Importing...' : 'Import & Screen Candidate'}</span>
              </button>
            </form>

            {/* Friendly Stage Update (No Raw IDs!) */}
            <form onSubmit={handleFriendlyStageUpdate} className="rc-panel p-4 space-y-2.5 text-[12px]">
              <h4 className="font-semibold text-[#111827] flex items-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4 text-[#2563EB]" />
                <span>Move Candidate ATS Stage</span>
              </h4>
              <label className="block text-[11px] text-[#64748B]">Select Candidate &amp; Role</label>
              <select
                value={selectedMatchId}
                onChange={(e) => setSelectedMatchId(e.target.value)}
                className="rc-input h-8 text-[12px]"
                required
              >
                {pipelineMatches.length === 0 ? (
                  <option value="">No candidate applications yet</option>
                ) : (
                  pipelineMatches.map((pm) => (
                    <option key={pm.match_id} value={String(pm.match_id)}>
                      {pm.candidate_name} — {pm.job_title} ({pm.status})
                    </option>
                  ))
                )}
              </select>

              <label className="block text-[11px] text-[#64748B]">New Hiring Stage</label>
              <select
                value={newStage}
                onChange={(e) => setNewStage(e.target.value)}
                className="rc-input h-8 text-[12px]"
              >
                <option value="Screened">Screened</option>
                <option value="In Review">In Review</option>
                <option value="Interview Scheduled">Interview Scheduled</option>
                <option value="Shortlisted">Shortlisted</option>
                <option value="Offer Extended">Offer Extended</option>
                <option value="Hired">Hired</option>
                <option value="Rejected">Rejected</option>
              </select>

              <label className="block text-[11px] text-[#64748B]">Sync Platform Source</label>
              <select
                value={stageTargetProvider}
                onChange={(e) => setStageTargetProvider(e.target.value)}
                className="rc-input h-8 text-[12px]"
              >
                <option value="greenhouse">Greenhouse ATS</option>
                <option value="lever">Lever ATS</option>
                <option value="workday">Workday Recruiting</option>
                <option value="zoho_recruit">Zoho Recruit</option>
                <option value="internal_ats">Internal ATS</option>
              </select>

              <button
                type="submit"
                disabled={updatingStage || !selectedMatchId}
                className="rc-btn-secondary w-full h-8 justify-center text-[12px]"
              >
                <span>{updatingStage ? 'Updating...' : 'Update & Sync Stage'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Friendly Activity History */}
      <div className="rc-panel p-5 space-y-3">
        <div className="flex items-center justify-between pb-2.5 border-b border-[#E2E8F0]">
          <h3 className="text-[14px] font-semibold text-[#111827]">
            ATS Sync Activity History ({logs.length})
          </h3>
          <button type="button" onClick={loadATSState} className="rc-btn-secondary h-7 px-2.5 text-[11px]">
            <RefreshCw className="w-3 h-3" />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <p className="text-[12px] text-[#64748B]">Loading ATS sync activity...</p>
        ) : logs.length === 0 ? (
          <p className="text-[12px] text-[#64748B]">
            No sync events yet. Connect any ATS above and click Sync All Applicants or complete an interview.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="text-[#64748B] uppercase text-[10px] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 pr-3">Platform</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Activity Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {logs.map((lg) => (
                  <tr key={lg.log_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 pr-3 font-medium text-[#111827] capitalize">
                      {lg.provider.replace('_', ' ')}
                    </td>
                    <td className="py-2 pr-3 text-[#475569] capitalize">
                      {lg.event_type.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          lg.status === 'success' ? 'bg-emerald-50 text-[#059669]' : 'bg-rose-50 text-[#DC2626]'
                        }`}
                      >
                        {lg.status === 'success' ? 'Synced' : 'Failed'}
                      </span>
                    </td>
                    <td className="py-2 text-[#64748B]">{lg.response_message}</td>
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
