import { createRouter, createWebHistory, START_LOCATION, type RouteLocationNormalized, type RouteMeta } from 'vue-router'
import { useGroupStore } from '@/stores/group'
import { isIsoDate, startOfWeek, today } from '@/utils/days'
import CalendarView from '@/views/CalendarView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** Full-screen views (shopping mode, onboarding) hide the bottom tab bar. */
    hideNav?: boolean
    /** Reachable when signed in without belonging to a group. */
    public?: boolean
    /** Sign-in screens: only when signed out (signed-in visitors are sent on). */
    guest?: boolean
    /** Reachable signed in or out (the password reset link). */
    anyone?: boolean
    /** Belongs to a section that a group can switch off. */
    section?: 'shopping' | 'tasks' | 'calendar'
  }
}

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    // The app opens on the calendar's week from today (Luis, 14-dic); a group without the calendar goes to
    // its first section (see sectionRedirect).
    { path: '/', redirect: { name: 'calendar-week' } },
    {
      path: '/lista',
      name: 'list',
      component: () => import('@/views/ListView.vue'),
      meta: { section: 'shopping' },
    },
    {
      path: '/compra',
      name: 'shopping',
      component: () => import('@/views/ShoppingView.vue'),
      meta: { hideNav: true, section: 'shopping' },
    },
    {
      path: '/historial',
      name: 'history',
      component: () => import('@/views/HistoryView.vue'),
      meta: { section: 'shopping' },
    },
    {
      path: '/tareas',
      name: 'tasks',
      component: () => import('@/views/TasksView.vue'),
      meta: { section: 'tasks' },
    },
    {
      path: '/tareas/listas',
      name: 'task-lists',
      component: () => import('@/views/TaskListsView.vue'),
      meta: { section: 'tasks' },
    },
    {
      path: '/tareas/papelera',
      name: 'task-trash',
      component: () => import('@/views/TaskTrashView.vue'),
      meta: { section: 'tasks' },
    },
    {
      path: '/tareas/:id',
      name: 'task',
      component: () => import('@/views/TaskView.vue'),
      meta: { section: 'tasks' },
    },
    {
      path: '/calendario',
      name: 'calendar',
      component: CalendarView,
      meta: { section: 'calendar' },
    },
    {
      path: '/calendario/semana',
      name: 'calendar-week',
      component: () => import('@/views/WeekView.vue'),
      meta: { section: 'calendar' },
    },
    {
      path: '/calendario/mes',
      name: 'calendar-month',
      component: () => import('@/views/MonthView.vue'),
      meta: { section: 'calendar' },
    },
    {
      path: '/calendario/carpetas',
      name: 'folders',
      component: () => import('@/views/FoldersView.vue'),
      meta: { section: 'calendar' },
    },
    {
      path: '/calendario/planificar',
      name: 'plan',
      component: () => import('@/views/PlanView.vue'),
      meta: { section: 'calendar' },
    },
    {
      path: '/calendario/papelera',
      name: 'trash',
      component: () => import('@/views/TrashView.vue'),
      meta: { section: 'calendar' },
    },
    {
      path: '/calendario/nuevo',
      name: 'event-new',
      component: () => import('@/views/EventFormView.vue'),
      meta: { hideNav: true, section: 'calendar' },
    },
    {
      path: '/calendario/evento/:id',
      name: 'event',
      component: () => import('@/views/EventView.vue'),
      meta: { section: 'calendar' },
    },
    {
      path: '/calendario/evento/:id/editar',
      name: 'event-edit',
      component: () => import('@/views/EventFormView.vue'),
      meta: { hideNav: true, section: 'calendar' },
    },
    { path: '/grupo', name: 'group', component: () => import('@/views/GroupView.vue') },
    {
      path: '/avisos',
      name: 'notifications',
      component: () => import('@/views/NotificationsView.vue'),
    },
    {
      // In the menu (AppMenu): Respiración and Estiramientos under one entry.
      path: '/ejercicios',
      name: 'exercises',
      component: () => import('@/views/ExercisesView.vue'),
    },
    {
      // In the menu (AppMenu): habits and «propósitos» to tick day by day. Docs: docs/habitos.md.
      path: '/habitos',
      name: 'habits',
      component: () => import('@/views/HabitsView.vue'),
    },
    {
      // A month's summary of the habits, ?mes=2026-11 (this month without it), to share.
      path: '/habitos/resumen',
      name: 'habits-summary',
      component: () => import('@/views/HabitsSummaryView.vue'),
    },
    {
      // Inside Ejercicios: breathing exercises by kind, ?tipo=relax|sport|speech.
      path: '/respiracion',
      name: 'breathing',
      component: () => import('@/views/BreathingView.vue'),
    },
    {
      path: '/respiracion/:id',
      name: 'breathing-exercise',
      component: () => import('@/views/BreathingSessionView.vue'),
      meta: { hideNav: true },
    },
    {
      // In the menu (AppMenu): the routines and their stretches. Design notes: docs/estiramientos.md.
      path: '/estiramientos',
      name: 'stretching',
      component: () => import('@/views/StretchingView.vue'),
    },
    {
      // Following a routine, full screen; ?desde=N starts at the N-th stretch (from 1).
      path: '/estiramientos/:id',
      name: 'stretching-routine',
      component: () => import('@/views/StretchingSessionView.vue'),
      meta: { hideNav: true },
    },
    {
      // The fire in the header: everyone's stretching streak in the group.
      path: '/rachas',
      name: 'streaks',
      component: () => import('@/views/StreaksView.vue'),
    },
    {
      path: '/cuenta',
      name: 'account',
      component: () => import('@/views/AccountView.vue'),
      meta: { public: true },
    },
    {
      path: '/entrar',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { hideNav: true, guest: true },
    },
    {
      path: '/nueva-contrasena',
      name: 'reset-password',
      component: () => import('@/views/ResetPasswordView.vue'),
      meta: { hideNav: true, anyone: true, public: true },
    },
    {
      // Supabase Auth's OAuth consent screen (Authorization Path in the dashboard, docs/ia.md).
      // Signed out, the guard sends it through /entrar and back, query included.
      path: '/autorizar',
      name: 'authorize',
      component: () => import('@/views/AuthorizeView.vue'),
      meta: { hideNav: true, public: true },
    },
    {
      path: '/bienvenida',
      name: 'welcome',
      component: () => import('@/views/WelcomeView.vue'),
      meta: { hideNav: true, public: true },
    },
    {
      path: '/unirse/:code',
      name: 'join',
      component: () => import('@/views/JoinView.vue'),
      meta: { hideNav: true, public: true },
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: (to, from, saved) => {
    const opening = from === START_LOCATION
    // Arriving at Semana, or at another week in it.
    const newWeek = to.name === 'calendar-week' && (from.name !== 'calendar-week' || to.query.desde !== from.query.desde)
    // Opening or reloading the app starts at the top (or at today in Semana): the browser keeps the
    // last scroll in the history entry, and restoring it once the loading screen goes would land mid-page.
    if (opening) return newWeek ? weekScroll(to, true) : { top: 0 }
    // Back and forward return to where the page was.
    if (saved) return saved
    if (newWeek) return weekScroll(to, from.name !== 'calendar-week')
    // Same screen with another day, week or filter in the URL: stay where you are.
    if (to.path === from.path) return false
    return { top: 0 }
  },
})

/**
 * Where Semana scrolls to. This week: down to today, so the whole week is there but today is what
 * you see (Luis, 16-dic); on a Monday that is the top. Another week: its Monday, only if the list
 * was scrolled past it, so the arrows stay under the finger; from another screen, the top.
 * The days render once the calendar has loaded, hence the wait.
 */
async function weekScroll(to: RouteLocationNormalized, arriving: boolean) {
  const now = today()
  const monday = startOfWeek(isIsoDate(to.query.desde) ? to.query.desde : now)
  const toToday = monday === startOfWeek(now) && now !== monday
  if (arriving && !toToday) return { top: 0 }
  const el = await rendered(`[data-day="${toToday ? now : monday}"]`)
  if (!el) return arriving ? { top: 0 } : false
  return toToday || el.getBoundingClientRect().top < 0 ? { el, top: 0 } : false
}

/** The element once it is on the page, giving up after a few seconds (slow or failed load). */
function rendered(selector: string, timeout = 8000): Promise<Element | null> {
  const start = performance.now()
  return new Promise((resolve) => {
    const check = () => {
      const el = document.querySelector(selector)
      if (el || performance.now() - start > timeout) resolve(el)
      else requestAnimationFrame(check)
    }
    check()
  })
}

/** Where a screen of a switched-off section goes instead; null if it can be shown. */
export function sectionRedirect(to: { meta: RouteMeta }) {
  const groupStore = useGroupStore()
  if (groupStore.status !== 'ready') return null
  const { shoppingEnabled, tasksEnabled, calendarEnabled } = groupStore.group
  const enabled = { shopping: shoppingEnabled, tasks: tasksEnabled, calendar: calendarEnabled }
  if (!to.meta.section || enabled[to.meta.section]) return null
  // The first section the group does use, in the order of the tab bar.
  if (calendarEnabled) return { name: 'calendar-week' }
  return { name: tasksEnabled ? 'tasks' : 'list' }
}

router.beforeEach(async (to) => {
  const groupStore = useGroupStore()
  await groupStore.init()
  // App.vue shows the error screen; let the navigation through so the URL is kept for a retry.
  if (groupStore.status === 'error') return true
  if (to.meta.anyone) return true

  if (groupStore.status === 'signed-out') {
    if (to.meta.guest) return true
    // Back to where they were going after signing in (e.g. an invite link).
    return { name: 'login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
  }
  if (to.meta.guest) {
    const redirect = typeof to.query.redirect === 'string' && to.query.redirect.startsWith('/') ? to.query.redirect : '/'
    return redirect
  }

  if (groupStore.status === 'no-group' && !to.meta.public) return { name: 'welcome' }
  return sectionRedirect(to) ?? true
})
