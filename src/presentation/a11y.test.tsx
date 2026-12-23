import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import axe from 'axe-core'
import { LoginPage } from './pages/LoginPage'
import { ProgressBar } from './components/ProgressBar'
import { ExerciseCard } from './components/ExerciseCard'
import { UndoBar } from './components/UndoBar'
import { BusyButton } from './components/BusyButton'
import { AppHeader } from './components/AppHeader'
import { AccountPage } from './pages/AccountPage'
import { ChartPageSkeleton } from './components/Skeleton'
import type { Routine, RoutineItem } from '@domain/routine/routine'
import { ServicesProvider, type Services } from './hooks/services'
import { RoutinesPage } from './pages/RoutinesPage'
import { RoutinePage } from './pages/RoutinePage'
import { NewRoutinePage } from './pages/NewRoutinePage'
import { ExercisesPage } from './pages/ExercisesPage'
import { ExerciseEditPage } from './pages/ExerciseEditPage'
import { PublishExercisesPage } from './pages/PublishExercisesPage'
import { ExerciseNotEditableError, InvalidExerciseDraftError, InvalidRoutineDraftError } from '@application/use-cases/routine-use-cases'
import { draftItemFromExercise, newRoutineDraft } from '@domain/routine/routine-draft'

afterEach(cleanup)

async function violations(container: HTMLElement) {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } }) // jsdom no calcula estilos
  return result.violations.map((v) => `${v.id}: ${v.help}`)
}

const item: RoutineItem = {
  id: 'i1',
  position: 1,
  kind: 'exercise',
  exerciseId: 'e1',
  name: 'Press de banco plano',
  sets: { min: 3, max: 3 },
  reps: { min: 6, max: 8 },
  load: { type: 'kg', min: 30, max: 60 },
  warmup: { sets: 1, reps: 10 },
  perSide: false,
}

describe('accesibilidad (axe-core)', () => {
  it('login', async () => {
    const { container } = render(<LoginPage onSignIn={async () => {}} />)
    expect(await violations(container)).toEqual([])
  })

  it('barra de avance', async () => {
    const { container } = render(<ProgressBar progress={{ resolved: 5, total: 9, percent: 56 }} message="Mitad hecha." />)
    expect(await violations(container)).toEqual([])
  })

  it('tarjeta de ejercicio', async () => {
    const { container } = render(
      <MemoryRouter>
        <ExerciseCard item={item} logs={[]} disabled={false} onLog={async () => {}} onResolve={async () => {}} />
      </MemoryRouter>,
    )
    expect(await violations(container)).toEqual([])
  })

  it('tarjeta de ejercicio en medio de un swipe', async () => {
    const { container } = render(
      <MemoryRouter>
        <ExerciseCard item={item} logs={[]} disabled={false} onLog={async () => {}} onResolve={async () => {}} />
      </MemoryRouter>,
    )
    const card = screen.getByRole('article')
    const at = (clientX: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX, clientY: 100 })
    fireEvent.pointerDown(card, at(200))
    fireEvent.pointerMove(card, at(220))
    fireEvent.pointerMove(card, at(260))
    expect(container.querySelector('.swipe__hint')).not.toBeNull()
    expect(await violations(container)).toEqual([])
  })

  it('barra de "Deshacer"', async () => {
    const { container } = render(
      <div aria-live="polite">
        <UndoBar message="«Remo» hecho." pending={false} disabled={false} onUndo={() => {}} onExpire={() => {}} />
      </div>,
    )
    expect(await violations(container)).toEqual([])
  })

  it('header con avatar y Mi cuenta', async () => {
    const user = { id: 'u1', name: 'Ana Pérez', email: 'ana@example.com' }
    const { container } = render(
      <MemoryRouter>
        <AppHeader user={user} />
        <AccountPage user={user} onSignOut={async () => {}} />
      </MemoryRouter>,
    )
    expect(await violations(container)).toEqual([])
  })

  it('pantalla en carga (skeleton)', async () => {
    const { container } = render(<ChartPageSkeleton label="Cargando la evolución…" />)
    expect(await violations(container)).toEqual([])
  })

  it('botón en curso', async () => {
    const { container } = render(
      <BusyButton className="btn btn--primary" pending pendingLabel="Guardando…">
        Registrar serie 1
      </BusyButton>,
    )
    expect(await violations(container)).toEqual([])
  })

  const routines: Routine[] = [
    { id: 'r1', number: 1, name: 'Rutina noviembre', startedOn: '2026-11-23', trainer: 'Juan', active: true, days: [{ id: 'd1', label: 'A', position: 0, items: [item] }] },
    { id: 'r2', number: 2, name: 'Rutina #2', active: false, days: [] },
  ]
  const services = {
    routines: { listRoutines: async () => routines, getRoutine: async () => routines[0] },
  } as unknown as Services

  it('mis rutinas', async () => {
    const { container } = render(
      <ServicesProvider services={services}>
        <MemoryRouter>
          <RoutinesPage />
        </MemoryRouter>
      </ServicesProvider>,
    )
    await screen.findByRole('link', { name: 'Rutina #2' })
    expect(await violations(container)).toEqual([])
  })

  it('mis ejercicios, con la lista, el alta abierta y la confirmación de eliminar con su error', async () => {
    const own = { slug: 'x', aliases: [], defaultLoadType: 'kg' as const }
    const exercises = {
      routines: {
        listMyExercises: async () => [
          { ...own, id: 'e1', name: 'Curl martillo', muscleGroups: ['bíceps'], equipment: 'mancuernas', published: false },
          { ...own, id: 'e2', name: 'Remo Gironda', muscleGroups: [], published: true },
        ],
        deleteExercise: async () => {
          throw new Error('sin red')
        },
      },
    } as unknown as Services
    const { container } = render(
      <ServicesProvider services={exercises}>
        <MemoryRouter>
          <ExercisesPage isAdmin />
        </MemoryRouter>
      </ServicesProvider>,
    )
    expect(await violations(container)).toEqual([]) // en carga
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo ejercicio' }))
    expect(await violations(container)).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Curl martillo' }))
    expect(await violations(container)).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
    await screen.findByText('No se pudo eliminar el ejercicio. Probá de nuevo.')
    expect(await violations(container)).toEqual([])
  })

  it('ejercicios para publicar, con la lista y la confirmación de publicar con su error', async () => {
    const services = {
      routines: {
        listExercisesToPublish: async () => [
          { id: 'e1', name: 'Curl martillo', slug: 'x', aliases: [], muscleGroups: ['bíceps'], equipment: 'mancuernas', defaultLoadType: 'kg' },
          { id: 'e2', name: 'Remo Gironda', slug: 'y', aliases: [], muscleGroups: [], defaultLoadType: 'kg' },
        ],
        publishExercise: async () => {
          throw new Error('sin red')
        },
      },
    } as unknown as Services
    const { container } = render(
      <ServicesProvider services={services}>
        <MemoryRouter>
          <PublishExercisesPage isAdmin />
        </MemoryRouter>
      </ServicesProvider>,
    )
    expect(await violations(container)).toEqual([]) // en carga
    fireEvent.click(await screen.findByRole('button', { name: 'Publicar Curl martillo' }))
    expect(await violations(container)).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Sí, publicar' }))
    await screen.findByText('No se pudo publicar el ejercicio. Probá de nuevo.')
    expect(await violations(container)).toEqual([])
  })

  it('ejercicios para publicar, sin ejercicios y para quien no es admin', async () => {
    const empty = { routines: { listExercisesToPublish: async () => [] } } as unknown as Services
    const { container } = render(
      <ServicesProvider services={empty}>
        <MemoryRouter>
          <PublishExercisesPage isAdmin />
        </MemoryRouter>
      </ServicesProvider>,
    )
    await screen.findByText('No hay ejercicios para publicar.')
    expect(await violations(container)).toEqual([])
    cleanup()
    const other = render(
      <ServicesProvider services={empty}>
        <MemoryRouter>
          <PublishExercisesPage isAdmin={false} />
        </MemoryRouter>
      </ServicesProvider>,
    )
    expect(await violations(other.container)).toEqual([])
  })

  it('mis ejercicios, sin ejercicios', async () => {
    const empty = { routines: { listMyExercises: async () => [] } } as unknown as Services
    const { container } = render(
      <ServicesProvider services={empty}>
        <MemoryRouter>
          <ExercisesPage />
        </MemoryRouter>
      </ServicesProvider>,
    )
    await screen.findByText('Todavía no creaste ejercicios.')
    expect(await violations(container)).toEqual([])
  })

  const curl = {
    id: 'e1',
    name: 'Curl martillo',
    slug: 'curl-martillo-u-0a1b2c3d',
    aliases: [],
    muscleGroups: ['bíceps'],
    equipment: 'mancuernas',
    defaultLoadType: 'kg' as const,
    published: false,
  }
  const renderEdit = (routines: Record<string, unknown>) =>
    render(
      <ServicesProvider services={{ routines } as unknown as Services}>
        <MemoryRouter initialEntries={['/ejercicios/e1/editar']}>
          <Routes>
            <Route path="/ejercicios/:exerciseId/editar" element={<ExerciseEditPage />} />
          </Routes>
        </MemoryRouter>
      </ServicesProvider>,
    )

  it('modificar un ejercicio: en carga, con el formulario y con el error del nombre', async () => {
    const { container } = renderEdit({
      getMyExercise: async () => curl,
      updateExercise: async () => {
        throw new InvalidExerciseDraftError({ name: 'required' })
      },
    })
    expect(await violations(container)).toEqual([]) // en carga
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar cambios' }))
    await screen.findByText('Poné un nombre.')
    expect(await violations(container)).toEqual([])
  })

  it('modificar un ejercicio: publicado mientras se editaba', async () => {
    const { container } = renderEdit({
      getMyExercise: async () => curl,
      updateExercise: async () => {
        throw new ExerciseNotEditableError()
      },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar cambios' }))
    await screen.findByRole('alert')
    expect(await violations(container)).toEqual([])
  })

  it('modificar un ejercicio: publicado o inexistente', async () => {
    const published = renderEdit({ getMyExercise: async () => ({ ...curl, published: true }) })
    await screen.findByText('Este ejercicio ya está publicado: solo lo puede modificar el admin.')
    expect(await violations(published.container)).toEqual([])
    cleanup()
    const missing = renderEdit({ getMyExercise: async () => null })
    await screen.findByText('No encontramos ese ejercicio.')
    expect(await violations(missing.container)).toEqual([])
  })

  it('detalle de una rutina', async () => {
    const { container } = render(
      <ServicesProvider services={services}>
        <MemoryRouter initialEntries={['/rutinas/r1']}>
          <Routes>
            <Route path="/rutinas/:routineId" element={<RoutinePage />} />
          </Routes>
        </MemoryRouter>
      </ServicesProvider>,
    )
    await screen.findByRole('tabpanel', { name: 'Día A' })
    expect(await violations(container)).toEqual([])
  })

  it('nueva rutina, con los errores junto a sus campos', async () => {
    const newRoutine = {
      routines: {
        // Sin nombre, sin ejercicios y activa sin fecha: el formulario muestra lo que dicen las reglas sobre este borrador.
        newRoutineDraft: async () => ({ ...newRoutineDraft(4, '2026-12-14'), name: '', active: true, startedOn: '' }),
        createRoutine: async () => {
          throw new InvalidRoutineDraftError({ name: 'required', days: 'needs-exercise', startedOn: 'required' })
        },
      },
    } as unknown as Services
    const { container } = render(
      <ServicesProvider services={newRoutine}>
        <MemoryRouter>
          <NewRoutinePage />
        </MemoryRouter>
      </ServicesProvider>,
    )
    expect(await violations(container)).toEqual([]) // en carga
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar rutina' }))
    await screen.findByText('Elegí la fecha de inicio.')
    expect(await violations(container)).toEqual([])
  })

  it('nueva rutina, con errores en la prescripción de un ejercicio', async () => {
    const bench = { id: 'e1', name: 'Press de banco plano', slug: 'press-de-banco-plano', aliases: [], muscleGroups: [], defaultLoadType: 'kg' as const }
    const withErrors = {
      routines: {
        newRoutineDraft: async () => {
          const draft = newRoutineDraft(4, '2026-12-14')
          const item = { ...draftItemFromExercise(bench), sets: { min: 4, max: 3 }, load: { type: 'kg' as const, min: -5 } }
          return { ...draft, days: draft.days.map((day, i) => (i === 0 ? { ...day, items: [item] } : day)) }
        },
        createRoutine: async () => {
          throw new InvalidRoutineDraftError({ items: { 0: { 0: { sets: 'inverted', load: 'negative' } } } })
        },
      },
    } as unknown as Services
    const { container } = render(
      <ServicesProvider services={withErrors}>
        <MemoryRouter>
          <NewRoutinePage />
        </MemoryRouter>
      </ServicesProvider>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar rutina' }))
    await screen.findByText('El mínimo no puede ser mayor que el máximo.')
    expect(await violations(container)).toEqual([])
  })

  it('nueva rutina, con un ejercicio abierto para editar y resultados del buscador', async () => {
    const bench = { id: 'e1', name: 'Press de banco plano', slug: 'press-de-banco-plano', aliases: [], muscleGroups: [], defaultLoadType: 'kg' as const }
    const withExercise = {
      routines: {
        newRoutineDraft: async () => {
          const draft = newRoutineDraft(4, '2026-12-14')
          return { ...draft, days: draft.days.map((day, i) => (i === 0 ? { ...day, items: [draftItemFromExercise(bench)] } : day)) }
        },
        searchExercises: async () => [bench],
      },
    } as unknown as Services
    const { container } = render(
      <ServicesProvider services={withExercise}>
        <MemoryRouter>
          <NewRoutinePage />
        </MemoryRouter>
      </ServicesProvider>,
    )
    expect(await screen.findByRole('group', { name: 'Prescripción de Press de banco plano' })).toBeDefined()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar ejercicio para el día A' }), { target: { value: 'press' } })
    await screen.findByRole('button', { name: 'Agregar Press de banco plano al día A' })
    expect(await violations(container)).toEqual([])
    fireEvent.change(screen.getByLabelText('Carga de Press de banco plano'), { target: { value: 'band' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Tiempo' }))
    expect(await violations(container)).toEqual([])
  })
})
