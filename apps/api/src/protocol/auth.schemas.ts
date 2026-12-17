import { z } from 'zod';

// ASSUMPTION: "letters and digits" of the specification (5.1) is read as any
// Unicode letter or digit, so that names such as "Zoé" or "日本語" are valid.
export const displayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .regex(/^[\p{L}\p{N} _-]+$/u, 'letters, digits, spaces, "-" and "_" only');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254));

// ASSUMPTION: the upper bound (128) is not in the specification. It keeps an
// attacker from sending megabytes of password to argon2.
export const newPasswordSchema = z.string().min(10).max(128);

export const guestBodySchema = z.strictObject({
  displayName: displayNameSchema,
});

export const registerBodySchema = z.strictObject({
  email: emailSchema,
  password: newPasswordSchema,
  displayName: displayNameSchema.optional(),
});

export const loginBodySchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const refreshBodySchema = z.strictObject({
  refreshToken: z.string().min(1).max(256),
});

export const updateMeBodySchema = z.strictObject({
  displayName: displayNameSchema,
});

export type GuestBody = z.infer<typeof guestBodySchema>;
export type RegisterBody = z.infer<typeof registerBodySchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type RefreshBody = z.infer<typeof refreshBodySchema>;
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;
