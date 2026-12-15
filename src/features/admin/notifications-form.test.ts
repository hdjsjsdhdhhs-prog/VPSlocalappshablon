import { describe, expect, it } from 'vitest';
import { isNotificationsFormDirty } from './notifications-form';

describe('isNotificationsFormDirty', () => {
  it('a typed token is a change; blanks are not', () => {
    expect(isNotificationsFormDirty('', null, '@a')).toBe(false);
    expect(isNotificationsFormDirty('   ', null, '@a')).toBe(false);
    expect(isNotificationsFormDirty('t', null, '@a')).toBe(true);
  });

  it('the channel is a change only when it differs from the stored one', () => {
    expect(isNotificationsFormDirty('', '@a', '@a')).toBe(false);
    expect(isNotificationsFormDirty('', ' @a ', '@a')).toBe(false);
    expect(isNotificationsFormDirty('', '@b', '@a')).toBe(true);
    expect(isNotificationsFormDirty('', '', '@a')).toBe(true);
  });

  it('nothing stored: an emptied channel is not a change', () => {
    expect(isNotificationsFormDirty('', '', null)).toBe(false);
    expect(isNotificationsFormDirty('', '@a', null)).toBe(true);
  });
});
