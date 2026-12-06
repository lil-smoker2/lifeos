import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type ApiStudyEntry, type NewStudyEntry } from '../../services/api'

export function useStudyTimetable() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['study-timetable'], queryFn: api.studyTimetable.list })

  const invalidate = () => qc.invalidateQueries({ queryKey: ['study-timetable'] })

  const create = useMutation({
    mutationFn: (input: NewStudyEntry) => api.studyTimetable.create(input),
    onSuccess: invalidate,
  })
  const markStudied = useMutation({
    mutationFn: (id: string) => api.studyTimetable.markStudied(id),
    onSuccess: () => {
      invalidate()
      // Marking a session studied also advances its course.
      qc.invalidateQueries({ queryKey: ['courses'] })
      qc.invalidateQueries({ queryKey: ['summary'] })
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) => api.studyTimetable.remove(id),
    onSuccess: invalidate,
  })

  return {
    entries: (q.data ?? []) as ApiStudyEntry[],
    isLoading: q.isLoading,
    error: q.error,
    create,
    markStudied,
    remove,
  }
}
