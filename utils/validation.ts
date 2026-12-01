// Deliberately loose: something@something.something. The server does the real check.
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isValidEmail = (email: string) => EMAIL_PATTERN.test(email.trim());

// Matches minimum_password_length in the Supabase auth config (Service/supabase/config.toml).
export const MIN_PASSWORD_LENGTH = 8;
