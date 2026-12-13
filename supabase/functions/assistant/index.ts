// The assistant inside the app: a chat that writes in the calendar, the tasks and the shopping list.
// Design notes: docs/asistente.md.
//
// The app sends the conversation so far (as this function returned it last time) and the new
// message, with an optional photo or PDF. The function asks Claude (Haiku, paid from the API key in
// the ANTHROPIC_API_KEY secret) with the AI connector's tools, runs the tools it asks for here, with
// the person's own session (never the service role: RLS decides everything, as in the app), and
// returns the whole conversation for the app to keep. Nothing is stored here but the daily count
// (start_assistant_request). Deployed without the gateway's JWT check, like mcp: withSupabase()
// checks the token against the project's keys.

import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import Anthropic from '@anthropic-ai/sdk'
import { pipeline } from '@supabase/middleware'
import { withCors } from '@supabase/middleware/cors'
import { withSupabase } from '@supabase/server'
import type { Database } from '../../../src/lib/database.types.ts'
import { createContext, DEFAULT_TIMEZONE, toolErrorText, type Context } from '../mcp/context.ts'
import { MAX_BODY_BYTES, nowLine, parseRequest, replyText, userContent } from './conversation.ts'
import { systemPrompt } from './prompt.ts'
import { createToolbox } from './toolbox.ts'

const MODEL = 'claude-haiku-5-5'
/** Rounds of tool calls in one message; adding a whole timetable takes a few. */
const MAX_ROUNDS = 10

const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** Errors for the person, in Spanish; the app shows `error` as it is. */
const fail = (error: string, status: number) => json({ error }, status)

export default {
  fetch: pipeline(
    [withCors({ methods: ['POST', 'OPTIONS'] }), withSupabase<Database>({ auth: 'user' })],
    async (req, ctx) => {
      if (req.method !== 'POST') return fail('Método no permitido.', 405)
      const raw = await req.text()
      if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return fail('El archivo es demasiado grande.', 413)
      let body: unknown
      try {
        body = JSON.parse(raw)
      } catch {
        return fail('Petición no válida.', 400)
      }
      const parsed = parseRequest(body)
      if (!parsed.ok) return fail(parsed.error, 400)
      const request = parsed.value

      const context = createContext(ctx.supabase, ctx.userClaims!.id)
      let me: Awaited<ReturnType<Context['me']>>
      let remaining: number
      try {
        me = await context.me()
        const { data, error } = await ctx.supabase.rpc('start_assistant_request')
        if (error) throw error
        remaining = data
      } catch (e) {
        return fail(toolErrorText('assistant', e), /daily limit/i.test(String((e as { message?: unknown }).message)) ? 429 : 400)
      }

      const toolbox = createToolbox(context)
      const now = nowLine(new Date(), me.groups[0]?.timezone ?? DEFAULT_TIMEZONE)
      const messages = [...request.history, { role: 'user', content: userContent(request, now) }] as Anthropic.MessageParam[]
      const tools = toolbox.definitions as Anthropic.Tool[]
      // A photo or a PDF gets more thought: reading a timetable well matters more than speed.
      const effort = request.attachment ? 'medium' : 'low'

      try {
        for (let round = 0; ; round++) {
          if (round === MAX_ROUNDS) {
            // Leave the conversation ending in an assistant turn, as the app expects.
            messages.push({ role: 'assistant', content: 'No he podido terminarlo todo de una vez. Dime qué falta y sigo.' })
            break
          }
          const response = await anthropic.messages.create({
            model: MODEL,
            max_tokens: 8000,
            system: systemPrompt(me.name),
            tools,
            messages,
            thinking: { type: 'adaptive' },
            output_config: { effort },
          } as Anthropic.MessageCreateParamsNonStreaming)
          messages.push({ role: 'assistant', content: response.content })

          if (response.stop_reason === 'refusal') {
            messages.push(
              { role: 'user', content: '[El mensaje anterior no se pudo responder.]' },
              { role: 'assistant', content: 'Eso no puedo hacerlo. Prueba a decirlo de otra forma.' },
            )
            break
          }
          if (response.stop_reason !== 'tool_use') break

          const calls = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use')
          const results = await Promise.all(
            calls.map(async (call): Promise<Anthropic.ToolResultBlockParam> => {
              try {
                const result = await toolbox.run(call.name, call.input)
                return { type: 'tool_result', tool_use_id: call.id, content: result.text, ...(result.isError && { is_error: true }) }
              } catch (e) {
                return { type: 'tool_result', tool_use_id: call.id, content: toolErrorText(call.name, e), is_error: true }
              }
            }),
          )
          messages.push({ role: 'user', content: results })
        }
      } catch (e) {
        console.error('assistant: Claude API failed', e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : String(e))
        if (e instanceof Anthropic.RateLimitError) return fail('El asistente está muy ocupado ahora mismo. Prueba en un momento.', 503)
        if (e instanceof Anthropic.AuthenticationError) return fail('El asistente no está configurado todavía.', 503)
        return fail('El asistente no ha podido responder. Inténtalo otra vez.', 502)
      }

      const last = messages[messages.length - 1]!
      const reply = typeof last.content === 'string' ? last.content : replyText(last.content as { type: string; text?: string }[])
      return json({ history: messages, reply: reply || 'Hecho.', remaining })
    },
  ),
}
