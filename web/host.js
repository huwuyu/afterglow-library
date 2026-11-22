// The page host runs in the browser page, so it can install the tab icon
// before the app's own bundle starts. This app makes no custom host calls.
function installIcons() {
  if (typeof document === "undefined" || !document.head) return;
  if (document.querySelector('link[data-afterglow-icon]')) return;
  const add = (rel, href, type, sizes) => {
    const link = document.createElement("link");
    link.dataset.afterglowIcon = "1";
    link.rel = rel;
    link.href = href;
    if (type) link.type = type;
    if (sizes) link.sizes = sizes;
    document.head.appendChild(link);
  };
  add("icon", "/assets/icon-192.png", "image/png", "192x192");
  add("icon", "/assets/favicon.ico", "image/x-icon");
  add("apple-touch-icon", "/assets/apple-touch-icon.png");
}

installIcons();

export async function createHost(player) {
  installIcons();
  return {
    call: async () => null,
  };
}
