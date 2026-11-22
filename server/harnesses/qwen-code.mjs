/**
 * Harness adapter: Qwen Code (Alibaba's open-source coding agent, `qwen` on the command line).
 *
 * Where it keeps things was read out of the published package (@qwen-code/qwen-code 0.28.x)
 * rather than guessed:
 *
 *   <root>/projects/<sanitized cwd>/chats/<sessionId>.jsonl          one session, one JSON record per line
 *   <root>/projects/<sanitized cwd>/chats/<sessionId>.runtime.json   present while a CLI has it open
 *   <root>/projects/<sanitized cwd>/chats/archive/…                  sessions archived in Qwen itself
 *
 * `<root>` is `QWEN_RUNTIME_DIR`, else `QWEN_HOME`, else `~/.qwen` — the CLI's own precedence.
 * The project folder name is the cwd with every non-alphanumeric character turned into `-`
 * (lower-cased on Windows), which cannot be reversed — so the real cwd is taken from the
 * records themselves, which each carry it.
 *
 * Records share an envelope — `uuid`, `parentUuid`, `sessionId`, `timestamp`, `type`
 * (`user` / `assistant` / `tool_result` / `system`), `cwd`, `version`, `gitBranch` — with the
 * turn in `message` as Gemini-style `{ role, parts: [{ text }] }`. A title, when the session
 * has one, is a `system` record with `subtype: "custom_title"` carrying `customTitle`; the
 * last one wins, the way Qwen's own picker reads it.
 *
 * Read-only: no writes, no subprocess. Qwen has no URL scheme, so a thread opens by running
 * `qwen --resume <id>` in a terminal, when `qwen` is installed.
 */
import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { exists, jsonLines, listDirs, readHead, readTail, findExecutable } from '../lib/fsutil.mjs'

const HOME = os.homedir()
/** Resolved per call, so the suite can point it at a fixture without re-importing. */
const qwenRoot = () => process.env.QWEN_RUNTIME_DIR || process.env.QWEN_HOME || path.join(HOME, '.qwen')
const projectsDir = () => path.join(qwenRoot(), 'projects')

const HEAD_BYTES = 128 * 1024
const TAIL_BYTES = 48 * 1024
/** A session with no live runtime file but a write this recent is still treated as running. */
const ACTIVE_WINDOW_MS = 90 * 1000

/** Qwen's own session-id shape: a UUID. Anything else in `chats/` is not a session. */
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Prefixed, per the contract in `server/harnesses/README.md`. */
const ID = (raw) => `qwen-code:${raw}`

const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim()

/** The text of a Gemini-style Content, or of a plain string. */
export function partsText(message) {
  if (!message) return ''
  if (typeof message === 'string') return message
  const parts = Array.isArray(message.parts) ? message.parts : Array.isArray(message) ? message : []
  return parts
    .map((p) => (typeof p === 'string' ? p : typeof p?.text === 'string' && !p.thought ? p.text : ''))
    .filter(Boolean)
    .join('\n')
}

/** What a person typed, without the context blocks the CLI wraps round it. */
function promptOf(record) {
  const raw = partsText(record?.message)
  return clean(raw.replace(/<(system-reminder|context|ide-context)[^>]*>[\s\S]*?<\/\1>/gi, ' '))
}

/** Every session file under every project, newest scan first. Archived ones are flagged. */
async function scanFiles() {
  const out = []
  for (const projectDir of await listDirs(projectsDir())) {
    for (const [dir, archived] of [
      [path.join(projectDir, 'chats'), false],
      [path.join(projectDir, 'chats', 'archive'), true],
    ]) {
      let names
      try {
        names = await fsp.readdir(dir)
      } catch {
        continue
      }
      for (const name of names) {
        if (!name.endsWith('.jsonl') || name.endsWith('.ledger.jsonl')) continue
        const id = name.slice(0, -'.jsonl'.length)
        if (!SESSION.test(id)) continue
        const file = path.join(dir, name)
        try {
          const st = await fsp.stat(file)
          if (!st.size) continue
          out.push({ id, file, dir, archived, size: st.size, mtime: st.mtimeMs, born: st.birthtimeMs })
        } catch {
          /* vanished between readdir and stat */
        }
      }
    }
  }
  return out
}

/**
 * Is a CLI holding this session right now? Qwen writes `<id>.runtime.json` beside the
 * transcript with the owning process's pid while it is open. The pid is checked, since a
 * crashed CLI leaves its file behind. On another host the file proves nothing.
 */
async function liveRuntime(entry) {
  const file = path.join(entry.dir, `${entry.id}.runtime.json`)
  try {
    const status = JSON.parse(await fsp.readFile(file, 'utf8'))
    if (status?.sessionId && status.sessionId !== entry.id) return false
    if (status?.hostname && status.hostname !== os.hostname()) return false
    if (!Number.isInteger(status?.pid)) return false
    process.kill(status.pid, 0)
    return true
  } catch (err) {
    // EPERM: the process exists, it is just not ours to signal.
    return err?.code === 'EPERM'
  }
}

const parseCache = new Map()

/** Head and tail facts for one session, cached against size and mtime. */
async function facts(entry) {
  const hit = parseCache.get(entry.file)
  if (hit && hit.mtime === entry.mtime && hit.size === entry.size) return hit.value

  const value = { prompt: '', title: '', cwd: '', gitBranch: '', model: '', startedAt: 0, lastType: '', lastAt: 0, errored: false }
  try {
    for (const r of jsonLines(await readHead(entry.file, HEAD_BYTES))) {
      if (!value.startedAt && r?.timestamp) value.startedAt = Date.parse(r.timestamp) || 0
      if (!value.cwd && typeof r?.cwd === 'string') value.cwd = r.cwd
      if (!value.gitBranch && typeof r?.gitBranch === 'string') value.gitBranch = r.gitBranch
      if (!value.prompt && r?.type === 'user') value.prompt = promptOf(r)
      if (r?.customTitle) value.title = clean(r.customTitle)
      if (r?.systemPayload?.customTitle) value.title = clean(r.systemPayload.customTitle)
      if (!value.model && typeof r?.model === 'string') value.model = r.model
    }
    for (const r of jsonLines(await readTail(entry.file, TAIL_BYTES))) {
      if (r?.customTitle) value.title = clean(r.customTitle)
      if (r?.systemPayload?.customTitle) value.title = clean(r.systemPayload.customTitle)
      if (typeof r?.model === 'string') value.model = r.model
      if (r?.type === 'user' || r?.type === 'assistant' || r?.type === 'tool_result') {
        value.lastType = r.type
        value.lastAt = Date.parse(r.timestamp) || value.lastAt
        // A failed tool call or an API error as the last word is what an "errored" thread is.
        value.errored = r.type === 'tool_result' ? r?.toolCallResult?.status === 'error' : Boolean(r?.error)
      }
    }
  } catch {
    /* mid-write, or vanished: whatever was read stands */
  }
  parseCache.set(entry.file, { mtime: entry.mtime, size: entry.size, value })
  return value
}

async function scanThreads() {
  const entries = await scanFiles()
  const now = Date.now()
  const threads = []
  for (const entry of entries) {
    const f = await facts(entry)
    const live = await liveRuntime(entry)
    const cwd = f.cwd
    const lastActivityAt = f.lastAt || entry.mtime
    const running = live && f.lastType !== 'assistant' ? true : live && now - entry.mtime < ACTIVE_WINDOW_MS
    threads.push({
      id: ID(entry.id),
      title: (f.title || f.prompt || 'Untitled thread').slice(0, 120),
      preview: f.prompt.slice(0, 240),
      project: cwd ? path.basename(cwd) : 'unknown',
      projectPath: cwd,
      worktree: '',
      cwd,
      gitBranch: f.gitBranch || '',
      model: f.model || 'qwen',
      effort: '',
      createdAt: f.startedAt || entry.born || entry.mtime,
      lastActivityAt,
      lastFocusedAt: 0,
      // The model has had the last word and nobody has answered: it is waiting on you.
      unread: !running && f.lastType === 'assistant' && now - lastActivityAt < 3 * 86400000,
      running,
      hasError: f.errored,
      starred: false,
      routine: '',
      prState: '',
      archived: entry.archived,
      sizeBytes: entry.size,
      source: 'cli',
      canOpen: true,
      ref: { sessionId: entry.id, cwd },
    })
  }
  return threads
}

async function openThread(ref) {
  const id = ref?.sessionId
  if (typeof id !== 'string' || !SESSION.test(id)) return { ok: false, error: 'No Qwen Code session id on that thread' }
  const bin = await findExecutable('qwen')
  if (!bin) return { ok: false, error: 'Qwen Code (`qwen`) is not installed on this machine' }
  const cwd = typeof ref?.cwd === 'string' ? ref.cwd : ''
  // No deep link: the CLI resuming the same session is the whole of "open".
  return { ok: true, url: '', command: { argv: [bin, '--resume', id], cwd } }
}

async function newSession(dir) {
  const bin = await findExecutable('qwen')
  if (!bin) return { ok: false, error: 'Qwen Code (`qwen`) is not installed on this machine' }
  return { ok: true, url: '', command: { argv: [bin], cwd: String(dir || '') } }
}

const detect = () => exists(projectsDir())

export default {
  id: 'qwen-code',
  name: 'Qwen Code',
  detect,
  scanThreads,
  openThread,
  newSession,
  get paths() {
    return { QWEN_ROOT: qwenRoot(), PROJECTS: projectsDir() }
  },
}
