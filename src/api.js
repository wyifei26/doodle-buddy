import { newId } from './shared.js';

const client = newId();
export const pages = import.meta.env.MODE === 'pages';
const channel = pages && typeof BroadcastChannel === 'function' ? new BroadcastChannel('doodle-buddy:' + import.meta.env.BASE_URL) : null;

export function watchFamily(refresh, studio) {
  const stream = pages ? channel : new EventSource('/api/changes?studio=' + studio + '&client=' + client);
  // Also refresh after reconnecting or returning from a suspended tab.
  const visible = () => { if (!document.hidden) refresh(); };
  document.addEventListener('visibilitychange', visible);
  stream?.addEventListener('message', refresh);
  // A lost session closes the stream, including when the server restarts.
  if (!pages) {
    stream.addEventListener('expired', () => { stream.close(); window.dispatchEvent(new Event('studio-expired')); });
    stream.addEventListener('error', refresh);
  }
  stream?.addEventListener('open', refresh);
  const timer = !stream && setInterval(visible, 2000);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', visible);
    stream?.removeEventListener('message', refresh);
    stream?.removeEventListener('open', refresh);
    if (!pages) stream.close();
  };
}

export async function api(role, url, data, kind) {
  if (import.meta.env.MODE === 'pages') {
    const { localApi } = await import('./pagesApi.js');
    const result = await localApi(role, url, data, kind);
    if (data !== undefined && !/\/(media|guide)$/.test(url)) channel?.postMessage('changed');
    return result;
  }
  const headers = { 'X-Doodle-Role': role, 'X-Doodle-Client': client };
  if (role !== 'child') {
    const tab = sessionStorage.getItem('doodle-parent-tab');
    if (tab) headers['X-Parent-Tab'] = tab;
  }
  if (kind) { headers['X-Doodle-Kind'] = kind; headers['Content-Type'] = data.type; }
  else if (data !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, { headers, method: data === undefined ? 'GET' : 'POST', body: kind ? data : JSON.stringify(data) });
  const result = await response.json();
  if (response.status === 401 && url !== '/api/login') window.dispatchEvent(new Event('studio-expired'));
  if (!response.ok) throw Object.assign(new Error(result.error || 'Please try again.'), { status: response.status });
  return result;
}
