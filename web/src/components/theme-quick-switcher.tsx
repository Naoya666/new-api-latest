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
import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { Sun, MoonStar } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useTheme } from '@/context/theme-provider'
import { cn } from '@/lib/utils'

export function ThemeQuickSwitcher() {
  const { t } = useTranslation()
  const { theme, setTheme, isHome } = useTheme()

  if (!isHome) return null

  return (
    <div className='px-2 pt-1.5 pb-1'>
      <div className='flex w-full items-center justify-between gap-3'>
        <span
          id='theme-switcher-label'
          className='text-muted-foreground text-sm select-none'
        >
          {t('Theme')}
        </span>
        <RadioGroup
          value={theme}
          onValueChange={setTheme}
          aria-labelledby='theme-switcher-label'
          className='border-muted/50 bg-muted/40 inline-flex w-auto items-center gap-1.5 rounded-lg border px-1.5 py-1'
        >
          <Radio.Root
            render={<Button variant='ghost' size='icon' />}
            aria-label={t('Spring Day')}
            value='light'
            className={cn(
              'relative size-7',
              theme === 'light' && 'text-accent-foreground'
            )}
          >
            {theme === 'light' && (
              <span className='bg-accent ring-border absolute inset-0 rounded-md ring-1' />
            )}
            <Sun className='relative z-10 size-[0.95rem]' />
          </Radio.Root>
          <Radio.Root
            render={<Button variant='ghost' size='icon' />}
            aria-label={t('Night Sakura')}
            value='dark'
            className={cn(
              'relative size-7',
              theme === 'dark' && 'text-accent-foreground'
            )}
          >
            {theme === 'dark' && (
              <span className='bg-accent ring-border absolute inset-0 rounded-md ring-1' />
            )}
            <MoonStar className='relative z-10 size-[0.95rem]' />
          </Radio.Root>
        </RadioGroup>
      </div>
    </div>
  )
}
