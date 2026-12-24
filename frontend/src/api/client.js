export const API_BASE_URL = 'http://127.0.0.1:8000/api/v1';

export async function fetchAuthenticatedBlob(urlOrEndpoint) {
  const token = localStorage.getItem('rc_token');
  const fullUrl = urlOrEndpoint.startsWith('http')
    ? urlOrEndpoint
    : urlOrEndpoint.startsWith('/api/v1')
    ? `${API_BASE_URL.replace(/\/api\/v1$/, '')}${urlOrEndpoint}`
    : `${API_BASE_URL}${urlOrEndpoint}`;
  const response = await fetch(fullUrl, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error('Failed to load protected resource');
  }
  return response.blob();
}

export async function apiRequest(endpoint, options = {}) {
  const token = localStorage.getItem('rc_token');
  const isFormData = options.body instanceof FormData;
  
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type');
  const isJson = contentType && contentType.includes('application/json');
  const data = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const errorMsg = data?.detail || data?.message || 'An unexpected error occurred';
    throw new Error(errorMsg);
  }

  return data;
}
