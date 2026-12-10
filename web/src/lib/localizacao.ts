// Gravar Região e Nível da pessoa e refletir na sessão (ticket 11).
import type { QueryClient } from '@tanstack/react-query';
import type { Nivel, Regiao } from '@shared/catalogo';
import type { RespostaSessao } from '@shared/tipos';
import { api, qk } from './api.ts';

export async function salvarLocalizacao(qc: QueryClient, mudancas: { regiao?: Regiao | null; nivel?: Nivel | null }) {
  const r = await api.put<{ regiao: Regiao | null; nivel: Nivel | null; alertaVagas: boolean }>('/api/perfil/localizacao', mudancas);
  // Apagar a Região ou o Nível desliga o alerta de vagas no servidor.
  qc.setQueryData<RespostaSessao>(qk.sessao, atual => atual && atual.usuario ? { ...atual, usuario: { ...atual.usuario, regiao: r.regiao, nivel: r.nivel, alertaVagas: r.alertaVagas } } : atual);
  void qc.invalidateQueries({ queryKey: qk.meuPerfil });
  void qc.invalidateQueries({ queryKey: ['anuncios'] });
  return r;
}
