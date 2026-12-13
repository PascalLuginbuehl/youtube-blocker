import { describe, it, expect, beforeEach } from 'vitest';
import {
  DISTRACTION_CSS,
  DISTRACTION_STYLE_ID,
  installDistractionStyles,
  isHomePage,
  isShortsPage,
} from '@/lib/distractions';

describe('isShortsPage', () => {
  it('is true for the Shorts root and Short paths', () => {
    expect(isShortsPage('https://www.youtube.com/shorts')).toBe(true);
    expect(isShortsPage('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe(true);
    expect(isShortsPage('https://youtube.com/shorts/dQw4w9WgXcQ')).toBe(true);
  });

  it('is true on mobile YouTube', () => {
    expect(isShortsPage('https://m.youtube.com/shorts/dQw4w9WgXcQ')).toBe(true);
  });

  it('ignores query and hash params', () => {
    expect(isShortsPage('https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share')).toBe(true);
    expect(isShortsPage('https://www.youtube.com/shorts/dQw4w9WgXcQ#pt=q')).toBe(true);
  });

  it('is false for other YouTube pages', () => {
    expect(isShortsPage('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(false);
    expect(isShortsPage('https://www.youtube.com/')).toBe(false);
    expect(isShortsPage('https://www.youtube.com/shortsfeed')).toBe(false);
  });

  it('is false for non-YouTube hosts and invalid URLs', () => {
    expect(isShortsPage('https://example.com/shorts/dQw4w9WgXcQ')).toBe(false);
    expect(isShortsPage('https://notyoutube.com/shorts/dQw4w9WgXcQ')).toBe(false);
    expect(isShortsPage('not a url')).toBe(false);
  });
});

describe('isHomePage', () => {
  it('is true for the root path, with or without query params', () => {
    expect(isHomePage('https://www.youtube.com/')).toBe(true);
    expect(isHomePage('https://m.youtube.com/')).toBe(true);
    expect(isHomePage('https://www.youtube.com/?app=desktop')).toBe(true);
  });

  it('is false for other YouTube pages', () => {
    expect(isHomePage('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(false);
    expect(isHomePage('https://www.youtube.com/results?search_query=cats')).toBe(false);
    expect(isHomePage('https://www.youtube.com/feed/subscriptions')).toBe(false);
  });

  it('is false on other YouTube apps such as Music and TV', () => {
    expect(isHomePage('https://music.youtube.com/')).toBe(false);
    expect(isHomePage('https://tv.youtube.com/')).toBe(false);
  });

  it('is false for non-YouTube hosts and invalid URLs', () => {
    expect(isHomePage('https://example.com/')).toBe(false);
    expect(isHomePage('not a url')).toBe(false);
  });
});

describe('installDistractionStyles', () => {
  beforeEach(() => {
    document.getElementById(DISTRACTION_STYLE_ID)?.remove();
  });

  it('attaches a style element with the distraction CSS', () => {
    const style = installDistractionStyles(document);

    expect(style.id).toBe(DISTRACTION_STYLE_ID);
    expect(style.textContent).toBe(DISTRACTION_CSS);
    expect(document.getElementById(DISTRACTION_STYLE_ID)).toBe(style);
  });

  it('leaves the watch-page playlist panel untouched', () => {
    expect(DISTRACTION_CSS).not.toContain('ytd-playlist-panel-renderer');
  });

  it('does not duplicate the style element when called twice', () => {
    const first = installDistractionStyles(document);
    const second = installDistractionStyles(document);

    expect(second).toBe(first);
    expect(document.querySelectorAll(`#${DISTRACTION_STYLE_ID}`)).toHaveLength(1);
  });
});
