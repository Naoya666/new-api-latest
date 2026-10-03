/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const BEIJING_OFFSET_MS = 8 * HOUR_MS

/** Beijing's UTC+8 schedule is independent of the visitor's local timezone. */
export function getBeijingHomeTheme(now = Date.now()): 'light' | 'dark' {
  const hour = new Date(now + BEIJING_OFFSET_MS).getUTCHours()
  return hour >= 6 && hour < 18 ? 'light' : 'dark'
}

export function getNextBeijingThemeChange(now = Date.now()): number {
  const beijingTime = now + BEIJING_OFFSET_MS
  const dayStart = Math.floor(beijingTime / DAY_MS) * DAY_MS
  const hour = new Date(beijingTime).getUTCHours()
  let nextHour = 6
  if (hour >= 18) nextHour = 30
  else if (hour >= 6) nextHour = 18
  return dayStart + nextHour * HOUR_MS - BEIJING_OFFSET_MS
}
