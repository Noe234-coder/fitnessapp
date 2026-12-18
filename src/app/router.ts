import { createBrowserRouter } from 'react-router'

import { AthletePage } from '@/features/athletes/athlete-page'
import { AthletesPage } from '@/features/athletes/athletes-page'
import { LoginPage } from '@/features/auth/login-page'
import {
  RequireActiveLink,
  RequireAuth,
  RequireTrainer,
} from '@/features/auth/route-guards'
import { CheckinPage } from '@/features/checkin/checkin-page'
import { MeasurementsPage } from '@/features/checkin/measurements-page'
import { DailyPage } from '@/features/daily/daily-page'
import { AcceptInvitePage } from '@/features/invites/accept-invite-page'
import { ProgramPage } from '@/features/builder/program-page'
import { ProgramsPage } from '@/features/builder/programs-page'
import { InviteAthletePage } from '@/features/invites/invite-athlete-page'
import { CategoriesPage } from '@/features/library/categories-page'
import { ExercisesPage } from '@/features/library/exercises-page'
import { MealsPage } from '@/features/meals/meals-page'
import { FoodsPage } from '@/features/nutrition/foods-page'
import { MealPlanPage } from '@/features/nutrition/meal-plan-page'
import { SwapsPage } from '@/features/nutrition/swaps-page'
import { SessionPage } from '@/features/training/session-page'
import { WeekPage } from '@/features/training/week-page'

import { AthleteShell } from './athlete-shell'
import { RootLayout } from './root-layout'
import { HomePage } from './routes/home'
import { NotFoundPage } from './routes/not-found'

// React Router in data mode. Feature routes are added as children of the
// root layout; the catch-all stays last.
//
// Public routes come first. Everything under RequireAuth needs a signed-in
// user with a role (a trainer, or an athlete with an active trainer).
export const router = createBrowserRouter([
  {
    path: '/',
    Component: RootLayout,
    children: [
      { path: 'login', Component: LoginPage },
      { path: 'accept-invite', Component: AcceptInvitePage },
      {
        Component: RequireAuth,
        children: [
          { index: true, Component: HomePage },
          {
            // The athlete's own screens: an athlete, or a trainer who is his
            // own athlete (role hint hasActiveLink, cached: works offline),
            // inside the athlete shell (sync status and bottom bar).
            Component: RequireActiveLink,
            children: [
              {
                Component: AthleteShell,
                children: [
                  { path: 'training', Component: WeekPage },
                  {
                    path: 'training/:trainingDayId/week/:week',
                    Component: SessionPage,
                  },
                  { path: 'meals', Component: MealsPage },
                  { path: 'daily', Component: DailyPage },
                  { path: 'checkin', Component: CheckinPage },
                  {
                    path: 'checkin/measurements',
                    Component: MeasurementsPage,
                  },
                ],
              },
            ],
          },
          {
            path: 'trainer',
            Component: RequireTrainer,
            children: [
              { path: 'invites', Component: InviteAthletePage },
              { path: 'exercises', Component: ExercisesPage },
              { path: 'exercises/categories', Component: CategoriesPage },
              { path: 'programs', Component: ProgramsPage },
              { path: 'programs/:mesocycleId', Component: ProgramPage },
              { path: 'athletes', Component: AthletesPage },
              { path: 'athletes/:athleteId', Component: AthletePage },
              { path: 'foods', Component: FoodsPage },
              { path: 'foods/swaps', Component: SwapsPage },
              { path: 'meal-plans/:mealPlanId', Component: MealPlanPage },
            ],
          },
        ],
      },
      { path: '*', Component: NotFoundPage },
    ],
  },
])
