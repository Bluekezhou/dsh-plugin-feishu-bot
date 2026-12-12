// Read-only import of a binding made before this plugin existed. Nothing here
// writes, creates, or changes the old feishu-session or remote-access state.
import { DatabaseSync } from 'node:sqlite';
import { constants as F, lstatSync, openSync, closeSync, fstatSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export const validCreds = c => !!c && typeof c.appId === 'string' && /^cli_[\w-]{1,64}$/.test(c.appId)
  && typeof c.appSecret === 'string' && /^[\x21-\x7e]{1,512}$/.test(c.appSecret)
  && typeof c.openId === 'string' && /^ou_[\w-]{1,64}$/.test(c.openId);
export const creds = c => ({ appId: c.appId, appSecret: c.appSecret, openId: c.openId });

const privateStat = st => !(st.mode & 0o077) && (!process.getuid || st.uid === process.getuid());
const privateDir = dir => { const s = lstatSync(dir); if (!s.isDirectory() || !privateStat(s)) throw Error('insecure_state_directory'); };

/** remote-access's own binding, with the revision digest feishu-session pinned its grant to. */
export function readRemoteBinding(dir) {
  try {
    privateDir(dir);
    const file = join(dir, 'auth.sqlite'), st = lstatSync(file);
    if (!privateStat(st) || !st.isFile()) return null;
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const c = JSON.parse(db.prepare("SELECT v FROM cfg WHERE k='feishu'").get()?.v || 'null');
      if (!validCreds(c)) return null;
      return { ...creds(c), revision: createHash('sha256').update(JSON.stringify([c.appId, c.openId, c.appSecret, c.revision || ''])).digest('hex') };
    } finally { db.close(); }
  } catch { return null; }
}

function readGrant(dir) {
  let fd;
  try {
    privateDir(dir);
    fd = openSync(join(dir, 'grant.json'), F.O_RDONLY | F.O_NOFOLLOW | F.O_NONBLOCK);
    const st = fstatSync(fd);
    if (!privateStat(st) || !st.isFile() || st.size > 4096) return null;
    const value = JSON.parse(readFileSync(fd, 'utf8'));
    return value?.version === 1 && typeof value.revision === 'string' ? value : null;
  } catch { return null; } finally { if (fd !== undefined) closeSync(fd); }
}

/**
 * The binding feishu-session was actually using, or null. Only an explicit, still
 * valid feishu-session grant is imported: a remote-access binding the user never
 * granted to Feishu sessions stays where it is.
 */
export function readLegacyBinding({ env = process.env, home = homedir() } = {}) {
  const remote = resolve(env.DSH_REMOTE_ACCESS_DIR || env.DSH_VPN_LOGIN_DIR || join(home, '.dsh', 'remote-access'));
  // Exactly the folder feishu-session itself used (its sessionDir()); never another profile's leftovers.
  const dir = resolve(env.DSH_FEISHU_SESSION_DIR || join(env.DSH_PROFILE_DIR || join(home, '.dsh'), 'feishu-session'));
  const g = readGrant(dir);
  if (!g) return null;
  if (g.source === 'scan' && validCreds(g.config)) return { ...creds(g.config), source: 'migrated-session-scan' };
  if (g.source === 'remote') {
    const r = readRemoteBinding(remote);
    if (r && r.revision === g.remoteRevision) return { ...creds(r), source: 'migrated-remote' };
  }
  return null; // An invalid or stale grant means "not bound".
}
