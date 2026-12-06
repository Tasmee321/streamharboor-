import { statSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

export const isRender = (env) => env.RENDER === 'true';
export const loopback = (hostname) => ['localhost','127.0.0.1','[::1]'].includes(hostname);

export function deploymentOrigin(env) {
  const configured = env.APP_URL?.trim() || (isRender(env) && env.RENDER_EXTERNAL_URL?.trim());
  if (isRender(env) && !configured) throw new Error('Set APP_URL or use the RENDER_EXTERNAL_URL from the web service.');
  const base = new URL(configured || 'http://127.0.0.1:'+(env.PORT || 3000));
  if (!['http:','https:'].includes(base.protocol) || ((isRender(env) || !loopback(base.hostname)) && base.protocol !== 'https:')) {
    throw new Error('Public APP_URL must use HTTPS.');
  }
  if (base.pathname !== '/' || base.search || base.hash || base.username || base.password) throw new Error('APP_URL must be an origin.');
  return base;
}

export function deploymentDatabase(env, fallback) {
  const folder = env.APP_DATA_DIR?.trim();
  if (isRender(env)) {
    if (!folder || !isAbsolute(folder) || !statSync(folder,{throwIfNoEntry:false})?.isDirectory()) {
      throw new Error('Configure Turso or mount a Render persistent disk and set APP_DATA_DIR to its absolute mount path.');
    }
    return join(folder,'yasir.sqlite');
  }
  return folder ? resolve(folder,'yasir.sqlite') : fallback;
}
