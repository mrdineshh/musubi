import { describe, expect, it } from 'vitest';
import { QUICK_ACTIONS, ago, initials } from './home-actions';

describe('home-actions', () => {
  const now = new Date(2026, 11, 8, 12, 0).getTime();

  it('says how long ago in short words', () => {
    expect(ago(new Date(now - 20_000).toISOString(), now)).toBe('Just now');
    expect(ago(new Date(now - 5 * 60_000).toISOString(), now)).toBe('5 min');
    expect(ago(new Date(now - 3 * 3_600_000).toISOString(), now)).toBe('3 h');
    expect(ago(new Date(2026, 11, 7, 9, 0).toISOString(), now)).toBe('Yesterday');
    expect(ago(new Date(2026, 11, 4, 9, 0).toISOString(), now)).toBe('4 days');
    expect(ago(new Date(2026, 10, 20, 9, 0).toISOString(), now)).toMatch(/20/);
  });

  it('makes initials from a name', () => {
    expect(initials('Meera Sharma')).toBe('MS');
    expect(initials('Ravi')).toBe('R');
    expect(initials(null)).toBe('M');
  });

  it('only opens pages, each with a form to fill', () => {
    for (const a of Object.values(QUICK_ACTIONS)) {
      expect(a.route.startsWith('/')).toBe(true);
      expect(Object.keys(a.query).length).toBe(1);
    }
    expect(QUICK_ACTIONS['NEW_ORDER'].query).toEqual({ kind: 'ORDER' });
  });
});
