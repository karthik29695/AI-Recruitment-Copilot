import { apiRequest } from './client';

export async function getAnalyticsOverviewApi() {
  return apiRequest('/analytics/overview');
}

export async function exportAnalyticsCsvApi() {
  return apiRequest('/analytics/export-csv');
}

export async function getCandidateConsolidatedReportApi(jobId, candidateId) {
  return apiRequest(`/analytics/candidates/${jobId}/${candidateId}/report`);
}

export async function getSystemStatusApi() {
  return apiRequest('/system/status');
}

export async function submitFeedbackApi(payload) {
  return apiRequest('/analytics/feedback', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getFeedbackSummaryApi() {
  return apiRequest('/analytics/feedback/summary');
}
