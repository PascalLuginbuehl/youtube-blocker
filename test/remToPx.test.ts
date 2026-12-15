import { describe, it, expect } from 'vitest';
import { remToPxPlugin, replaceRemWithPx } from '@/lib/remToPx';

describe('replaceRemWithPx', () => {
  it('converts whole, decimal, leading-dot, and negative rem values to px', () => {
    expect(replaceRemWithPx('1rem')).toBe('16px');
    expect(replaceRemWithPx('.25rem')).toBe('4px');
    expect(replaceRemWithPx('0.875rem')).toBe('14px');
    expect(replaceRemWithPx('.8rem')).toBe('12.8px');
    expect(replaceRemWithPx('-0.5rem')).toBe('-8px');
    expect(replaceRemWithPx('28rem')).toBe('448px');
  });

  it('converts rem inside CSS functions and shorthand values', () => {
    expect(replaceRemWithPx('calc(100% - 2rem)')).toBe('calc(100% - 32px)');
    expect(replaceRemWithPx('min(1rem, 12px)')).toBe('min(16px, 12px)');
    expect(replaceRemWithPx('0.5rem 1.5rem')).toBe('8px 24px');
    expect(replaceRemWithPx('var(--text-sm, 0.875rem)')).toBe('var(--text-sm, 14px)');
  });

  it('leaves urls, quoted strings, custom property names, and other units untouched', () => {
    expect(replaceRemWithPx('url(data:font/woff2;base64,A1rem+B)')).toBe('url(data:font/woff2;base64,A1rem+B)');
    expect(replaceRemWithPx('"1rem"')).toBe('"1rem"');
    expect(replaceRemWithPx("'0.5rem'")).toBe("'0.5rem'");
    expect(replaceRemWithPx('var(--foo-1rem)')).toBe('var(--foo-1rem)');
    expect(replaceRemWithPx('1.5em 12px 100%')).toBe('1.5em 12px 100%');
  });
});

describe('remToPxPlugin', () => {
  it('rewrites rem declarations via its PostCSS Declaration visitor', () => {
    const plugin = remToPxPlugin();
    const decl = { value: '.625rem' };

    plugin.Declaration(decl);

    expect(decl.value).toBe('10px');
  });
});
