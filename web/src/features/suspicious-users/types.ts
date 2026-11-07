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
export type RiskSeverity = 'low' | 'medium' | 'high'

export interface RelatedCreationIP {
  masked_ip: string
  ip: string
  distinct_user_count: number
  user_token_count: number
  total_token_count: number
  first_created_at: number
  last_created_at: number
}

export interface SuspiciousUser {
  user_id: number
  username: string
  user_status: number
  user_group: string
  severity: RiskSeverity
  score: number
  dimensions: RiskDimension[]
  request_count: number
  ip_request_count: number
  ip_count: number
  shared_ip_count: number
  peak_ips: number
  peak_requests: number
  rpm_rejects: number
  average_seconds: number
  successful_requests: number
  first_request_at: number
  last_request_at: number
  request_ips: RequestIP[]
  shared_ips: RequestIP[]
  request_tokens: { id: number; name: string; requests: number }[]
  request_token_count: number
  related_ips: RelatedCreationIP[]
  stun_ips?: (RelatedCreationIP & { family: 'ipv4' | 'ipv6' })[]
  token_count: number
  first_created_at: number
  last_created_at: number
}

export interface SuspiciousUsersResponse {
  success: boolean
  message?: string
  data?: {
    items: SuspiciousUser[]
    total: number
    page: number
    page_size: number
    start_timestamp: number
    end_timestamp: number
    cycle: string
    cycle_start: number
    cycle_end: number
    generated_at?: number
    cache_ttl_seconds?: number
    partial: boolean
    log_limit: number
    collection_enabled: boolean
    periodic_expiration_enabled: boolean
  }
}

export interface SuspiciousUsersParams {
  start_timestamp?: number
  end_timestamp?: number
  cycle?: string
  page?: number
  page_size?: number
  username?: string
  ip?: string
  severity?: RiskSeverity | ''
  include_ip?: boolean
}

export interface RiskDimension {
  key:
    | 'creation_users'
    | 'stun_ipv4_users'
    | 'stun_ipv6_users'
    | 'ip_count'
    | 'peak_ips'
    | 'shared_ips'
    | 'peak_requests'
    | 'rpm_rejects'
  value: number
  threshold: number
  points: number
}

export interface RequestIP {
  ip: string
  masked_ip: string
  requests: number
  users: number
}

export interface IPInfo {
  ip: string
  country: string
  region: string
  city: string
  connection: { asn: number; org: string; isp: string }
}
