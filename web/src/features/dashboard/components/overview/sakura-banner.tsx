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
import { useTheme } from '@/context/theme-provider'

export function SakuraBanner() {
  const { t } = useTranslation()
  const { customization } = useThemeCustomization()
  const { resolvedTheme } = useTheme()
  if (customization.preset !== 'night-sakura') return null

  return (
    <aside className='sakura-overview'>
      {/* Background illustration with smooth alpha blend into the frosted glass */}
      <div className='sakura-overview-backdrop' aria-hidden='true'>
        <img
          src={
            resolvedTheme === 'dark'
              ? '/images/night-sakura.webp'
              : '/images/spring-sakura.webp'
          }
          alt=''
          className='sakura-overview-image'
          loading='lazy'
        />
        <div className='sakura-overview-mask' />
      </div>

      {/* Floating content on the left */}
      <div className='sakura-overview-copy'>
        <div className='mb-3.5 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/15 px-3 py-1 text-[11px] font-semibold text-primary dark:text-[#ffd6ec] backdrop-blur-md shadow-xs'>
          <span className='size-1.5 rounded-full bg-primary animate-pulse' aria-hidden='true' />
          <span>刻の終着駅 · 灵感之所</span>
        </div>

        {/* Preserve the supplied quotation; do not invent an official game translation. */}
        <p className='sakura-quote font-serif font-semibold text-foreground dark:text-white'>
          {t('Our magic is imagination that loses to no one')}
        </p>

        <div className='mt-3 flex items-center gap-2 text-xs text-foreground/85 dark:text-[#f4e6f1]'>
          <span className='sakura-source font-semibold text-foreground dark:text-[#fcedf7]'>《樱花萌放》</span>
          <span className='text-[10px] opacity-75 dark:text-[#e0c4d8]'>· 愿代码与想象力构筑起幸福的魔法</span>
        </div>
      </div>
    </aside>
  )
}
