import { apiRequest } from './client';

export async function listATSProvidersApi() {
  return await apiRequest('/ats/providers', {
    method: 'GET',
  });
}

export async function listATSConnectionsApi() {
  return await apiRequest('/ats/connections', {
    method: 'GET',
  });
}

export async function createATSConnectionApi(payload) {
  return await apiRequest('/ats/connections', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function toggleATSConnectionApi(connectionId) {
  return await apiRequest(`/ats/connections/${connectionId}/toggle`, {
    method: 'PATCH',
  });
}

export async function syncMatchToATSApi(matchId, connectionId = null) {
  const qs = connectionId ? `?connection_id=${connectionId}` : '';
  return await apiRequest(`/ats/matches/${matchId}/sync${qs}`, {
    method: 'POST',
  });
}

export async function batchSyncJobToATSApi(jobId, connectionId = null) {
  const qs = connectionId ? `?connection_id=${connectionId}` : '';
  return await apiRequest(`/ats/jobs/${jobId}/sync-all${qs}`, {
    method: 'POST',
  });
}

export async function importCandidateFromATSApi(payload) {
  return await apiRequest('/ats/import-candidate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function simulateATSWebhookApi(payload) {
  return await apiRequest('/ats/webhooks/status-update', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listATSSyncLogsApi(limit = 40) {
  return await apiRequest(`/ats/logs?limit=${limit}`, {
    method: 'GET',
  });
}

export async function listATSPipelineMatchesApi() {
  return await apiRequest('/ats/pipeline-matches', {
    method: 'GET',
  });
}

export async function exportATSPipelineCsvApi() {
  return await apiRequest('/ats/export-csv', {
    method: 'GET',
  });
}
