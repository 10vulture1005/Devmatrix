import { describe, it, expect } from 'vitest';
import { usernameSchema, RESERVED_USERNAMES, evmAddressSchema } from '@web3social/types';

describe('Username Validation', () => {
  it('should accept valid usernames', () => {
    expect(usernameSchema.safeParse('testuser').success).toBe(true);
    expect(usernameSchema.safeParse('user_name').success).toBe(true);
    expect(usernameSchema.safeParse('abc').success).toBe(true);
    expect(usernameSchema.safeParse('a'.repeat(20)).success).toBe(true);
  });

  it('should reject usernames shorter than 3 characters', () => {
    const result = usernameSchema.safeParse('ab');
    expect(result.success).toBe(false);
  });

  it('should reject usernames longer than 20 characters', () => {
    const result = usernameSchema.safeParse('a'.repeat(21));
    expect(result.success).toBe(false);
  });

  it('should reject usernames with special characters', () => {
    expect(usernameSchema.safeParse('user@name').success).toBe(false);
    expect(usernameSchema.safeParse('user name').success).toBe(false);
    expect(usernameSchema.safeParse('user-name').success).toBe(false);
    expect(usernameSchema.safeParse('user.name').success).toBe(false);
  });

  it('should reject usernames starting or ending with underscore', () => {
    expect(usernameSchema.safeParse('_username').success).toBe(false);
    expect(usernameSchema.safeParse('username_').success).toBe(false);
    expect(usernameSchema.safeParse('_username_').success).toBe(false);
  });

  it('should identify reserved usernames', () => {
    for (const reserved of RESERVED_USERNAMES) {
      expect(RESERVED_USERNAMES.includes(reserved as typeof RESERVED_USERNAMES[number])).toBe(true);
    }
    expect((RESERVED_USERNAMES as readonly string[]).includes('admin')).toBe(true);
    expect((RESERVED_USERNAMES as readonly string[]).includes('root')).toBe(true);
    expect((RESERVED_USERNAMES as readonly string[]).includes('randomuser')).toBe(false);
  });
});

describe('EVM Address Validation', () => {
  it('should accept valid EVM addresses', () => {
    const result = evmAddressSchema.safeParse('0x1234567890abcdef1234567890abcdef12345678');
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe('0x1234567890abcdef1234567890abcdef12345678');
    }
  });

  it('should normalize addresses to lowercase', () => {
    const result = evmAddressSchema.safeParse('0x1234567890ABCDEF1234567890ABCDEF12345678');
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe('0x1234567890abcdef1234567890abcdef12345678');
    }
  });

  it('should reject invalid addresses', () => {
    expect(evmAddressSchema.safeParse('not-an-address').success).toBe(false);
    expect(evmAddressSchema.safeParse('0x123').success).toBe(false);
    expect(evmAddressSchema.safeParse('1234567890abcdef1234567890abcdef12345678').success).toBe(false);
  });
});
