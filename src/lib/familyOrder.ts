import type { IsoDate } from '@/types'

// The order the family goes in wherever everyone is listed side by side (the calendar's columns,
// the person filters, Grupo): grown-ups first and then the children, each from oldest to youngest.
// Who doesn't have a date of birth goes last in their part, by name.

/** From this age a person counts as a grown-up. */
export const ADULT_AGE = 18

export interface FamilyPerson {
  name: string
  hasAccount: boolean
  birthDate: IsoDate | null
}

/** Whole years from `birthDate` to `today`. */
export function ageOn(birthDate: IsoDate, today: IsoDate): number {
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4))
  return today.slice(5) < birthDate.slice(5) ? years - 1 : years
}

/**
 * A grown-up: 18 or older when the date of birth is known; without it, whoever has their own
 * account (a profile without an account is usually a child).
 */
export function isAdult(p: FamilyPerson, today: IsoDate): boolean {
  return p.birthDate ? ageOn(p.birthDate, today) >= ADULT_AGE : p.hasAccount
}

/** A copy of `people` in the family's order. */
export function familyOrder<T extends FamilyPerson>(people: readonly T[], today: IsoDate): T[] {
  return [...people].sort((a, b) => {
    const adult = Number(isAdult(b, today)) - Number(isAdult(a, today))
    if (adult) return adult
    if (a.birthDate !== b.birthDate) {
      if (!a.birthDate) return 1
      if (!b.birthDate) return -1
      return a.birthDate < b.birthDate ? -1 : 1
    }
    return a.name.localeCompare(b.name, 'es')
  })
}
