import {
  BriefcaseIcon,
  ClipboardCheckIcon,
  DumbbellIcon,
  NotebookPenIcon,
  UtensilsIcon,
  type LucideIcon,
} from 'lucide-react'

export type AthleteNavItem = {
  to: string
  labelKey:
    'nav.training' | 'nav.meals' | 'nav.daily' | 'nav.checkin' | 'nav.trainer'
  icon: LucideIcon
  /** Active on this exact path only (otherwise on its sub-pages too). */
  end: boolean
}

/**
 * The athlete's bottom bar (wave 2 shared design): Entreno, Comidas, Diario,
 * Check-in, and for a trainer who is his own athlete, Entrenador (his home
 * page).
 */
export function athleteNavItems(isTrainer: boolean): AthleteNavItem[] {
  const items: AthleteNavItem[] = [
    {
      to: '/training',
      labelKey: 'nav.training',
      icon: DumbbellIcon,
      end: false,
    },
    { to: '/meals', labelKey: 'nav.meals', icon: UtensilsIcon, end: false },
    { to: '/daily', labelKey: 'nav.daily', icon: NotebookPenIcon, end: false },
    {
      to: '/checkin',
      labelKey: 'nav.checkin',
      icon: ClipboardCheckIcon,
      end: false,
    },
  ]
  if (isTrainer) {
    items.push({
      to: '/',
      labelKey: 'nav.trainer',
      icon: BriefcaseIcon,
      end: true,
    })
  }
  return items
}
