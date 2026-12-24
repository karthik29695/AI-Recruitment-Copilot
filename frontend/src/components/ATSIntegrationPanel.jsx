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
      {/* Integration Overview Row (flat, calm console header) */}
      <div className="rc-panel px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold text-[#20313B]">
              Integration Console
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#E8F4F0] text-[#25836D] border border-[#CBE4DC] text-[11px] font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-[#25836D]" />
              Internal ATS active by default
            </span>
          </div>
          <p className="text-[12px] text-[#657780] max-w-2xl">
            Track stages, interview updates, and CSV exports locally with zero external fees. Connect Greenhouse, Lever, Workday, or Zoho Recruit whenever your organization provides credentials.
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
          className={`px-4 py-3 rounded-[10px] text-[13px] flex items-center gap-2 border ${
            banner.type === 'success'
              ? 'bg-[#E8F4F0] border-[#CBE4DC] text-[#25836D]'
              : 'bg-[#F9EBEB] border-[#E7CACA] text-[#C45D5D]'
          }`}
        >
          {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
          <span>{banner.message}</span>
        </div>
      )}

      {/* Connectors List + Sync & Stage Management Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rc-panel overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE5E9] flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-[#20313B] flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#176B87]" />
              <span>ATS Connectors</span>
            </h3>
            <span className="text-[11px] font-medium text-[#657780] tabular-nums">
              {connections.filter((c) => c.is_active).length || 1} active
            </span>
          </div>

          <div className="divide-y divide-[#DCE5E9]">
            {/* Built-in Internal ATS Row (Active by Default) */}
            {(() => {
              const internalConn = connections.find((c) => c.provider === INTERNAL_ATS_PRESET.id);
              const isInternalActive = internalConn ? Boolean(internalConn.is_active) : true;
              const busy = connectingProvider === INTERNAL_ATS_PRESET.id;

              return (
                <div className={`px-5 py-3.5 flex items-center justify-between gap-3 ${isInternalActive ? 'bg-[#E8F4F0]/25' : ''}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`w-2 h-2 rounded-full flex-shrink-0 ${
                          isInternalActive ? 'bg-[#25836D]' : 'bg-[#91A0A8]'
                        }`}
                      />
                      <span className="font-semibold text-[13px] text-[#20313B]">
                        {INTERNAL_ATS_PRESET.name}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium border ${
                          isInternalActive
                            ? 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]'
                            : 'bg-[#EAF1F4] text-[#657780] border-[#DCE5E9]'
                        }`}
                      >
                        {isInternalActive ? 'Default' : 'Paused'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#657780] mt-1 leading-snug pl-4">
                      {INTERNAL_ATS_PRESET.desc}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleConnector(INTERNAL_ATS_PRESET)}
                    disabled={busy}
                    className={`h-8 px-2.5 rounded-[8px] text-[11px] font-medium inline-flex items-center gap-1.5 flex-shrink-0 border transition-colors ${
                      isInternalActive
                        ? 'bg-white hover:bg-[#F7F9FA] text-[#25836D] border-[#CBE4DC]'
                        : 'bg-[#176B87] hover:bg-[#10566F] text-white border-[#176B87]'
                    }`}
                  >
                    {isInternalActive ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                    <span>{busy ? '...' : isInternalActive ? 'Active' : 'Enable'}</span>
                  </button>
                </div>
              );
            })()}

            <div className="px-5 py-2 bg-[#F7F9FA]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#657780]">
                External ATS Connectors
              </p>
            </div>

            {EXTERNAL_PRESETS.map((preset) => {
              const existing = connections.find((c) => c.provider === preset.id);
              const isConnectedActive = Boolean(existing?.is_active);
              const hasLiveWebhook = Boolean(existing?.webhook_url);
              const busy = connectingProvider === preset.id;
              const isEditing = editingProviderId === preset.id;

              const dotClass = !isConnectedActive
                ? 'bg-[#91A0A8]'
                : hasLiveWebhook
                ? 'bg-[#25836D]'
                : 'bg-[#2C829C]';

              return (
                <div key={preset.id} className="px-5 py-3.5 transition-colors hover:bg-[#F7F9FA]/60">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${dotClass}`} />
                        <span className="font-semibold text-[13px] text-[#20313B]">{preset.name}</span>
                        {existing ? (
                          <span
                            className={`px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium border ${
                              !isConnectedActive
                                ? 'bg-[#EAF1F4] text-[#657780] border-[#DCE5E9]'
                                : hasLiveWebhook
                                ? 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]'
                                : 'bg-[#EAF1F4] text-[#176B87] border-[#DCE5E9]'
                            }`}
                          >
                            {!isConnectedActive
                              ? 'Paused'
                              : hasLiveWebhook
                              ? `Live${existing.api_key_masked ? ` · ${existing.api_key_masked}` : ''}`
                              : 'Sandbox'}
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-[#91A0A8]">
                            Not connected
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#657780] truncate mt-0.5 pl-4">{preset.desc}</p>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => openCredentialEditor(preset, existing)}
                        className="rc-btn-secondary h-8 px-2.5 text-[11px]"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#176B87]" />
                        <span>{existing ? 'Credentials' : 'Connect'}</span>
                      </button>

                      {existing && (
                        <button
                          type="button"
                          onClick={() => handleToggleConnector(preset)}
                          disabled={busy}
                          className={`h-8 px-2 rounded-[8px] text-[11px] font-medium inline-flex items-center gap-1 border transition-colors ${
                            isConnectedActive
                              ? 'bg-white text-[#25836D] border-[#CBE4DC] hover:bg-[#E8F4F0]/50'
                              : 'bg-[#176B87] text-white border-[#176B87] hover:bg-[#10566F]'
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
                      className="mt-3 pt-3 pl-4 border-t border-[#DCE5E9] space-y-2.5 text-[12px]"
                    >
                      <input
                        type="url"
                        required
                        placeholder={preset.urlPlaceholder}
                        value={credForm.webhook_url}
                        onChange={(e) => setCredForm({ ...credForm, webhook_url: e.target.value })}
                        className="rc-input h-9 text-[12px]"
                      />
                      <input
                        type="password"
                        placeholder={`${preset.tokenPlaceholder} (optional)`}
                        value={credForm.api_key}
                        onChange={(e) => setCredForm({ ...credForm, api_key: e.target.value })}
                        className="rc-input h-9 text-[12px]"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditingProviderId(null);
                            handleToggleConnector(preset);
                          }}
                          className="text-[11px] text-[#657780] hover:text-[#20313B] underline"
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

            {/* Optional Custom Webhook Accordion */}
            <div className="px-5 py-3.5 bg-[#F7F9FA]/50">
              <button
                type="button"
                onClick={() => setShowAdvancedWebhook((v) => !v)}
                className="text-[12px] text-[#657780] hover:text-[#20313B] inline-flex items-center gap-1.5 font-medium"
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
                    className="rc-input h-9 text-[12px]"
                  />
                  <input
                    type="url"
                    required
                    placeholder="https://hooks.example.com/ats"
                    value={webhookForm.webhook_url}
                    onChange={(e) => setWebhookForm({ ...webhookForm, webhook_url: e.target.value })}
                    className="rc-input h-9 text-[12px]"
                  />
                  <input
                    type="password"
                    placeholder="Optional Bearer token"
                    value={webhookForm.api_key}
                    onChange={(e) => setWebhookForm({ ...webhookForm, api_key: e.target.value })}
                    className="rc-input h-9 text-[12px]"
                  />
                  <button type="submit" disabled={savingWebhook} className="rc-btn-secondary w-full h-9 justify-center text-[12px]">
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>{savingWebhook ? 'Saving...' : 'Save External Webhook'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Right Side: Requisition Sync, Candidate Import & Stage Management */}
        <div className="lg:col-span-7 space-y-5">
          {/* Job Synchronization */}
          <div className="rc-panel px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold text-[#20313B] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#176B87]" />
                <span>Job Synchronization</span>
              </h3>
              <p className="text-[12px] text-[#657780] mt-0.5">
                Push evaluated candidates, scores, and interview reports to active connectors.
              </p>
            </div>

            {jobs.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={selectedSyncJobId}
                  onChange={(e) => setSelectedSyncJobId(e.target.value)}
                  className="rc-input h-9 w-auto min-w-[180px] text-[12px]"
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
                  className="rc-btn-secondary h-9 px-3 text-[12px] flex-shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingBatch ? 'animate-spin' : ''}`} />
                  <span>{syncingBatch ? 'Syncing...' : 'Sync All Applicants'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="rc-panel grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#DCE5E9]">
            {/* Candidate Import */}
            <form onSubmit={handleImportCandidate} className="p-5 space-y-3 text-[12px]">
              <h4 className="text-[13px] font-semibold text-[#20313B] flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-[#176B87]" />
                <span>Candidate Import</span>
              </h4>
              <div>
                <label className="rc-label">Source Platform</label>
                <select
                  value={importForm.provider}
                  onChange={(e) => setImportForm({ ...importForm, provider: e.target.value })}
                  className="rc-input h-9 text-[12px]"
                >
                  <option value="zoho_recruit">From Zoho Recruit</option>
                  <option value="greenhouse">From Greenhouse</option>
                  <option value="lever">From Lever</option>
                  <option value="workday">From Workday</option>
                </select>
              </div>
              <input
                type="text"
                required
                placeholder="Candidate Full Name"
                value={importForm.name}
                onChange={(e) => setImportForm({ ...importForm, name: e.target.value })}
                className="rc-input h-9 text-[12px]"
              />
              <input
                type="email"
                required
                placeholder="Email address"
                value={importForm.email}
                onChange={(e) => setImportForm({ ...importForm, email: e.target.value })}
                className="rc-input h-9 text-[12px]"
              />
              <input
                type="text"
                placeholder="Skills (e.g. Python, FastAPI, SQL)"
                value={importForm.skills}
                onChange={(e) => setImportForm({ ...importForm, skills: e.target.value })}
                className="rc-input h-9 text-[12px]"
              />
              <select
                value={importForm.job_id}
                onChange={(e) => setImportForm({ ...importForm, job_id: e.target.value })}
                className="rc-input h-9 text-[12px]"
              >
                <option value="">Profile only (no job selected)</option>
                {jobs.map((j) => (
                  <option key={j.job_id} value={String(j.job_id)}>
                    Auto-Screen for: {j.job_title}
                  </option>
                ))}
              </select>
              <button type="submit" disabled={importing} className="rc-btn-secondary w-full h-9 justify-center text-[12px]">
                <Download className="w-3.5 h-3.5 text-[#176B87]" />
                <span>{importing ? 'Importing...' : 'Import & Screen Candidate'}</span>
              </button>
            </form>

            {/* ATS Stage Management */}
            <form onSubmit={handleFriendlyStageUpdate} className="p-5 space-y-3 text-[12px]">
              <h4 className="text-[13px] font-semibold text-[#20313B] flex items-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4 text-[#176B87]" />
                <span>ATS Stage Management</span>
              </h4>
              <div>
                <label className="rc-label">Candidate &amp; Role</label>
                <select
                  value={selectedMatchId}
                  onChange={(e) => setSelectedMatchId(e.target.value)}
                  className="rc-input h-9 text-[12px]"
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
              </div>

              <div>
                <label className="rc-label">New Hiring Stage</label>
                <select
                  value={newStage}
                  onChange={(e) => setNewStage(e.target.value)}
                  className="rc-input h-9 text-[12px]"
                >
                  <option value="Screened">Screened</option>
                  <option value="In Review">In Review</option>
                  <option value="Interview Scheduled">Interview Scheduled</option>
                  <option value="Shortlisted">Shortlisted</option>
                  <option value="Offer Extended">Offer Extended</option>
                  <option value="Hired">Hired</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>

              <div>
                <label className="rc-label">Sync Platform Source</label>
                <select
                  value={stageTargetProvider}
                  onChange={(e) => setStageTargetProvider(e.target.value)}
                  className="rc-input h-9 text-[12px]"
                >
                  <option value="greenhouse">Greenhouse ATS</option>
                  <option value="lever">Lever ATS</option>
                  <option value="workday">Workday Recruiting</option>
                  <option value="zoho_recruit">Zoho Recruit</option>
                  <option value="internal_ats">Internal ATS</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={updatingStage || !selectedMatchId}
                className="rc-btn-secondary w-full h-9 justify-center text-[12px]"
              >
                <span>{updatingStage ? 'Updating...' : 'Update & Sync Stage'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Sync Activity History */}
      <div className="rc-panel overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE5E9] flex items-center justify-between">
          <h3 className="text-[14px] font-semibold text-[#20313B]">
            Sync Activity Log ({logs.length})
          </h3>
          <button type="button" onClick={loadATSState} className="rc-btn-secondary h-8 px-2.5 text-[11px]">
            <RefreshCw className="w-3 h-3" />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <p className="p-5 text-[12px] text-[#657780]">Loading ATS sync activity...</p>
        ) : logs.length === 0 ? (
          <p className="p-5 text-[12px] text-[#657780]">
            No sync events yet. Connect any ATS above and click Sync All Applicants or complete an interview.
          </p>
        ) : (
          <div className="overflow-x-auto rc-scroll">
            <table className="rc-table text-[12px]">
              <thead>
                <tr>
                  <th>Platform</th>
                  <th>Action</th>
                  <th>Status</th>
                  <th>Activity Summary</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((lg) => (
                  <tr key={lg.log_id}>
                    <td className="font-medium text-[#20313B] capitalize whitespace-nowrap">
                      {lg.provider.replace('_', ' ')}
                    </td>
                    <td className="text-[#657780] capitalize whitespace-nowrap">
                      {lg.event_type.replace(/_/g, ' ')}
                    </td>
                    <td>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-[5px] text-[10px] font-medium border ${
                          lg.status === 'success'
                            ? 'bg-[#E8F4F0] text-[#25836D] border-[#CBE4DC]'
                            : 'bg-[#F9EBEB] text-[#C45D5D] border-[#E7CACA]'
                        }`}
                      >
                        {lg.status === 'success' ? 'Synced' : 'Failed'}
                      </span>
                    </td>
                    <td className="text-[#657780]">{lg.response_message}</td>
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
