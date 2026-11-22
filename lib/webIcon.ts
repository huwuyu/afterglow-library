/** Install the browser tab icon. nsh serves app assets under /assets/. */
export function installWebIcon() {
  const doc = (globalThis as any).document;
  if (!doc || !doc.head) return;
  if (doc.querySelector('link[data-afterglow-icon]')) return;
  const add = (rel: string, href: string, type?: string, sizes?: string) => {
    const link = doc.createElement("link");
    link.setAttribute("data-afterglow-icon", "1");
    link.rel = rel;
    link.href = href;
    if (type) link.type = type;
    if (sizes) link.sizes = sizes;
    doc.head.appendChild(link);
  };
  add("icon", "/assets/icon-192.png", "image/png", "192x192");
  add("icon", "/assets/favicon.ico", "image/x-icon");
  add("apple-touch-icon", "/assets/apple-touch-icon.png");
}
