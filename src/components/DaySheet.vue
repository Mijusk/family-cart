<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import PersonAvatar from '@/components/PersonAvatar.vue'
import { timeLabel } from '@/lib/eventText'
import { HOUR_PX, timeline } from '@/lib/timeline'
import type { IsoDate, Occurrence } from '@/types'
import { folderPaint } from '@/utils/colors'
import { today } from '@/utils/days'

// One day as a time scale (src/lib/timeline.ts), as Semana and Hoy show it: all-day occurrences
// as chips on top, then a column per person with their timed occurrences as blocks whose height
// follows the clock, in the person's color. The columns share one scale; when they don't fit
// they scroll sideways and the hours stay put.

export interface SheetPerson {
  id: string
  name: string
  color: string
}

const props = defineProps<{
  day: IsoDate
  items: Occurrence[]
  /** «Recordatorio»s: small chips with the bell, after the all-day ones (Hoy only). */
  reminders?: Occurrence[]
  /** Who an occurrence belongs to, as it reads on the chips. */
  ownerName: (personId: string) => string
  /** Everyone who may get a column, in the family's order; only those with something timed do. */
  people: SheetPerson[]
  /** The people an occurrence is for (its folder's owner and who goes with them). */
  peopleOf: (o: Occurrence) => string[]
}>()

/** Narrowest a column gets before they scroll sideways: three fit on a phone and a fourth peeks. */
const LANE_MIN_PX = 100
/** Height of a column's name on top. */
const HEAD_PX = 40

const timed = computed(() => props.items.filter((o) => !o.reminderOnly))
const allDay = computed(() => timed.value.filter((o) => o.allDay))
const onScale = computed(() => timed.value.filter((o) => !o.allDay))

const lanes = computed(() =>
  props.people.flatMap((person) => {
    const items = onScale.value.filter((o) => props.peopleOf(o).includes(person.id))
    return items.length ? [{ person, items, scale: timeline(items, props.day, onScale.value) }] : []
  }),
)
const scale = computed(() => timeline(onScale.value, props.day))

// The current time, as a line across today's scale.
const now = ref(new Date())
const clock = setInterval(() => (now.value = new Date()), 60_000)
onUnmounted(() => clearInterval(clock))
const nowMinute = computed(() => now.value.getHours() * 60 + now.value.getMinutes())
const nowLabel = computed(() => `${String(now.value.getHours()).padStart(2, '0')}:${String(now.value.getMinutes()).padStart(2, '0')}`)
const nowTop = computed(() => (props.day === today() ? scale.value.at(nowMinute.value) : null))
/** An hour label the current time would cover. */
const hidden = (top: number) => nowTop.value !== null && Math.abs(top - nowTop.value) < 12

/** How much a block has room to say: just the title, the title and when it starts, or both times. */
function size(height: number): 'tiny' | 'compact' | 'full' {
  if (height < HOUR_PX * 0.68) return 'tiny'
  return height < HOUR_PX ? 'compact' : 'full'
}

/** The time in a block: as in the lists, without the spaces, so it fits a narrow column. */
function blockTime(o: Occurrence, height: number): string {
  return size(height) === 'compact' ? (o.date < props.day ? '00:00' : o.startTime ?? '') : timeLabel(o, props.day).replace(' – ', '–')
}

function freeLabel(minutes: number): string {
  return `${minutes / 60} h libres`
}
</script>

<template>
  <div class="sheet">
    <ul v-if="allDay.length || reminders?.length" class="all-day">
      <li v-for="o in allDay" :key="o.key">
        <span v-if="o.busy" class="chip busy" :style="folderPaint(o.color)">Ocupado · {{ ownerName(o.ownerId) }}</span>
        <RouterLink v-else :to="{ name: 'event', params: { id: o.eventId }, query: { dia: o.seriesDate } }" class="chip" :style="folderPaint(o.color)">
          {{ o.title }} · {{ ownerName(o.ownerId) }}
        </RouterLink>
      </li>
      <li v-for="o in reminders" :key="o.key">
        <RouterLink :to="{ name: 'event', params: { id: o.eventId }, query: { dia: o.seriesDate } }" class="chip reminder" :style="{ '--folder': o.color }">
          <AppIcon name="bell" :size="13" />{{ o.startTime }} {{ o.title }} · {{ ownerName(o.ownerId) }}
        </RouterLink>
      </li>
    </ul>
    <div v-if="scale.height && lanes.length" class="scale" :style="{ '--head': `${HEAD_PX}px` }">
      <div class="axis" :style="{ height: `${scale.height + HEAD_PX}px` }" aria-hidden="true">
        <template v-for="h in scale.hours" :key="h.top">
          <span v-if="!hidden(h.top)" class="hour" :style="{ top: `${h.top + HEAD_PX}px` }">{{ h.label }}</span>
        </template>
        <span v-if="nowTop !== null" class="now-label" :style="{ top: `${nowTop + HEAD_PX}px` }">{{ nowLabel }}</span>
      </div>
      <div class="lanes">
        <div class="lanes-inner" :style="{ width: `${lanes.length * LANE_MIN_PX}px` }">
          <div class="grid" :style="{ top: `${HEAD_PX}px`, height: `${scale.height}px` }">
            <span v-for="h in scale.hours" :key="h.top" class="hour-line" :style="{ top: `${h.top}px` }" />
            <span v-for="g in scale.gaps" :key="g.top" class="gap muted" :style="{ top: `${g.top}px` }">
              <span aria-hidden="true">· · ·</span>{{ freeLabel(g.minutes) }}
            </span>
            <span v-if="nowTop !== null" class="now-line" :style="{ top: `${nowTop}px` }" />
          </div>
          <section v-for="lane in lanes" :key="lane.person.id" class="lane" :aria-label="lane.person.name">
            <h3 class="lane-head">
              <PersonAvatar :name="lane.person.name" :color="lane.person.color" :size="24" />
              <span>{{ lane.person.name }}</span>
            </h3>
            <div class="lane-body" :style="{ height: `${scale.height}px` }">
              <template v-for="b in lane.scale.blocks" :key="lane.items[b.item]!.key">
                <template v-for="o in [lane.items[b.item]!]" :key="o.key">
                  <span
                    v-if="o.busy"
                    class="block busy"
                    :class="size(b.height)"
                    :style="{ top: `${b.top}px`, height: `${b.height}px`, left: `${(b.column / b.columns) * 100}%`, width: `${100 / b.columns}%`, ...folderPaint(lane.person.color) }"
                  >
                    <strong>Ocupado</strong>
                    <span v-if="size(b.height) !== 'tiny'">{{ blockTime(o, b.height) }}</span>
                  </span>
                  <RouterLink
                    v-else
                    :to="{ name: 'event', params: { id: o.eventId }, query: { dia: o.seriesDate } }"
                    class="block"
                    :class="size(b.height)"
                    :style="{ top: `${b.top}px`, height: `${b.height}px`, left: `${(b.column / b.columns) * 100}%`, width: `${100 / b.columns}%`, ...folderPaint(lane.person.color) }"
                  >
                    <strong>{{ o.title }}</strong>
                    <span v-if="size(b.height) !== 'tiny'">{{ blockTime(o, b.height) }}</span>
                  </RouterLink>
                </template>
              </template>
            </div>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ── Time scale (src/lib/timeline.ts) ── */

.sheet {
  --axis: 44px;
  background: var(--surface);
  border-block: 1px solid var(--line);
}

@media (min-width: 592px) {
  .sheet {
    border-inline: 1px solid var(--line);
    border-radius: var(--radius);
  }
}

.all-day {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 0;
  padding: 8px var(--gutter) 0 calc(var(--gutter) + var(--axis));
  list-style: none;
}

.chip {
  display: block;
  padding: 3px 8px;
  border-radius: 6px;
  color: #fff;
  box-shadow: inset 0 0 0 1px var(--edge, transparent);
  font-size: 0.8125rem;
  font-weight: 600;
  text-decoration: none;
}

.scale {
  display: flex;
  margin: 0 var(--gutter) 0 calc(var(--gutter) - 6px);
}

.axis {
  position: relative;
  flex: none;
  width: var(--axis);
}

.hour,
.now-label {
  position: absolute;
  left: 0;
  width: calc(var(--axis) - 8px);
  margin-top: -0.45rem;
  text-align: right;
  font-size: 0.6875rem;
  line-height: 0.9rem;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}

.now-label {
  font-weight: 700;
  color: var(--late);
}

/* The columns scroll sideways on their own; the hours on the left stay. */
.lanes {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
}

.lanes::-webkit-scrollbar {
  display: none;
}

.lanes-inner {
  position: relative;
  display: flex;
  min-width: 100%;
}

.grid {
  position: absolute;
  left: 0;
  right: 0;
  pointer-events: none;
}

.hour-line {
  position: absolute;
  left: 0;
  right: 0;
  border-top: 1px solid color-mix(in srgb, var(--line) 60%, transparent);
}

.gap {
  position: absolute;
  left: 0;
  right: 0;
  height: 34px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 12px;
  font-size: 0.75rem;
  background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--bg) 70%, transparent) 0 6px, transparent 6px 12px);
  border-radius: 6px;
}

.gap span {
  letter-spacing: 0.3em;
}

.now-line {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 1;
  border-top: 2px solid var(--late);
}

.lane {
  flex: 1 1 0;
  min-width: 0;
}

.lane + .lane {
  border-left: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
}

.lane-head {
  display: flex;
  align-items: center;
  gap: 6px;
  height: var(--head);
  margin: 0;
  padding: 0 6px;
  font-size: 0.8125rem;
  font-weight: 700;
}

.lane-head span:last-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lane-body {
  position: relative;
}

.block {
  position: absolute;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 4px 7px;
  border-radius: 8px;
  /* A white edge keeps neighbours apart. */
  box-shadow:
    inset 0 0 0 1px var(--edge, transparent),
    0 0 0 1.5px var(--surface);
  overflow: hidden;
  color: #fff;
  text-decoration: none;
  line-height: 1.25;
}

.block strong {
  font-size: 0.8125rem;
  font-weight: 600;
  /* Words stay whole; only one too long for the column breaks. */
  overflow-wrap: break-word;
  hyphens: manual;
}

.block span {
  font-size: 0.75rem;
  opacity: 0.92;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

/* Under an hour: the title on one line and when it starts, packed tighter. */
.block.compact {
  gap: 0;
  padding: 3px 7px;
  line-height: 1.15;
}

.block.compact strong,
.block.tiny strong {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.block.compact span {
  font-size: 0.6875rem;
}

.block.tiny {
  justify-content: center;
  padding: 0 7px;
}

.block.busy {
  opacity: 0.5;
}

a.block:hover {
  filter: brightness(1.08);
}

/* A «Recordatorio»: quieter than what takes time, only its folder's color as an edge. */
.chip.reminder {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--surface);
  color: var(--text-2);
  box-shadow: inset 0 0 0 1.5px var(--folder);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
</style>
