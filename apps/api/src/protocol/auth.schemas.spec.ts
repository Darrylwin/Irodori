import {
  displayNameSchema,
  emailSchema,
  newPasswordSchema,
  registerBodySchema,
} from './auth.schemas.js';

describe('displayNameSchema', () => {
  it.each(['Alice', 'Jean-Luc', 'Zoé', '日本語', 'a b_c', 'x'.repeat(24)])(
    'accepts %j',
    (name) => {
      expect(displayNameSchema.safeParse(name).success).toBe(true);
    },
  );

  it('trims the name', () => {
    expect(displayNameSchema.parse('  Alice  ')).toBe('Alice');
  });

  it.each(['', '   ', 'x'.repeat(25), '<b>', 'bob@home', 'smile 😀'])(
    'refuses %j',
    (name) => {
      expect(displayNameSchema.safeParse(name).success).toBe(false);
    },
  );
});

describe('emailSchema', () => {
  it('normalizes to lowercase and trims', () => {
    expect(emailSchema.parse(' Bob@Example.COM ')).toBe('bob@example.com');
  });

  it.each(['bob', 'bob@', '@example.com', ''])('refuses %j', (email) => {
    expect(emailSchema.safeParse(email).success).toBe(false);
  });
});

describe('newPasswordSchema', () => {
  it('requires 10 characters at least', () => {
    expect(newPasswordSchema.safeParse('x'.repeat(9)).success).toBe(false);
    expect(newPasswordSchema.safeParse('x'.repeat(10)).success).toBe(true);
  });

  it('bounds the length', () => {
    expect(newPasswordSchema.safeParse('x'.repeat(129)).success).toBe(false);
  });
});

describe('registerBodySchema', () => {
  it('refuses an unknown field', () => {
    const result = registerBodySchema.safeParse({
      email: 'bob@example.com',
      password: 'a-long-password',
      role: 'admin',
    });
    expect(result.success).toBe(false);
  });
});
