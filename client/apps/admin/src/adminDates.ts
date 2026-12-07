import type { CourseSession } from './api/adminApi'

const seoulDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short' })
const seoulTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const lessonDate = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short',
})

export type DateRange = { from: string; to: string }

export function todayInSeoul(now = Date.now()) {
  return seoulDate.format(now)
}

export function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function addDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function weekAround(value: string): DateRange {
  const weekday = new Date(`${value}T00:00:00Z`).getUTCDay()
  const from = addDays(value, -((weekday + 6) % 7))
  return { from, to: addDays(from, 6) }
}

export function formatLessonDate(value: string) {
  return lessonDate.format(new Date(`${value}T00:00:00+09:00`))
}

export function formatSeoulTime(value: string) {
  return seoulTime.format(new Date(value))
}

export function selectDefaultSession(sessions: CourseSession[], now: number) {
  const today = todayInSeoul(now)
  const active = sessions.find((session) => Date.parse(session.openAt) <= now && now < Date.parse(session.closeAt))
  return active ?? sessions.find((session) => session.date === today)
    ?? sessions.findLast((session) => session.date < today) ?? sessions[0]
}
