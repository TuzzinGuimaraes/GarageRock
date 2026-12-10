// Ligar e desligar "Avise-me de vagas" e refletir na sessão (ticket 13).
import type { QueryClient } from '@tanstack/react-query';
import type { RespostaSessao } from '@shared/tipos';
import { api, qk } from './api.ts';

export async function salvarAlertaVagas(qc: QueryClient, ligado: boolean) {
  const r = await api.put<{ alertaVagas: boolean }>('/api/perfil/alerta-vagas', { ligado });
  qc.setQueryData<RespostaSessao>(qk.sessao, atual => atual && atual.usuario ? { ...atual, usuario: { ...atual.usuario, alertaVagas: r.alertaVagas } } : atual);
  void qc.invalidateQueries({ queryKey: qk.meuPerfil });
  return r;
}
