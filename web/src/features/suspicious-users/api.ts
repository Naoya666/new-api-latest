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

import type {
  IPInfo,
  SuspiciousUsersParams,
  SuspiciousUsersResponse,
} from './types'

export async function getSuspiciousUsers(
  params: SuspiciousUsersParams
): Promise<SuspiciousUsersResponse> {
  const response = await api.get('/api/risk/token-creations/users', { params })
  return response.data
}

export async function getIPInfo(ip: string): Promise<IPInfo> {
  const response = await api.get('/api/risk/ip-info', { params: { ip } })
  return requireServerSuccess(response.data).data as IPInfo
}
