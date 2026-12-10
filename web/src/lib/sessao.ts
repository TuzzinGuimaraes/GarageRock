// Hook central de sessão em cache (TanStack Query).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qk } from './api.ts';
import type { RespostaSessao, UsuarioPublico } from '@shared/tipos';

export function useSessao() {
  const query = useQuery({
    queryKey: qk.sessao,
    queryFn: () => api.get<RespostaSessao>('/api/sessao'),
    staleTime: 60_000,
    retry: false
  });
  return {
    usuario: query.data?.usuario ?? null,
    trocaDeSenhaObrigatoria: query.data?.trocaDeSenhaObrigatoria ?? false,
    carregando: query.isLoading,
    query
  };
}

export function useAtualizarSessao() {
  const qc = useQueryClient();
  return async (usuario?: UsuarioPublico | null, trocaDeSenhaObrigatoria = false) => {
    if (usuario !== undefined) {
      qc.setQueryData<RespostaSessao>(qk.sessao, { usuario, trocaDeSenhaObrigatoria });
    } else {
      await qc.invalidateQueries({ queryKey: qk.sessao });
    }
    await qc.invalidateQueries({ queryKey: qk.contagens });
  };
}
