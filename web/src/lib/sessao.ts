// Hook central de sessão em cache (TanStack Query).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qk } from './api.ts';
import type { UsuarioPublico } from '@shared/tipos';

export function useSessao() {
  const query = useQuery({
    queryKey: qk.sessao,
    queryFn: () => api.get<{ usuario: UsuarioPublico | null }>('/api/sessao'),
    staleTime: 60_000,
    retry: false
  });
  return {
    usuario: query.data?.usuario ?? null,
    carregando: query.isLoading,
    query
  };
}

export function useAtualizarSessao() {
  const qc = useQueryClient();
  return async (usuario?: UsuarioPublico | null) => {
    if (usuario !== undefined) {
      qc.setQueryData(qk.sessao, { usuario });
    } else {
      await qc.invalidateQueries({ queryKey: qk.sessao });
    }
    await qc.invalidateQueries({ queryKey: qk.contagens });
  };
}
