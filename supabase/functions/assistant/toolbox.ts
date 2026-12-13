// The connector's tools (supabase/functions/mcp), reused here without an MCP server: register*Tools()
// get a stand-in that only keeps what each tool registers, and the assistant offers them to the
// Claude API as plain tools and runs them in this same request, with the person's session.

import type { CallToolResult, McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { registerCalendarTools } from '../mcp/calendar.ts'
import type { Context } from '../mcp/context.ts'
import { registerShoppingTools } from '../mcp/shopping.ts'
import { registerTaskTools } from '../mcp/tasks.ts'
import { CONFIRM_FIRST } from '../mcp/tools.ts'

export interface ToolDefinition {
  name: string
  description: string
  input_schema: { type: 'object'; [key: string]: unknown }
}

interface Registered {
  definition: ToolDefinition
  run: (input: unknown) => Promise<{ text: string; isError: boolean }>
}

export interface Toolbox {
  definitions: ToolDefinition[]
  run(name: string, input: unknown): Promise<{ text: string; isError: boolean }>
}

export function createToolbox(ctx: Context): Toolbox {
  const tools = new Map<string, Registered>()
  const standIn = {
    registerTool(
      name: string,
      config: { description?: string; inputSchema: z.ZodObject },
      handler: (input: unknown) => Promise<CallToolResult>,
    ) {
      const schema = z.toJSONSchema(config.inputSchema, { io: 'input' }) as Record<string, unknown>
      delete schema.$schema
      tools.set(name, {
        definition: {
          name,
          // Here the system prompt decides when to confirm (only photos and PDFs), not each tool.
          description: (config.description ?? '').replace(CONFIRM_FIRST, '').trim(),
          input_schema: { ...schema, type: 'object' },
        },
        async run(input) {
          const parsed = config.inputSchema.safeParse(input ?? {})
          if (!parsed.success) return { text: `Datos no válidos: ${z.prettifyError(parsed.error)}`, isError: true }
          const result = await handler(parsed.data)
          const text = result.content
            .map((c) => (c.type === 'text' ? c.text : ''))
            .filter(Boolean)
            .join('\n')
          return { text: text || 'Hecho.', isError: !!result.isError }
        },
      })
    },
  } as unknown as McpServer

  registerCalendarTools(standIn, ctx)
  registerTaskTools(standIn, ctx)
  registerShoppingTools(standIn, ctx)

  return {
    definitions: [...tools.values()].map((t) => t.definition),
    async run(name, input) {
      const tool = tools.get(name)
      if (!tool) return { text: `No existe la herramienta ${name}.`, isError: true }
      return tool.run(input)
    },
  }
}
