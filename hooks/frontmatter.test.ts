import { test, expect } from 'claude-code/testing'
import { parseCategory, fill, parseCards } from './frontmatter'
import { choiceRows, footer } from './draw'

const MD = `---
name: french
title: French
color: cyan
mode: delayed
revealAfter: 6
input.level: A2 | A1, A2, B1
---
Teach French at {{level}}.`

test('category file parses with inputs and a default', async () => {
  const c = parseCategory(MD)!
  expect(c.name).toBe('french')
  expect(c.inputs[0]).toEqual({ key: 'level', default: 'A2', options: ['A1', 'A2', 'B1'] })
  expect(fill(c.prompt, c.inputs, {})).toBe('Teach French at A2.')
  expect(fill(c.prompt, c.inputs, { level: 'B1' })).toBe('Teach French at B1.')
})

test('a file without frontmatter or a name is ignored', async () => {
  expect(parseCategory('just text')).toBeNull()
  expect(parseCategory('---\ntitle: x\n---\nbody')).toBeNull()
})

test('model replies: fenced JSON parses, junk is dropped, delayed answers kept', async () => {
  const cat = { name: 'french', mode: 'delayed', revealAfter: 6 } as const
  const out = parseCards('```json\n[{"body":"du coup\\nso","answer":"ok"},{"nope":1},{"body":"x"}]\n```', cat)
  expect(out.length).toBe(1)
  expect(out[0].reveal?.afterSeconds).toBe(6)
  expect(parseCards('not json', cat)).toEqual([])
})

test('delayed card shows a countdown, then the answer', async () => {
  const card = { id: 'a', category: 'x', body: 'q', reveal: { afterSeconds: 6, body: 'a1' } }
  expect(footer(card, 2).hint).toContain('answer in 4s')
  expect(footer(card, 6).answer).toEqual(['a1'])
})

test('multiple-choice replies keep valid choices and drop bad ones', async () => {
  const cat = { name: 'llm', mode: 'delayed', revealAfter: 6 } as const
  const out = parseCards(
    JSON.stringify([
      { body: 'Temperature 0 is?', choices: ['greedy', 'uniform'], correct: 0, answer: 'ignored' },
      { body: 'Bad index', choices: ['a', 'b'], correct: 2 },
      { body: 'Too few', choices: ['a'], correct: 0 },
    ]),
    cat,
  )
  expect(out[0]).toMatchObject({ choices: ['greedy', 'uniform'], correct: 0 })
  expect(out[0].reveal).toBeUndefined()
  expect(out[1].choices).toBeUndefined()
  expect(out[2].choices).toBeUndefined()
})

test('quiz rows mark the right option and a wrong pick once answered', async () => {
  const card = { id: 'q', category: 'x', body: 'q', choices: ['a', 'b', 'c'], correct: 1 }
  expect(choiceRows(card, null).map((r) => r.text)).toEqual(['1: a', '2: b', '3: c'])
  const rows = choiceRows(card, 2)
  expect(rows[1]).toMatchObject({ text: '✓ 2: b', color: 'green' })
  expect(rows[2]).toMatchObject({ text: '✗ 3: c', color: 'red' })
})
