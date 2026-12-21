import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { CheckinsTab } from './checkins-tab'
import { DailyTab } from './daily-tab'
import { MealsTab } from './meals-tab'
import { MeasurementsTab } from './measurements-tab'
import { TrainingTab } from './training-tab'

const TABS = [
  'plans',
  'training',
  'daily',
  'meals',
  'checkins',
  'measurements',
] as const
type Tab = (typeof TABS)[number]

function isTab(value: string | null): value is Tab {
  return (TABS as readonly (string | null)[]).includes(value)
}

/**
 * The athlete page's tabs (spec "Athlete page"), the shown one in `?tab=`
 * (Planes by default). Only the shown tab is rendered, so only its queries
 * run. Changing tab keeps the week (`?on=`).
 */
export function ReviewTabs({
  athleteId,
  plans,
}: {
  athleteId: string
  /** The Planes tab: the page's plan sections. */
  plans: ReactNode
}) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: Tab = isTab(raw) ? raw : 'plans'

  function select(next: string) {
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next === 'plans') updated.delete('tab')
        else updated.set('tab', next)
        return updated
      },
      { replace: true },
    )
  }

  return (
    <Tabs value={tab} onValueChange={select} className="flex flex-col gap-4">
      <div className="-mx-4 overflow-x-auto px-4">
        <TabsList
          aria-label={t('review.tabs.label')}
          className="inline-flex h-11 w-max min-w-full justify-start gap-1 rounded-lg bg-muted p-1"
        >
          {TABS.map((value) => (
            <TabsTrigger
              key={value}
              value={value}
              className="h-9 flex-1 px-3 text-sm data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
            >
              {t(`review.tabs.${value}`)}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      <TabsContent value="plans" className="space-y-8 text-base">
        {plans}
      </TabsContent>
      <TabsContent value="training" className="text-base">
        <TrainingTab athleteId={athleteId} />
      </TabsContent>
      <TabsContent value="daily" className="text-base">
        <DailyTab athleteId={athleteId} />
      </TabsContent>
      <TabsContent value="meals" className="text-base">
        <MealsTab athleteId={athleteId} />
      </TabsContent>
      <TabsContent value="checkins" className="text-base">
        <CheckinsTab athleteId={athleteId} />
      </TabsContent>
      <TabsContent value="measurements" className="text-base">
        <MeasurementsTab athleteId={athleteId} />
      </TabsContent>
    </Tabs>
  )
}
