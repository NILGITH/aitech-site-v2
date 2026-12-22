import { requirePerm } from '@/lib/access'
import { getWorkCal } from '@/lib/workcal-server'
import CalendarForm from './CalendarForm'

export default async function WorkCalendarPage() {
  await requirePerm('parametres.calendrier')
  const cal = await getWorkCal()
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1 className="h2">Calendrier de travail</h1>
      <p className="muted" style={{ maxWidth: 780 }}>Réglez ici les jours et les horaires de travail, les jours fériés et les demi-journées. Les tâches du jour, les échéances, les relances, les rappels du matin et du soir et l’agenda s’en servent : aucune tâche n’est créée un jour férié ou non travaillé, et ce qui tombait ce jour-là passe au premier jour travaillé suivant.</p>
      <CalendarForm cal={cal} />
    </div>
  )
}
