import { statSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

export const isProduction = (env) => env.NODE_ENV === 'production';
export const loopback = (hostname) => ['localhost','127.0.0.1','[::1]'].includes(hostname);

export function deploymentOrigin(env) {
  const configured = env.APP_URL?.trim();
  if (isProduction(env) && !configured) throw new Error('Set APP_URL to the public HTTPS origin.');
  const base = new URL(configured || 'http://127.0.0.1:'+(env.PORT || 3000));
  if (!['http:','https:'].includes(base.protocol) || ((isProduction(env) || !loopback(base.hostname)) && base.protocol !== 'https:')) {
    throw new Error('Public APP_URL must use HTTPS.');
  }
  if (base.pathname !== '/' || base.search || base.hash || base.username || base.password) throw new Error('APP_URL must be an origin.');
  return base;
}

export function deploymentDatabase(env, fallback, base=deploymentOrigin(env)) {
  const folder = env.APP_DATA_DIR?.trim();
  if (isProduction(env) || !loopback(base.hostname)) {
    if (!folder || !isAbsolute(folder) || !statSync(folder,{throwIfNoEntry:false})?.isDirectory()) {
      throw new Error('Configure Turso or set APP_DATA_DIR to an existing absolute path on a persistent disk.');
    }
    return join(folder,'yasir.sqlite');
  }
  return folder ? resolve(folder,'yasir.sqlite') : fallback;
}
