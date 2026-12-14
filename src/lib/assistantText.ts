// The assistant's reply split into text and links. Links to the app itself (the tools return
// https://<app>/tareas/…) open inside the app; any other link stays a normal one.

export type ReplyPart = { kind: 'text'; text: string } | { kind: 'app'; path: string; label: string } | { kind: 'web'; url: string }

const URL_RE = /https?:\/\/[^\s<>"«»]+[^\s<>"«».,;:!?)]/g

/** What an in-app link opens, for its button. */
function label(path: string): string {
  if (path.startsWith('/calendario/evento/')) return 'Abrir el evento'
  if (path.startsWith('/calendario')) return 'Abrir el calendario'
  if (/^\/tareas\/[^/]+$/.test(path) && !/^\/tareas\/(listas|papelera)$/.test(path)) return 'Abrir la tarea'
  if (path.startsWith('/tareas')) return 'Abrir las tareas'
  if (path.startsWith('/lista')) return 'Abrir la lista de la compra'
  return 'Abrir en la app'
}

export function replyParts(text: string, isAppHost: (host: string) => boolean): ReplyPart[] {
  const parts: ReplyPart[] = []
  let last = 0
  for (const match of text.matchAll(URL_RE)) {
    const before = text.slice(last, match.index)
    if (before) parts.push({ kind: 'text', text: before })
    last = match.index + match[0].length
    let url: URL
    try {
      url = new URL(match[0])
    } catch {
      parts.push({ kind: 'text', text: match[0] })
      continue
    }
    if (isAppHost(url.host)) {
      parts.push({ kind: 'app', path: url.pathname + url.search, label: label(url.pathname) })
    } else {
      parts.push({ kind: 'web', url: url.href })
    }
  }
  const rest = text.slice(last)
  if (rest) parts.push({ kind: 'text', text: rest })
  return parts
}
