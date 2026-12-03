// Builds the "On <date>, <name> wrote:" block that mail apps add under a reply, so the customer sees the conversation.
type Quotable = { from_name?: string | null; from_email?: string | null; sent_at: string; body_text?: string | null; snippet?: string | null }

const MARK = /\n\nOn .{1,200} wrote:\n/

export function quotedReply(m: Quotable): string {
  const when = new Date(m.sent_at).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  const who = [m.from_name, m.from_email ? `<${m.from_email}>` : ''].filter(Boolean).join(' ') || 'the customer'
  const text = String(m.body_text || m.snippet || '').replace(/\r/g, '').trim().slice(0, 3000)
  const quoted = text.split('\n').map(l => `> ${l}`).join('\n')
  return `\n\nOn ${when}, ${who} wrote:\n${quoted}`
}

/** True when the person has typed something above the quoted history. */
export function hasOwnText(body: string): boolean {
  return body.split(MARK)[0].trim().length > 0
}
