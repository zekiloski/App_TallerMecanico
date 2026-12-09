/**
 * Cliente HTTP mínimo. La sesión viaja en una cookie httpOnly,
 * así que no hay tokens en el frontend.
 */

export class ApiError extends Error {
  constructor(status, message, campos) {
    super(message);
    this.status = status;
    this.campos = campos || {};
  }
}

let onUnauthorized = null;
export const setOnUnauthorized = (fn) => (onUnauthorized = fn);

async function request(method, url, body, opts = {}) {
  const init = { method, credentials: 'same-origin', headers: {} };
  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`/api${url}`, init);
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor. Revisá tu internet.');
  }

  if (opts.raw) return res;
  const data = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    if (res.status === 401 && onUnauthorized && !url.startsWith('/auth/')) onUnauthorized();
    throw new ApiError(res.status, data?.error || `Error ${res.status}`, data?.campos);
  }
  return data;
}

/** Arma un querystring ignorando valores vacíos */
export function qs(params = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') p.set(k, v);
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const api = {
  get: (url, params) => request('GET', url + qs(params)),
  post: (url, body) => request('POST', url, body),
  put: (url, body) => request('PUT', url, body),
  patch: (url, body) => request('PATCH', url, body),
  del: (url) => request('DELETE', url),
};
