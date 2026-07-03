import { describe, it, expect } from 'vitest';
import { parseVideoId, isWatchPage, isQueueOpen } from '@/lib/youtube';

describe('parseVideoId', () => {
  it('parses /watch?v=', () => {
    expect(parseVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s')).toBe('dQw4w9WgXcQ');
  });

  it('parses youtu.be short links', () => {
    expect(parseVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('parses /shorts, /embed, /live', () => {
    expect(parseVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0')).toBe('dQw4w9WgXcQ');
    expect(parseVideoId('https://www.youtube.com/live/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('returns null for non-video pages and bad ids', () => {
    expect(parseVideoId('https://www.youtube.com/')).toBeNull();
    expect(parseVideoId('https://www.youtube.com/results?search_query=cats')).toBeNull();
    expect(parseVideoId('https://www.youtube.com/watch?v=tooshort')).toBeNull();
    expect(parseVideoId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseVideoId('not a url')).toBeNull();
  });
});

describe('isWatchPage', () => {
  it('is true only for /watch with a v param on youtube.com', () => {
    expect(isWatchPage('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
    expect(isWatchPage('https://m.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
    expect(isWatchPage('https://www.youtube.com/watch')).toBe(false);
    expect(isWatchPage('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe(false);
    expect(isWatchPage('https://youtu.be/dQw4w9WgXcQ')).toBe(false);
  });
});

describe('isQueueOpen', () => {
  it('detects the #pt=q marker', () => {
    expect(isQueueOpen('https://www.youtube.com/watch?v=dQw4w9WgXcQ#pt=q')).toBe(true);
    expect(isQueueOpen('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(false);
  });
});
