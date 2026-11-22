/**
 * Demo mode — open the colony with `?demo` and it runs on a made-up class instead of this
 * machine's threads: a handful of departments whose classmates start work, finish, get
 * stuck and wait on you on their own schedules. It is what the README's video was recorded
 * on, and it is a scene that is the same on every machine, which the benchmark wants too.
 *
 * Statuses are a pure function of the wall clock, so polling it is cheap and stateless.
 */

const DEPARTMENTS = [
  { name: 'SELUNEA', titles: ['Wedding invite: hero section', 'RSVP form + Telegram bot', 'Toi landing in Kazakh', 'Gallery parallax'] },
  { name: 'Bilim al', titles: ['RAG over lecture PDFs', 'Flashcards SM-2', 'Quiz generator', 'Kazakh TTS reader', 'Focus timer'] },
  { name: 'TENSEI', titles: ['Workload balancer', '"Who takes it?" button', 'Team dashboard'] },
  { name: 'Engineering', titles: ['Fix flaky tests', 'Postgres indexes', 'Auth refresh rotation', 'CI pipeline', 'API rate limits'] },
  { name: 'Design Studio', titles: ['Sakura palette', 'Anime sky shader', 'Department plates'] },
  { name: 'QA Lab', titles: ['Playwright smoke run', 'Perf bench vs upstream', 'Windows test fixes'] },
]

/** Per-thread rhythm: [seconds working, seconds waiting on you, seconds idle] and a phase. */
function rhythm(seed) {
  const r = (n) => ((Math.imul(seed + n * 977, 2654435761) >>> 0) % 1000) / 1000
  return { work: 22 + r(1) * 30, wait: 4 + r(2) * 7, idle: 10 + r(3) * 25, phase: r(4) * 90 }
}

export function demoThreads(now = Date.now()) {
  const t = now / 1000
  const threads = []
  let seed = 7
  for (const dept of DEPARTMENTS) {
    dept.titles.forEach((title, i) => {
      seed += 13
      const id = `demo-${dept.name.toLowerCase().replace(/[^a-z]+/g, '-')}-${i}`
      const rh = rhythm(seed)
      const cycle = rh.work + rh.wait + rh.idle
      const at = (t + rh.phase) % cycle
      const thread = {
        id,
        project: dept.name,
        cwd: `/demo/${dept.name}`,
        title,
        harness: 'claude-code',
        harnessName: 'Claude Code',
        createdAt: now - (3 + seed % 20) * 86400000,
        lastActivityAt: now - 60000,
        sizeBytes: 40000 + (seed % 9) * 90000,
        running: at < rh.work,
        unread: at >= rh.work && at < rh.work + rh.wait,
        hasError: false,
        prState: null,
      }
      // One classmate in QA is stuck for a while every few minutes; one in Engineering
      // ships and celebrates now and then — so every state shows up within a minute or two.
      if (dept.name === 'QA Lab' && i === 0 && t % 150 < 45) {
        thread.hasError = true
        thread.running = false
      }
      if (dept.name === 'Engineering' && i === 1 && t % 120 > 80) {
        thread.prState = 'MERGED'
        thread.running = false
        thread.unread = false
      }
      threads.push(thread)
    })
  }
  return threads
}

export const isDemo = () => new URLSearchParams(location.search).has('demo')
