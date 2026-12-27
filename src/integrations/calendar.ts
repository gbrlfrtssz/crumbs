// A calendar file with an alarm. The phone calendar rings even when Crumbs is closed.
import { saveFile } from './files'

const stamp = (at: number) => new Date(at).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const escapeText = (text: string) => text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
/** Lines are folded at 73 bytes, as the format asks. */
function fold(line: string) {
  const encoder = new TextEncoder()
  let out = '', width = 0
  for (const char of line) {
    const size = encoder.encode(char).length
    if (width + size > 73) { out += '\r\n '; width = 1 }
    out += char
    width += size
  }
  return out
}

export interface CalendarEvent { title: string; start: number; end?: number; note?: string }

export function calendarText({ title, start, end, note }: CalendarEvent, uid: string = crypto.randomUUID()) {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Crumbs//Baking//EN', 'BEGIN:VEVENT', `UID:${uid}@crumbs`, `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(start)}`, `DTEND:${stamp(Math.max(end ?? 0, start + 15 * 60_000))}`, `SUMMARY:${escapeText(title)}`,
    ...(note ? [`DESCRIPTION:${escapeText(note)}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(title)}`, 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '']
    .map(fold).join('\r\n')
}
export const addToCalendar = (event: CalendarEvent) =>
  saveFile(new Blob([calendarText(event)], { type: 'text/calendar' }), 'crumbs-reminder.ics')
