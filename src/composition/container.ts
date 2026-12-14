import { createSupabase } from '@infrastructure/supabase/client'
import {
  createSupabaseAuth,
  createSupabaseBodyWeights,
  createSupabaseCatalog,
  createSupabasePerformance,
  createSupabaseRoutines,
  createSupabaseSessions,
} from '@infrastructure/supabase/repositories'
import { createSessionUseCases } from '@application/use-cases/session-use-cases'
import { createProgressUseCases } from '@application/use-cases/progress-use-cases'
import { createRoutineUseCases } from '@application/use-cases/routine-use-cases'
import type { Services } from '@presentation/hooks/services'

/** Composition root: el único lugar que conoce las implementaciones concretas. */
export function createServices(): Services {
  const db = createSupabase()
  const performance = createSupabasePerformance(db)
  const routines = createSupabaseRoutines(db)
  return {
    auth: createSupabaseAuth(db),
    session: createSessionUseCases({
      routines,
      sessions: createSupabaseSessions(db),
      performance,
    }),
    routines: createRoutineUseCases({
      routines,
      catalog: createSupabaseCatalog(db),
      // La fecha local del usuario, no la UTC.
      today: () => new Date().toLocaleDateString('sv-SE'),
    }),
    progress: createProgressUseCases({ performance, bodyWeights: createSupabaseBodyWeights(db) }),
  }
}
