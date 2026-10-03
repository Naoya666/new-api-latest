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
import { useTranslation } from 'react-i18next'

import { useThemeCustomization } from '@/context/theme-customization-provider'

export function SakuraBanner() {
  const { t } = useTranslation()
  const { customization } = useThemeCustomization()
  if (customization.preset !== 'night-sakura') return null

  return (
    <aside className='sakura-overview'>
      {/* Background illustration with smooth alpha blend into the frosted glass */}
      <div className='sakura-overview-backdrop' aria-hidden='true'>
        <img
          src='/images/console-sakura.webp'
          alt=''
          className='sakura-overview-image'
          loading='lazy'
        />
        <div className='sakura-overview-mask' />
      </div>

      {/* Floating content on the left */}
      <div className='sakura-overview-copy'>
        <div className='border-primary/30 bg-primary/15 text-primary mb-3.5 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold shadow-xs backdrop-blur-md'>
          <span
            className='bg-primary size-1.5 animate-pulse rounded-full'
            aria-hidden='true'
          />
          <span>刻の終着駅 · 灵感之所</span>
        </div>

        {/* Preserve the supplied quotation; do not invent an official game translation. */}
        <p className='sakura-quote text-foreground font-serif font-semibold'>
          {t('Our magic is imagination that loses to no one')}
        </p>

        <div className='text-foreground/85 mt-3 flex items-center gap-2 text-xs'>
          <span className='sakura-source text-foreground font-semibold'>
            《樱花萌放》
          </span>
          <span className='text-[10px] opacity-75'>
            · 愿代码与想象力构筑起幸福的魔法
          </span>
        </div>
      </div>
    </aside>
  )
}
