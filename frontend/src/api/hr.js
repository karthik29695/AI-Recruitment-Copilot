import { apiRequest } from './client';

export async function getHRAnalyticsApi() {
  return await apiRequest('/hr/analytics', {
    method: 'GET',
  });
}

export async function getHRRequisitionsApi() {
  return await apiRequest('/hr/requisitions', {
    method: 'GET',
  });
}

export async function getHRCandidatesApi() {
  return await apiRequest('/hr/candidates', {
    method: 'GET',
  });
}

export async function updateHRCandidateStatusApi(matchId, status) {
  return await apiRequest(`/hr/candidates/${matchId}/status`, {
    method: 'POST',
    body: JSON.stringify({ status }),
  });
}

export async function deleteHRRequisitionApi(jobId) {
  return await apiRequest(`/hr/requisitions/${jobId}`, {
    method: 'DELETE',
  });
}

export async function postHRRequisitionApi(jobData) {
  return await apiRequest('/hr/requisitions', {
    method: 'POST',
    body: JSON.stringify(jobData),
  });
}

export async function uploadHRJDApi(payload) {
  const formData = new FormData();
  if (payload instanceof File) {
    formData.append('file', payload);
  } else if (payload && typeof payload === 'object') {
    if (payload.file) {
      formData.append('file', payload.file);
    }
    if (payload.rawText) {
      formData.append('raw_text', payload.rawText);
    }
  }
  return await apiRequest('/hr/upload_jd', {
    method: 'POST',
    body: formData,
  });
}

export async function getHRCandidateAnalysisApi(jobId, candidateId) {
  return await apiRequest(`/hr/jobs/${jobId}/candidates/${candidateId}/analysis`, {
    method: 'GET',
  });
}
