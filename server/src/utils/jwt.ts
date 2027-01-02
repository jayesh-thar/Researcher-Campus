import jwt from 'jsonwebtoken';

function getRequiredSecret(envName: 'JWT_SECRET' | 'JWT_REFRESH_SECRET', devFallback: string): string {
  const value = process.env[envName]?.trim();
  if (value && value.length >= 16) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`[Security] Missing or too-short ${envName}. Refusing to start in production without strong secrets.`);
  }
  return devFallback;
}

const JWT_SECRET = getRequiredSecret(
  'JWT_SECRET',
  'dev_only_jwt_access_secret_do_not_use_in_production_32ch'
);
const JWT_REFRESH_SECRET = getRequiredSecret(
  'JWT_REFRESH_SECRET',
  'dev_only_jwt_refresh_secret_do_not_use_in_production_32ch'
);

export interface TokenPayload {
  userId: string;
  email: string;
  tier: 'FREE' | 'PRO' | 'LAB';
}

export function signAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '15m' });
}

export function signRefreshToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '7d' });
}

export function verifyAccessToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as TokenPayload;
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, JWT_REFRESH_SECRET) as TokenPayload;
  } catch {
    return null;
  }
}
