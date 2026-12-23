import { apiRequest } from './client';

export async function generateQuestionsApi(payload) {
  return await apiRequest('/interview/questions/generate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function startInterviewSessionApi(payload) {
  return await apiRequest('/interview/sessions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listInterviewSessionsApi() {
  return await apiRequest('/interview/sessions', {
    method: 'GET',
  });
}

export async function getInterviewSessionApi(sessionId) {
  return await apiRequest(`/interview/sessions/${sessionId}`, {
    method: 'GET',
  });
}

export async function submitInterviewAnswerApi(sessionId, payload) {
  return await apiRequest(`/interview/sessions/${sessionId}/answer`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function runInterviewCodeApi(sessionId, payload) {
  return await apiRequest(`/interview/sessions/${sessionId}/run-code`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function completeInterviewSessionApi(sessionId) {
  return await apiRequest(`/interview/sessions/${sessionId}/complete`, {
    method: 'POST',
  });
}

export async function getInterviewAnalyticsApi() {
  return await apiRequest('/interview/analytics', {
    method: 'GET',
  });
}
