import { ref } from 'vue'
import { defineStore } from 'pinia'

export interface Toast {
  id: number
  message: string
  /** 'error' when something went wrong or is missing: a red warning sign, read out at once. */
  kind: 'info' | 'error'
  undo?: () => void
  /** Runs when the toast goes away without being undone (timeout, OK, or replaced by another). */
  done?: () => void
}

const DURATION_MS = 5000
/** Errors are short and to the point (Luis, 14-dic: 4 s is enough). */
const ERROR_DURATION_MS = 4000

export const useToastStore = defineStore('toast', () => {
  const current = ref<Toast | null>(null)
  let nextId = 1
  let timer: ReturnType<typeof setTimeout> | undefined

  function close(): Toast | null {
    clearTimeout(timer)
    const toast = current.value
    current.value = null
    return toast
  }

  function dismiss() {
    close()?.done?.()
  }

  function show(message: string, undo?: () => void, done?: () => void) {
    dismiss()
    current.value = { id: nextId++, kind: 'info', message, undo, done }
    timer = setTimeout(dismiss, DURATION_MS)
  }

  /** Something failed or is missing (a form without its title…): says so where it is always seen. */
  function error(message: string) {
    dismiss()
    current.value = { id: nextId++, kind: 'error', message }
    timer = setTimeout(dismiss, ERROR_DURATION_MS)
  }

  function runUndo() {
    close()?.undo?.()
  }

  return { current, show, error, dismiss, runUndo }
})
