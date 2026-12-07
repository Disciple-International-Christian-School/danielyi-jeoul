import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth';
import { supabase } from './supabase';

interface TrainingCandidate {
  id: string;
  name: string;
  grade: number;
  homeroom: string | null;
  net: number;
  reasons: string[];
  confirmed: boolean;
  revision: number;
}

interface TrainingReview {
  week: string;
  month: string;
  weeks: string[];
  month_closed: boolean;
  month_pending: number | null;
  editable: boolean;
  can_close: boolean;
  students: TrainingCandidate[];
}

export function useTrainingReview(week: string | null) {
  const { admin } = useAuth();
  return useQuery({
    queryKey: ['training-review', admin?.userId, admin?.disciplineScope, admin?.isLead, week],
    enabled: admin?.role === 'SEONDO',
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('seondo_training_review', { p_week: week });
      if (error) throw new Error(error.message);
      return data as TrainingReview | null;
    },
  });
}

type TrainingAction =
  | { kind: 'review'; week: string; student: TrainingCandidate }
  | { kind: 'close'; month: string };

export function useTrainingAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (action: TrainingAction) => {
      const { error } = action.kind === 'close'
        ? await supabase.rpc('seondo_close_training_month', { p_month: action.month })
        : await supabase.rpc('seondo_set_training_confirmation', {
          p_week: action.week, p_student: action.student.id, p_confirm: !action.student.confirmed,
          p_revision: action.student.revision,
        });
      if (error) throw new Error(error.message);
    },
    onSettled: () => Promise.all([
      'training-review', 'seondo-settlement', 'students', 'dashboard', 'audit-logs',
    ].map(key => client.invalidateQueries({ queryKey: [key] }))),
  });
}
