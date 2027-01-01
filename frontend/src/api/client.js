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

function formatApiError(data, fallback = 'An unexpected error occurred') {
  const detail = data?.detail ?? data?.message;
  if (!detail) return fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const field = Array.isArray(item.loc)
            ? item.loc.filter((part) => part !== 'body' && part !== 'query' && part !== 'path').join('.')
            : '';
          const msg = item.msg || item.message || JSON.stringify(item);
          return field ? `${field}: ${msg}` : msg;
        }
        return String(item);
      })
      .filter(Boolean);
    return msgs.length > 0 ? msgs.join(' · ') : fallback;
  }
  if (typeof detail === 'object') {
    return detail.message || JSON.stringify(detail);
  }
  return String(detail);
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
    throw new Error(formatApiError(typeof data === 'string' ? { detail: data } : data));
  }

  return data;
}
