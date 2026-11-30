import type { Card } from './cards'

const MAX_INNER = 56

// Wrap a line to `width` columns on spaces; hard-cut words that are too long
export function wrap(line: string, width: number): string[] {
  if (line.length <= width) return [line]
  const out: string[] = []
  let cur = ''
  for (const word of line.split(' ')) {
    if (cur && (cur + ' ' + word).length > width) {
      out.push(cur)
      cur = word
    } else cur = cur ? cur + ' ' + word : word
    while (cur.length > width) {
      out.push(cur.slice(0, width))
      cur = cur.slice(width)
    }
  }
  if (cur) out.push(cur)
  return out
}

const pad = (s: string, n: number) => s + ' '.repeat(Math.max(0, n - s.length))

/** What the footer says: a countdown while a delayed answer is coming, the answer once it is. */
export function footer(card: Card, shownFor: number): { hint: string | null; answer: string[] } {
  if (!card.reveal) return { hint: null, answer: [] }
  const left = Math.ceil(card.reveal.afterSeconds - shownFor)
  if (left > 0) {
    const total = card.reveal.afterSeconds
    const done = Math.max(0, Math.min(total, total - left))
    return { hint: `answer in ${left}s ${'▰'.repeat(done)}${'▱'.repeat(total - done)}`, answer: [] }
  }
  return { hint: null, answer: card.reveal.body.split('\n') }
}

/** A quiz card's option rows: `1: option` before the pick, then ✓ on the right one and ✗ on a wrong pick. */
export function choiceRows(card: Card, answered: number | null): { choice: string; text: string; color?: string; dimColor?: boolean }[] {
  return (card.choices ?? []).map((c, i) => {
    const text = `${i + 1}: ${c}`
    if (answered === null) return { choice: c, text }
    if (i === card.correct) return { choice: c, text: '✓ ' + text, color: 'green' }
    if (i === answered) return { choice: c, text: '✗ ' + text, color: 'red' }
    return { choice: c, text: '  ' + text, dimColor: true }
  })
}

/** A boxed card: `╭─ sidecard · french ─╮`, bold headword, countdown, then the answer. */
export function drawCard(
  ui: { Box: any; Text: any; Button?: any },
  card: Card,
  opts: { label: string; color: string; shownFor: number; columns: number; answered?: number | null; onAnswer?: (i: number) => void },
) {
  const { Box, Text, Button } = ui
  const { color } = opts
  const maxInner = Math.max(24, Math.min(MAX_INNER, opts.columns - 6))
  const body = card.body.split('\n').flatMap((l) => wrap(l, maxInner))
  const f = footer(card, opts.shownFor)
  const answer = f.answer.flatMap((l) => wrap(l, maxInner))
  const answered = opts.answered ?? null
  const choices = choiceRows(card, answered)
  const title = ' sidecard · ' + opts.label + ' '
  const hint = card.choices
    ? answered === null
      ? `┄ press 1–${card.choices.length} in an empty prompt`
      : answered === card.correct
        ? 'Correct!'
        : 'Not quite.'
    : f.hint
      ? '┄ ' + f.hint
      : ''
  const inner = Math.max(title.length + 2, hint.length, ...body.map((l) => l.length), ...answer.map((l) => l.length), ...choices.map((c) => c.text.length))
  const W = inner + 2

  const edge = (s: string) => Text({ color, dimColor: true, children: [s] })
  const row = (text: string, o: Record<string, unknown> = {}) =>
    Box({
      flexDirection: 'row',
      children: [edge('│ '), Text({ ...o, children: [pad(text, inner)] }), edge(' │')],
    })

  return Box({
    flexDirection: 'column',
    children: [
      Box({
        flexDirection: 'row',
        children: [
          edge('╭─'),
          Text({ color, bold: true, children: [title] }),
          edge('─'.repeat(Math.max(0, W - 2 - title.length)) + '╮'),
        ],
      }),
      ...body.map((l, i) => row(l, i === 0 ? { bold: true } : {})),
      ...choices.map((c, i) =>
        answered === null && Button && opts.onAnswer
          ? Box({
              flexDirection: 'row',
              children: [
                edge('│ '),
                Button({ key: 'choice-' + i, label: pad(c.choice, inner - 3), hotkey: String(i + 1), plain: true, onPress: () => opts.onAnswer!(i) }),
                edge(' │'),
              ],
            })
          : row(c.text, { color: c.color, dimColor: c.dimColor }),
      ),
      ...(hint
        ? [row(hint, card.choices && answered !== null ? { bold: true, color: answered === card.correct ? 'green' : 'red' } : { dimColor: true, italic: true })]
        : []),
      ...(answer.length
        ? [edge('├' + '┄'.repeat(W) + '┤'), ...answer.map((l) => row(l, { color: 'green' }))]
        : []),
      edge('╰' + '─'.repeat(W) + '╯'),
    ],
  })
}

/** How long a card stays: long enough to read a delayed answer after it arrives. */
export const holdMs = (card: Card, base = 20_000) =>
  card.choices ? 60_000 : card.reveal ? Math.max(base, card.reveal.afterSeconds * 1000 + 8_000) : base
