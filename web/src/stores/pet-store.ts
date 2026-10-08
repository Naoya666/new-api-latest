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
import { create } from 'zustand'

export type PetPosition = { x: number; y: number }
type PetPreferences = { hidden: boolean; position: PetPosition | null }
type PetStore = PetPreferences & {
  setPreferences: (preferences: Partial<PetPreferences>) => void
}

export const usePetStore = create<PetStore>((set, get) => {
  const preferences: PetPreferences = { hidden: false, position: null }
  try {
    const saved = JSON.parse(localStorage.getItem('xiaohei-pet:v1') ?? 'null')
    if (saved && typeof saved.hidden === 'boolean') {
      preferences.hidden = saved.hidden
    }
    if (
      Number.isFinite(saved?.position?.x) &&
      Number.isFinite(saved?.position?.y)
    ) {
      preferences.position = { x: saved.position.x, y: saved.position.y }
    }
  } catch {
    // Invalid or unavailable storage falls back to the default position.
  }
  return {
    ...preferences,
    setPreferences: (next) => {
      set(next)
      try {
        const { hidden, position } = get()
        localStorage.setItem(
          'xiaohei-pet:v1',
          JSON.stringify({ hidden, position })
        )
      } catch {
        // Interaction remains available when browser storage is disabled.
      }
    },
  }
})
