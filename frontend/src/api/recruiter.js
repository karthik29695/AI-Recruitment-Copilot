import { apiRequest } from './client';

export async function getJobsApi() {
  return await apiRequest('/recruiter/jobs', {
    method: 'GET',
  });
}

export async function postJobApi(jobData) {
  return await apiRequest('/recruiter/jobs', {
    method: 'POST',
    body: JSON.stringify(jobData),
  });
}

export async function deleteJobApi(jobId) {
  return await apiRequest(`/recruiter/jobs/${jobId}`, {
    method: 'DELETE',
  });
}

export async function getJobCandidatesApi(jobId) {
  return await apiRequest(`/recruiter/jobs/${jobId}/candidates`, {
    method: 'GET',
  });
}

export async function getCandidateAnalysisApi(jobId, candidateId) {
  return await apiRequest(`/recruiter/jobs/${jobId}/candidates/${candidateId}/analysis`, {
    method: 'GET',
  });
}

export async function evaluateJobCandidatesApi(jobId) {
  return await apiRequest(`/recruiter/jobs/${jobId}/evaluate`, {
    method: 'POST',
  });
}

export async function regenerateQuestionsApi(jobId, candidateId, difficulty = 'Mixed', useLlm = false) {
  const params = new URLSearchParams({
    difficulty,
    use_llm: String(Boolean(useLlm)),
  });
  return await apiRequest(
    `/recruiter/jobs/${jobId}/candidates/${candidateId}/generate-questions?${params.toString()}`,
    {
      method: 'POST',
    }
  );
}


export async function uploadResumeApi(file) {
  const formData = new FormData();
  formData.append('file', file);
  return await apiRequest('/recruiter/upload_resume', {
    method: 'POST',
    body: formData,
  });
}

export async function uploadJDApi(payload) {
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
  return await apiRequest('/recruiter/upload_jd', {
    method: 'POST',
    body: formData,
  });
}
