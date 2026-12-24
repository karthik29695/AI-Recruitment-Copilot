import { apiRequest, fetchAuthenticatedBlob } from './client';

export async function startVoiceScreeningApi(payload) {
  return apiRequest('/voice/sessions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listVoiceScreeningsApi() {
  return apiRequest('/voice/sessions');
}

export async function getVoiceScreeningApi(screeningId) {
  return apiRequest(`/voice/sessions/${screeningId}`);
}

export async function submitVoiceTurnApi(screeningId, turnId, payload) {
  return apiRequest(`/voice/sessions/${screeningId}/turns/${turnId}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function uploadVoiceAudioApi(screeningId, turnId, blob, filename = 'response.webm') {
  const formData = new FormData();
  formData.append('file', blob, filename);
  return apiRequest(`/voice/sessions/${screeningId}/turns/${turnId}/audio`, {
    method: 'POST',
    body: formData,
  });
}

export async function transcribeVoiceAudioApi(blob, contextHint = '', filename = 'response.webm') {
  const formData = new FormData();
  formData.append('file', blob, filename);
  formData.append('context_hint', contextHint || '');
  return apiRequest('/voice/transcribe', {
    method: 'POST',
    body: formData,
  });
}

export async function completeVoiceScreeningApi(screeningId) {
  return apiRequest(`/voice/sessions/${screeningId}/complete`, {
    method: 'POST',
  });
}

export async function fetchVoiceAudioBlobUrl(audioUrl) {
  const blob = await fetchAuthenticatedBlob(audioUrl);
  return URL.createObjectURL(blob);
}
