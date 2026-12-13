export const DISTRACTION_STYLE_ID = 'purposetube-distractions';

const SHORTS_SELECTORS = [
  'ytd-reel-shelf-renderer',
  'ytd-rich-shelf-renderer[is-shorts]',
  'ytm-reel-shelf-renderer',
  'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])',
  'grid-shelf-view-model:has(a[href*="/shorts/"])',
  'ytm-shorts-lockup-view-model',
  'ytm-shorts-lockup-view-model-v2',
  'ytd-guide-entry-renderer:has(a[title="Shorts"])',
  'ytd-mini-guide-entry-renderer:has(a[title="Shorts"])',
  'yt-tab-shape[tab-title="Shorts"]',
  'ytd-video-renderer:has(a[href^="/shorts/"])',
  'ytd-grid-video-renderer:has(a[href^="/shorts/"])',
  'ytd-rich-item-renderer:has(a[href^="/shorts/"])',
  'ytd-compact-video-renderer:has(a[href^="/shorts/"])',
];

const HOME_FEED_SELECTORS = [
  'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer',
  'ytd-browse[page-subtype="home"] #primary',
  'ytm-browse[page-subtype="home"]',
];

const RECOMMENDATION_SELECTORS = [
  '#secondary #related',
  'ytd-watch-next-secondary-results-renderer',
  '.ytp-ce-element',
  '.ytp-endscreen-content',
  '.ytp-videowall-still',
  '.ytp-suggestion-set',
  '.ytp-autonav-endscreen-upnext-container',
];

const HIDDEN_SELECTORS = [...SHORTS_SELECTORS, ...HOME_FEED_SELECTORS, ...RECOMMENDATION_SELECTORS];

// One rule per selector: a browser drops a whole selector list if it can't parse one entry (e.g. `:has`).
export const DISTRACTION_CSS = HIDDEN_SELECTORS.map(
  (selector) => `${selector} { display: none !important; }`,
).join('\n');

const YOUTUBE_HOST = /(^|\.)youtube\.com$/;

function parseYouTubeUrl(url: string): URL | null {
  try {
    const u = new URL(url);
    return YOUTUBE_HOST.test(u.hostname) ? u : null;
  } catch {
    return null;
  }
}

export function isShortsPage(url: string): boolean {
  const path = parseYouTubeUrl(url)?.pathname;
  return path === '/shorts' || !!path?.startsWith('/shorts/');
}

const VIDEO_HOME_HOSTS: ReadonlySet<string> = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);

export function isHomePage(url: string): boolean {
  const u = parseYouTubeUrl(url);
  return !!u && VIDEO_HOME_HOSTS.has(u.hostname) && u.pathname === '/';
}

export function installDistractionStyles(doc: Document = document): HTMLStyleElement {
  const existing = doc.querySelector<HTMLStyleElement>(`style#${DISTRACTION_STYLE_ID}`);
  if (existing) return existing;

  const style = doc.createElement('style');
  style.id = DISTRACTION_STYLE_ID;
  style.textContent = DISTRACTION_CSS;
  (doc.head ?? doc.documentElement).append(style);
  return style;
}
