/** Stand-ins for @devvit/web/client so the client runs in a plain browser. */
export const context = { username: 'preview_user', postData: undefined };

export const showToast = (toast: string | { text: string }) => {
  const text = typeof toast === 'string' ? toast : toast.text;
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText =
    'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:#1c1c1c;color:#fff;padding:8px 14px;border-radius:999px;font:14px system-ui;z-index:99';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2500);
};

export const requestExpandedMode = (_event: Event, entry: string) => {
  window.location.href = `/${entry}.html${window.location.search}`; // keeps ?day=
};

export const navigateTo = (url: string) => {
  window.open(url, '_blank');
};
