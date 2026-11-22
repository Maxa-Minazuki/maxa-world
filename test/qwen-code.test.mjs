import { test } from 'node:test'
import assert from 'node:assert/strict'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import qwen, { partsText } from '../server/harnesses/qwen-code.mjs'
import { withEnv, withNoCli } from './support/env.mjs'

/**
 * Qwen Code, faked on disk the way the CLI lays it out:
 * <QWEN_HOME>/projects/<sanitized cwd>/chats/<sessionId>.jsonl
 */
const S1 = '3f2a9c1e-5b7d-4e8f-9a01-23456789abcd'
const S2 = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e'
const S3 = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'

const at = (s) => new Date(Date.now() - s * 1000).toISOString()
const envelope = (type, extra, secondsAgo, cwd = '/home/maxa/selunea') => ({
  uuid: Math.random().toString(16).slice(2),
  parentUuid: null,
  sessionId: S1,
  timestamp: at(secondsAgo),
  type,
  cwd,
  version: '0.28.4',
  gitBranch: 'main',
  ...extra,
})
const user = (text, secondsAgo, cwd) => envelope('user', { message: { role: 'user', parts: [{ text }] } }, secondsAgo, cwd)
const reply = (text, secondsAgo) => envelope('assistant', { message: { role: 'model', parts: [{ text }] }, model: 'qwen3-coder-plus' }, secondsAgo)
const titled = (customTitle, secondsAgo) => envelope('system', { subtype: 'custom_title', systemPayload: { customTitle, titleSource: 'auto' } }, secondsAgo)

async function fixture(sessions) {
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'qwen-home-'))
  for (const { id, records, archived = false, project = '-home-maxa-selunea', raw = '' } of sessions) {
    const dir = path.join(home, 'projects', project, 'chats', ...(archived ? ['archive'] : []))
    await fsp.mkdir(dir, { recursive: true })
    await fsp.writeFile(path.join(dir, `${id}.jsonl`), records.map((r) => JSON.stringify(r)).join('\n') + '\n' + raw)
  }
  return home
}

const scanIn = (home) => withEnv({ QWEN_HOME: home, QWEN_RUNTIME_DIR: undefined }, () => qwen.scanThreads())

test('Qwen Code is detected by its projects folder, and only then', async () => {
  const empty = await fsp.mkdtemp(path.join(os.tmpdir(), 'qwen-none-'))
  const home = await fixture([{ id: S1, records: [user('hi', 60)] }])
  try {
    assert.equal(await withEnv({ QWEN_HOME: empty, QWEN_RUNTIME_DIR: undefined }, () => qwen.detect()), false)
    assert.equal(await withEnv({ QWEN_HOME: home, QWEN_RUNTIME_DIR: undefined }, () => qwen.detect()), true)
  } finally {
    await fsp.rm(empty, { recursive: true, force: true })
    await fsp.rm(home, { recursive: true, force: true })
  }
})

test('a session becomes a thread: custom title, real cwd as the zone, waiting on you after a reply', async () => {
  const home = await fixture([
    {
      id: S1,
      records: [
        user('<system-reminder>ignore me</system-reminder>Build the RSVP form', 300),
        reply('Done — the form posts to Telegram.', 240),
        titled('RSVP form + Telegram', 230),
      ],
    },
  ])
  try {
    const [t] = await scanIn(home)
    assert.equal(t.id, `qwen-code:${S1}`)
    assert.equal(t.title, 'RSVP form + Telegram')
    assert.equal(t.preview, 'Build the RSVP form')
    assert.equal(t.project, 'selunea', 'the zone is named from the cwd in the records, not the lossy folder name')
    assert.equal(t.cwd, '/home/maxa/selunea')
    assert.equal(t.gitBranch, 'main')
    assert.equal(t.model, 'qwen3-coder-plus')
    assert.equal(t.unread, true)
    assert.equal(t.running, false)
    assert.equal(t.archived, false)
    assert.ok(t.sizeBytes > 0)
    assert.deepEqual(t.ref, { sessionId: S1, cwd: '/home/maxa/selunea' })
    for (const [k, v] of Object.entries(t)) assert.notEqual(v, undefined, `${k} is undefined`)
  } finally {
    await fsp.rm(home, { recursive: true, force: true })
  }
})

test('with no title record the first prompt is the title; a half-written last line is skipped', async () => {
  const home = await fixture([{ id: S1, records: [user('Add Kazakh to the landing page', 120)], raw: '{"type":"assis' }])
  try {
    const [t] = await scanIn(home)
    assert.equal(t.title, 'Add Kazakh to the landing page')
    assert.equal(t.unread, false, 'your own message last: nothing is waiting on you')
  } finally {
    await fsp.rm(home, { recursive: true, force: true })
  }
})

test('archived sessions are reported as archived; ledgers and non-session files are not sessions', async () => {
  const home = await fixture([
    { id: S1, records: [user('live one', 60)] },
    { id: S2, records: [user('old one', 6000)], archived: true },
  ])
  const chats = path.join(home, 'projects', '-home-maxa-selunea', 'chats')
  await fsp.writeFile(path.join(chats, `${S3}.ledger.jsonl`), '{}\n')
  await fsp.writeFile(path.join(chats, 'notes.jsonl'), '{}\n')
  try {
    const threads = await scanIn(home)
    assert.deepEqual(threads.map((t) => t.id).sort(), [`qwen-code:${S1}`, `qwen-code:${S2}`].sort())
    assert.equal(threads.find((t) => t.id.endsWith(S2)).archived, true)
  } finally {
    await fsp.rm(home, { recursive: true, force: true })
  }
})

test('a live runtime file with a real pid means running; a dead pid does not', async () => {
  const home = await fixture([{ id: S1, records: [user('refactor the plots', 5)] }])
  const chats = path.join(home, 'projects', '-home-maxa-selunea', 'chats')
  const status = (pid) => JSON.stringify({ sessionId: S1, pid, hostname: os.hostname(), pidNs: null, procStart: null })
  try {
    await fsp.writeFile(path.join(chats, `${S1}.runtime.json`), status(process.pid))
    assert.equal((await scanIn(home))[0].running, true)
    // A pid far past any real one: the CLI crashed and left its file behind.
    await fsp.writeFile(path.join(chats, `${S1}.runtime.json`), status(2 ** 22 + 12345))
    await fsp.utimes(path.join(chats, `${S1}.jsonl`), new Date(), new Date(Date.now() + 1000)) // bust the cache
    assert.equal((await scanIn(home))[0].running, false)
  } finally {
    await fsp.rm(home, { recursive: true, force: true })
  }
})

test('a failed tool call as the last word marks the thread as errored', async () => {
  const failed = envelope('tool_result', { toolCallResult: { callId: 'c1', status: 'error' } }, 30)
  const home = await fixture([{ id: S1, records: [user('run the tests', 90), failed] }])
  try {
    assert.equal((await scanIn(home))[0].hasError, true)
  } finally {
    await fsp.rm(home, { recursive: true, force: true })
  }
})

test('partsText reads Gemini-style content and leaves thoughts out', () => {
  assert.equal(partsText({ parts: [{ text: 'a' }, { thought: true, text: 'secret' }, { text: 'b' }] }), 'a\nb')
  assert.equal(partsText('plain'), 'plain')
  assert.equal(partsText(null), '')
})

test('opening refuses a bad id, and says so when qwen is not installed', async () => {
  assert.equal((await qwen.openThread({ sessionId: '../../etc' })).ok, false)
  await withNoCli(async () => {
    const res = await qwen.openThread({ sessionId: S1, cwd: '/tmp' })
    assert.equal(res.ok, false)
    assert.match(res.error, /not installed/)
  })
})
