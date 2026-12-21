import { lazy, Suspense } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import { useAuth } from './hooks/use-auth'
import { LoginPage } from './pages/LoginPage'
import { TodayPage } from './pages/TodayPage'
import { AccountPage } from './pages/AccountPage'
import { RoutinesPage } from './pages/RoutinesPage'
import { RoutinePage } from './pages/RoutinePage'
import { DeletedRoutinesPage } from './pages/DeletedRoutinesPage'
import { NewRoutinePage } from './pages/NewRoutinePage'
import { EditRoutinePage } from './pages/EditRoutinePage'
import { ExercisesPage } from './pages/ExercisesPage'
import { PUBLISH_EXERCISES, PublishExercisesPage } from './pages/PublishExercisesPage'
import { ExerciseEditPage } from './pages/ExerciseEditPage'
import { AppHeader } from './components/AppHeader'
import { Logo } from './components/Logo'
import { ChartPageSkeleton } from './components/Skeleton'
import { Spinner } from './components/Spinner'

// Los gráficos (Recharts) se cargan solo en las pantallas que los usan.
const ExercisePage = lazy(() => import('./pages/ExercisePage').then((m) => ({ default: m.ExercisePage })))
const BodyWeightPage = lazy(() => import('./pages/BodyWeightPage').then((m) => ({ default: m.BodyWeightPage })))

export function App() {
  const { user, loading, signIn, signOut } = useAuth()

  if (loading) {
    // Mismo layout que el login, para que no salte al resolverse la sesión.
    return (
      <main className="login">
        <div className="login__logo">
          <Logo height={96} />
        </div>
        <p role="status" className="status">
          <Spinner />
          Cargando…
        </p>
      </main>
    )
  }
  if (!user) return <LoginPage onSignIn={signIn} />

  return (
    <>
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      <AppHeader user={user} />
      <div id="contenido">
        <Suspense fallback={<ChartPageSkeleton label="Cargando…" />}>
          <Routes>
            <Route path="/" element={<TodayPage />} />
            <Route path="/ejercicio/:exerciseId" element={<ExercisePage />} />
            <Route path="/rutinas" element={<RoutinesPage />} />
            <Route path="/rutinas/nueva" element={<NewRoutinePage />} />
            <Route path="/rutinas/eliminadas" element={<DeletedRoutinesPage />} />
            <Route path="/rutinas/:routineId" element={<RoutinePage />} />
            <Route path="/rutinas/:routineId/editar" element={<EditRoutinePage />} />
            <Route path="/ejercicios" element={<ExercisesPage isAdmin={user.isAdmin === true} />} />
            <Route path={PUBLISH_EXERCISES} element={<PublishExercisesPage isAdmin={user.isAdmin === true} />} />
            <Route path="/ejercicios/:exerciseId/editar" element={<ExerciseEditPage />} />
            <Route path="/peso" element={<BodyWeightPage />} />
            <Route path="/cuenta" element={<AccountPage user={user} onSignOut={signOut} />} />
          </Routes>
        </Suspense>
      </div>
      <nav className="bottom-nav" aria-label="Principal">
        <NavLink to="/" end>
          Hoy
        </NavLink>
        <NavLink to="/rutinas">Rutinas</NavLink>
        <NavLink to="/ejercicios">Ejercicios</NavLink>
        <NavLink to="/peso">Peso</NavLink>
      </nav>
    </>
  )
}
