import { test, expect, mock } from 'claude-code/testing'

const SPINNER = {
  plugin: 'sidecard-mod',
  surface: 'terminal',
  component: 'Spinner',
  props: { word: 'Thinking', message: null, suffix: '…', mode: 'thinking' },
} as const

test('spinner is left alone before any turn starts', async ($, on) => {
  // Stand in for Claude Code's own spinner drawing
  on('ui.render', async ($, e) => $.ui.resolve(e).Text({ children: ['engine spinner'] }))
  const ui = await $.ui.mount(SPINNER as never)
  expect(await ui.find({ type: 'Text', text: /engine spinner/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /◇/ })).toBeUndefined()
  await ui.unmount()
})

// `$.command.run` is typed with fields the engine stamps itself; the tests only need the text
const review = async ($: any, args: string): Promise<string> =>
  ((await $.command.run({ command: 'sidecard', args })) as { text?: string }).text ?? ''

const DAY = 86_400_000
const NOW = 100 * DAY
const entry = (id: string, category: string, body: string, shows: number[], extra = {}) => ({
  card: { id, category, body, ...extra },
  shows,
})
const HISTORY = {
  a: entry('a', 'french', 'pourtant\nhowever', [NOW - 5 * DAY]),
  b: entry('b', 'llm', 'Why do LLMs hallucinate?', [NOW - 2 * DAY], { reveal: { afterSeconds: 6, body: 'They predict plausible text.' } }),
  c: entry('c', 'french', 'depuis', [NOW - 3_600_000]),
}

test('/sidecard review lists the last 10 by default, newest first, answers included', async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on, { history: HISTORY })
  mock.env(on, { HOME: '/nonexistent' })
  const text = await review($, 'review')
  expect(text).toContain('Recent cards (3)')
  expect(text.indexOf('depuis')).toBeLessThan(text.indexOf('Why do LLMs'))
  expect(text.indexOf('Why do LLMs')).toBeLessThan(text.indexOf('pourtant'))
  expect(text).toContain('→ They predict plausible text.')
})

test('/sidecard review n limits the list; bad n and empty history say so', async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on, { history: HISTORY })
  mock.env(on, { HOME: '/nonexistent' })
  const two = await review($, 'review 2')
  expect(two).toContain('Recent cards (2)')
  expect(two).not.toContain('pourtant')
  expect(await review($, 'review abc')).toContain('Usage')
  expect(await review($, 'review 0')).toContain('Usage')
})

test('/sidecard review with no history says there are no cards yet', async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on, {})
  mock.env(on, { HOME: '/nonexistent' })
  expect(await review($, 'review')).toContain('No cards yet')
})

const BAND = {
  plugin: 'sidecard',
  surface: 'terminal',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isWorking: false, maxRows: 20, bodyColumns: 80 },
} as const

// One bundled category on disk, generation off, nothing beneath the plugin but these stubs
const quizSession = async ($: any, on: any) => {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on, { settings: { generate: false } })
  mock.env(on, { HOME: '/nonexistent' })
  on('command.register', async () => ({ value: undefined }) as never)
  on('session.start', async () => ({ cwd: '/work' }) as never)
  on('turn.start', async () => ({ turnId: 't1' }) as never)
  on('turn.complete', async () => ({ text: '' }) as never)
  on('ui.render', async ($: any, e: any) => $.ui.resolve(e).Text({ children: ['engine'] }))
  on('fs.list', async () => ({ value: [{ name: 'python-advanced.md', kind: 'file' }] }) as never)
  on('fs.read', async () => ({ value: '---\nname: python-advanced\n---\nTeach Python.' }) as never)
  await $.session.start({ cwd: '/work' } as never)
  return clock
}

test('a quiz card in the band takes a digit and says right or wrong', async ($, on) => {
  await quizSession($, on)
  let ui: any
  for (let i = 0; i < 40; i++) {
    await review($, 'now')
    ui = await $.ui.mount(BAND as never)
    if (await ui.find({ key: 'choice-0' })) break
    await ui.unmount()
  }
  expect(await ui.find({ type: 'Text', text: /press 1–/ })).toBeDefined()
  await ui.press({ key: 'choice-0' })
  expect(await ui.find({ type: 'Text', text: /✓|✗/ })).toBeDefined()
  expect(await ui.find({ key: 'choice-0' })).toBeUndefined()
  await ui.unmount()
})

test('during a turn a quiz card leaves the spinner, draws in the band, and goes when the turn ends', async ($, on) => {
  const clock = await quizSession($, on)
  await $.turn.start({ text: 'go', turnId: 't1' })
  const band = { ...BAND, props: { ...BAND.props, isWorking: true } }
  let found = false
  for (let i = 0; i < 40 && !found; i++) {
    await clock.advance(70_000)
    const spin = await $.ui.mount({ ...SPINNER, plugin: 'sidecard' } as never)
    const b = await $.ui.mount(band as never)
    found = !!(await b.find({ key: 'choice-0' }))
    if (found) {
      expect(await spin.find({ type: 'Text', text: /sidecard ·/ })).toBeUndefined()
      await b.press({ key: 'choice-1' })
      expect(await b.find({ type: 'Text', text: /Correct!|Not quite\./ })).toBeDefined()
    }
    await spin.unmount()
    await b.unmount()
  }
  expect(found).toBe(true)
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
  const after = await $.ui.mount(band as never)
  expect(await after.find({ type: 'Text', text: /sidecard ·/ })).toBeUndefined()
  await after.unmount()
})
