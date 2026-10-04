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
import { Award, Crown } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ROLE, getRailwayRoleLabel } from "@/lib/roles";
import { cn } from "@/lib/utils";

export interface VintageRailwayBadgeProps {
  role?: number;
  className?: string;
}

/**
 * Vintage Railway Nameplate Badge (复古名牌风格小勋章)
 * Inspired by retro train conductor / passenger uniform nameplates from 《樱花萌放》.
 * - Root / Super Admin: 列车长 (Train Master) - Gold brass finish with Master Star/Crown
 * - Admin: 乘务员 (Conductor) - Silver & steel-blue finish with Crew Medal
 * - User: 乘客 (Passenger) - Sakura antique bronze finish with Cherry Blossom Emblem
 */
export function VintageRailwayBadge({
  role,
  className,
}: VintageRailwayBadgeProps) {
  const { t } = useTranslation();
  const roleLabel = getRailwayRoleLabel(role);

  if (role === ROLE.SUPER_ADMIN) {
    return (
      <div
        className={cn(
          "group relative inline-flex items-center gap-1.5 rounded-sm border border-amber-500/80 bg-gradient-to-r from-amber-100 via-amber-50 to-amber-200 px-2.5 py-0.5 shadow-xs ring-1 ring-amber-400/40 select-none dark:border-amber-400/60 dark:from-[#352511] dark:via-[#281b0a] dark:to-[#352511] dark:ring-amber-500/20",
          className,
        )}
        title={`${t("Train Master")} · No. 001`}
      >
        {/* Left brass rivet */}
        <span
          className="size-1.5 shrink-0 rounded-full bg-amber-400 shadow-[inset_0_1px_1px_rgba(0,0,0,0.6)] ring-0.5 ring-amber-600/60"
          aria-hidden="true"
        />

        {/* Train Master Medal */}
        <span
          className="flex shrink-0 items-center justify-center"
          aria-hidden="true"
        >
          <Crown className="size-3.5 text-amber-600 dark:text-amber-300" />
        </span>

        {/* Nameplate text */}
        <div className="flex flex-col leading-tight">
          <span className="font-mono text-[8px] font-semibold tracking-wider text-amber-700/80 uppercase dark:text-amber-400/80">
            CHIEF
          </span>
          <span className="font-serif text-xs font-bold tracking-wide text-amber-950 dark:text-amber-100">
            {roleLabel}
          </span>
        </div>

        {/* Right brass rivet */}
        <span
          className="size-1.5 shrink-0 rounded-full bg-amber-400 shadow-[inset_0_1px_1px_rgba(0,0,0,0.6)] ring-0.5 ring-amber-600/60"
          aria-hidden="true"
        />
      </div>
    );
  }

  if (role === ROLE.ADMIN) {
    return (
      <div
        className={cn(
          "group relative inline-flex items-center gap-1.5 rounded-sm border border-sky-400/80 bg-gradient-to-r from-sky-100 via-slate-50 to-sky-200 px-2.5 py-0.5 shadow-xs ring-1 ring-sky-400/30 select-none dark:border-sky-400/60 dark:from-[#132438] dark:via-[#0e1724] dark:to-[#132438] dark:ring-sky-500/20",
          className,
        )}
        title={t("Conductor")}
      >
        {/* Left silver rivet */}
        <span
          className="size-1.5 shrink-0 rounded-full bg-sky-300 shadow-[inset_0_1px_1px_rgba(0,0,0,0.6)] ring-0.5 ring-sky-500/60"
          aria-hidden="true"
        />

        {/* Conductor Medal */}
        <span
          className="flex shrink-0 items-center justify-center"
          aria-hidden="true"
        >
          <Award className="size-3.5 text-sky-600 dark:text-sky-300" />
        </span>

        {/* Nameplate text */}
        <div className="flex flex-col leading-tight">
          <span className="font-mono text-[8px] font-semibold tracking-wider text-sky-700/80 uppercase dark:text-sky-400/80">
            CREW
          </span>
          <span className="font-serif text-xs font-bold tracking-wide text-sky-950 dark:text-sky-100">
            {roleLabel}
          </span>
        </div>

        {/* Right silver rivet */}
        <span
          className="size-1.5 shrink-0 rounded-full bg-sky-300 shadow-[inset_0_1px_1px_rgba(0,0,0,0.6)] ring-0.5 ring-sky-500/60"
          aria-hidden="true"
        />
      </div>
    );
  }

  // Default: Passenger (乘客)
  return (
    <div
      className={cn(
        "group relative inline-flex items-center gap-1.5 rounded-sm border border-pink-300/80 bg-gradient-to-r from-rose-50 via-amber-50/50 to-pink-100 px-2.5 py-0.5 shadow-xs ring-1 ring-pink-400/25 select-none dark:border-pink-400/50 dark:from-[#2a1622] dark:via-[#1c1018] dark:to-[#2a1622] dark:ring-pink-500/20",
        className,
      )}
      title={t("Passenger")}
    >
      {/* Left bronze rivet */}
      <span
        className="size-1.5 shrink-0 rounded-full bg-pink-300 shadow-[inset_0_1px_1px_rgba(0,0,0,0.6)] ring-0.5 ring-pink-500/60"
        aria-hidden="true"
      />

      {/* Sakura / Passenger Medal */}
      <span
        className="flex shrink-0 items-center justify-center text-xs"
        aria-hidden="true"
      >
        <span className="text-rose-500 dark:text-rose-400">🌸</span>
      </span>

      {/* Nameplate text */}
      <div className="flex flex-col leading-tight">
        <span className="font-mono text-[8px] font-semibold tracking-wider text-rose-700/80 uppercase dark:text-rose-300/80">
          PASSENGER
        </span>
        <span className="font-serif text-xs font-bold tracking-wide text-rose-950 dark:text-pink-100">
          {roleLabel}
        </span>
      </div>

      {/* Right bronze rivet */}
      <span
        className="size-1.5 shrink-0 rounded-full bg-pink-300 shadow-[inset_0_1px_1px_rgba(0,0,0,0.6)] ring-0.5 ring-pink-500/60"
        aria-hidden="true"
      />
    </div>
  );
}
