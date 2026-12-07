import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth';
import { supabase } from './supabase';

export interface ReflectionGroup {
  name: string;
  grades: number[];
}

export interface ReflectionGroupSettings {
  revision: number;
  groups: ReflectionGroup[];
}

export const reflectionGrades = Array.from({ length: 12 }, (_, index) => index + 1);

export const defaultReflectionGroups: ReflectionGroup[] = [
  { name: '초등', grades: [1, 2, 3, 4, 5, 6] },
  { name: '중등', grades: [7, 8] },
  { name: '고등', grades: [9, 10, 11, 12] },
];

export function useReflectionGroups() {
  const { admin } = useAuth();
  return useQuery({
    queryKey: ['reflection-groups', admin?.userId],
    enabled: admin?.role === 'SEONDO',
    queryFn: async (): Promise<ReflectionGroupSettings | null> => {
      const { data, error } = await supabase.rpc('get_reflection_group_settings');
      if (error?.code === 'PGRST202' || error?.code === '42883') return null;
      if (error) throw new Error(error.message);
      return data as ReflectionGroupSettings;
    },
  });
}

export function useSaveReflectionGroups() {
  const { admin } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ['reflection-groups', admin?.userId];
  return useMutation({
    mutationFn: async (settings: ReflectionGroupSettings) => {
      const { data, error } = await supabase.rpc('save_reflection_group_settings', {
        p_revision: settings.revision,
        p_groups: settings.groups,
      });
      if (error) {
        if (error.code === '40001') await queryClient.invalidateQueries({ queryKey });
        throw new Error(error.message);
      }
      return data as ReflectionGroupSettings;
    },
    onSuccess: settings => queryClient.setQueryData(queryKey, settings),
  });
}
