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
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export interface RegistrationCode {
  id: number
  code: string
  remark: string
  enabled: boolean
  max_uses: number
  used_count: number
  starts_at: number
  expires_at: number
  created_at: number
}
export interface RegistrationCodeUse {
  id: number
  user_id: number
  username: string
  created_at: number
}
export interface CodePage<T> {
  items: T[]
  total: number
}
export type RegistrationCodeInput = Omit<
  RegistrationCode,
  'id' | 'code' | 'used_count' | 'created_at'
> & { count?: number }

export async function getRegistrationCodes(
  page: number,
  pageSize: number,
  keyword: string
): Promise<CodePage<RegistrationCode>> {
  const response = await api.get('/api/registration-code/', {
    params: { p: page, page_size: pageSize, keyword },
  })
  return requireServerSuccess(response.data).data
}
export async function getRegistrationCodeUses(
  id: number,
  page: number,
  pageSize: number
): Promise<CodePage<RegistrationCodeUse>> {
  const response = await api.get(`/api/registration-code/${id}/uses`, {
    params: { p: page, page_size: pageSize },
  })
  return requireServerSuccess(response.data).data
}
export async function saveRegistrationCode(
  data: RegistrationCodeInput,
  id?: number
): Promise<void> {
  const response = id
    ? await api.put(`/api/registration-code/${id}`, data)
    : await api.post('/api/registration-code/', data)
  requireServerSuccess(response.data)
}
export async function deleteRegistrationCode(id: number): Promise<void> {
  const response = await api.delete(`/api/registration-code/${id}`)
  requireServerSuccess(response.data)
}
