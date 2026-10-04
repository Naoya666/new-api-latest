import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { Table, TableBody } from '@/components/ui/table'
import { ThemeCustomizationProvider } from '@/context/theme-customization-provider'

import { TableEmpty } from '../data-table/core/table-empty'
import { EmptyState } from '../empty-state'

describe('EmptyState & TableEmpty', () => {
  afterEach(() => {
    document.cookie = 'theme_preset=; max-age=0; path=/'
  })

  it('renders sakura warm message by default in EmptyState', () => {
    render(
      <ThemeCustomizationProvider>
        <EmptyState />
      </ThemeCustomizationProvider>
    )

    expect(screen.getByText('Reached the End of Time')).toBeVisible()
    expect(
      screen.getByText(
        'It seems we have reached the end of time... Why not change direction, or rest for a while at Yume no Nedoko?'
      )
    ).toBeVisible()
  })

  it('honors explicit custom title and description in EmptyState', () => {
    render(
      <ThemeCustomizationProvider>
        <EmptyState
          title='Custom Title'
          description='Custom Description'
        />
      </ThemeCustomizationProvider>
    )

    expect(screen.getByText('Custom Title')).toBeVisible()
    expect(screen.getByText('Custom Description')).toBeVisible()
  })

  it('renders standard empty state when default theme preset is configured', () => {
    document.cookie = 'theme_preset=default; path=/'

    render(
      <ThemeCustomizationProvider>
        <EmptyState />
      </ThemeCustomizationProvider>
    )

    expect(screen.getByText('No Data')).toBeVisible()
    expect(
      screen.queryByText(/It seems we have reached the end of time/)
    ).not.toBeInTheDocument()
  })

  it('renders sakura warm message by default in TableEmpty', () => {
    render(
      <ThemeCustomizationProvider>
        <Table>
          <TableBody>
            <TableEmpty colSpan={3} />
          </TableBody>
        </Table>
      </ThemeCustomizationProvider>
    )

    expect(screen.getByText('Reached the End of Time')).toBeVisible()
    expect(
      screen.getByText(
        'It seems we have reached the end of time... Why not change direction, or rest for a while at Yume no Nedoko?'
      )
    ).toBeVisible()
  })

  it('renders standard empty message in TableEmpty when default theme is set', () => {
    document.cookie = 'theme_preset=default; path=/'

    render(
      <ThemeCustomizationProvider>
        <Table>
          <TableBody>
            <TableEmpty colSpan={3} />
          </TableBody>
        </Table>
      </ThemeCustomizationProvider>
    )

    expect(screen.getByText('No Data')).toBeVisible()
    expect(
      screen.getByText('No records found. Try adjusting your filters.')
    ).toBeVisible()
  })
})
