import { apiRequest, fetchAuthenticatedBlob } from './client';

// Recruiter / Admin Assessment Builder & Leaderboard
export async function getJobAssessmentApi(jobId) {
  return apiRequest(`/assessments/jobs/${jobId}`);
}

export async function updateJobAssessmentMetaApi(jobId, payload) {
  return apiRequest(`/assessments/jobs/${jobId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function generateMixedAssessmentApi(jobId, payload) {
  return apiRequest(`/assessments/jobs/${jobId}/generate-mix`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function addCustomAssessmentQuestionApi(jobId, payload) {
  return apiRequest(`/assessments/jobs/${jobId}/questions`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteAssessmentQuestionApi(questionId) {
  return apiRequest(`/assessments/questions/${questionId}`, {
    method: 'DELETE',
  });
}

export async function updateAssessmentQuestionPointsApi(questionId, points) {
  return apiRequest(`/assessments/questions/${questionId}/points`, {
    method: 'PATCH',
    body: JSON.stringify({ points: Number(points) }),
  });
}

export async function publishJobAssessmentApi(jobId) {
  return apiRequest(`/assessments/jobs/${jobId}/publish`, {
    method: 'POST',
  });
}

export async function closeJobAssessmentApi(jobId) {
  return apiRequest(`/assessments/jobs/${jobId}/close`, {
    method: 'POST',
  });
}

export async function getJobLeaderboardApi(jobId) {
  return apiRequest(`/assessments/jobs/${jobId}/leaderboard`);
}

export async function resetOfficialAttemptApi(attemptId) {
  return apiRequest(`/assessments/attempts/${attemptId}/reset`, {
    method: 'POST',
  });
}

// Candidate Official Assessment Runner
export async function listAvailableAssessmentsApi() {
  return apiRequest('/assessments/available');
}

export async function startOfficialAssessmentApi(jobId) {
  return apiRequest(`/assessments/jobs/${jobId}/start`, {
    method: 'POST',
  });
}

export async function getOfficialAttemptApi(attemptId) {
  return apiRequest(`/assessments/attempts/${attemptId}`);
}

export async function runOfficialCodeSamplesApi(attemptId, questionId, code, language = 'python') {
  return apiRequest(`/assessments/attempts/${attemptId}/questions/${questionId}/run-code`, {
    method: 'POST',
    body: JSON.stringify({ code, language }),
  });
}

export async function respondOfficialQuestionApi(attemptId, questionId, payload) {
  return apiRequest(`/assessments/attempts/${attemptId}/questions/${questionId}/respond`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function uploadOfficialVoiceClipApi(attemptId, questionId, blob, filename = 'voice.webm') {
  const formData = new FormData();
  formData.append('file', blob, filename);
  return apiRequest(`/assessments/attempts/${attemptId}/questions/${questionId}/audio`, {
    method: 'POST',
    body: formData,
  });
}

export async function submitOfficialAssessmentApi(attemptId) {
  return apiRequest(`/assessments/attempts/${attemptId}/submit`, {
    method: 'POST',
  });
}

export async function fetchProtectedAudioUrl(audioUrl) {
  const blob = await fetchAuthenticatedBlob(audioUrl);
  return URL.createObjectURL(blob);
}
