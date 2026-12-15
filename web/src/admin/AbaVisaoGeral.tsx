// Aba Visão geral do /admin: 4 KPIs globais, banners de atenção e série semanal (4/8/16 semanas).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronRight, ShieldAlert } from 'lucide-react';
import type { VisaoGeralAdmin } from '@shared/tipos';
import { formatarDataCompleta, FUSO_BRASILIA } from '@shared/tempo';
import { api, qk } from '../lib/api.ts';
import { SkeletonLista } from '../components/Skeleton.tsx';
import { ErroAdmin } from './ErroAdmin.tsx';

const JANELAS = [4, 8, 16] as const;

export function AbaVisaoGeral() {
  const [semanas, setSemanas] = useState<(typeof JANELAS)[number]>(8);

  const query = useQuery({
    queryKey: qk.adminVisaoGeral(semanas),
    queryFn: () => api.get<VisaoGeralAdmin>(`/api/admin/visao-geral?semanas=${semanas}`),
    placeholderData: keepPreviousData
  });

  if (query.isLoading) {
    return (
      <div role="status" className="grid gap-3">
        <span className="sr-only">Carregando visão geral...</span>
        <SkeletonLista n={3} />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return <ErroAdmin erro={query.error} aoTentar={() => void query.refetch()} />;
  }

  const d = query.data;
  const semanaAtual = d.semanas[0];
  const temErros24h = d.erros24h.assinaturas > 0;
  const temDenuncias = d.denunciasAbertas > 0;

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-1 rounded-xl border border-borda bg-superficie p-4">
          <p className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Usuários totais</p>
          <p className="font-display text-[1.8rem] font-bold leading-none text-forte">{d.usuarios.total}</p>
          <p className="text-[0.8rem] text-suave">
            {d.usuarios.adultos} adultos · {d.usuarios.menores} juvenis (-18) · {d.usuarios.suspensos} suspensos
          </p>
        </div>

        <div className="grid gap-1 rounded-xl border border-borda bg-superficie p-4">
          <p className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Escolas parceiras</p>
          <p className="font-display text-[1.8rem] font-bold leading-none text-forte">{d.escolas.total}</p>
          <p className="text-[0.8rem] text-suave">
            {d.escolas.ativas} ativas · {d.escolas.alunosVinculados} alunos vinculados
          </p>
        </div>

        <div className="grid gap-1 rounded-xl border border-borda bg-superficie p-4">
          <p className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Bandas ativas na semana</p>
          <p className="font-display text-[1.8rem] font-bold leading-none text-forte">{semanaAtual?.bandasAtivas ?? 0}</p>
          <p className="text-[0.8rem] text-suave">
            semana atual · {semanaAtual?.ensaiosRealizados ?? 0} ensaios realizados
          </p>
        </div>

        <Link
          to="/admin?aba=saude"
          className={`btn-tactil grid gap-1 rounded-xl border p-4 no-underline transition-colors ${
            temErros24h
              ? 'border-erro/40 bg-erro-tint hover:bg-alta'
              : 'border-borda bg-superficie hover:bg-alta'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className={`text-[0.75rem] font-bold uppercase tracking-wider ${temErros24h ? 'text-erro' : 'text-suave'}`}>
              Erros (últimas 24h)
            </p>
            {temErros24h ? (
              <span className="rounded-full border border-erro/40 bg-superficie px-2 py-0.5 text-[0.75rem] font-bold text-erro">
                Atenção
              </span>
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-suave" aria-hidden="true" />
            )}
          </div>
          <p className={`font-display text-[1.8rem] font-bold leading-none ${temErros24h ? 'text-erro' : 'text-forte'}`}>
            {d.erros24h.ocorrencias}
          </p>
          <p className="text-[0.8rem] text-suave">
            {d.erros24h.assinaturas} assinatura(s) · {d.erros24h.ocorrencias} ocorr. acumuladas
          </p>
        </Link>
      </div>

      {(temErros24h || temDenuncias) && (
        <div className="grid gap-2.5">
          {temErros24h && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-erro/40 bg-erro-tint p-3.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-erro" aria-hidden="true" />
                <div className="grid gap-0.5">
                  <strong className="text-[0.9rem] text-forte">
                    {d.erros24h.ocorrencias} erro(s) com atividade nas últimas 24h ({d.erros24h.assinaturas} assinatura(s))
                  </strong>
                  <p className="text-[0.82rem] text-suave">Revise os detalhes e descarte o que já foi corrigido.</p>
                </div>
              </div>
              <Link
                to="/admin?aba=saude"
                className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-erro/40 bg-superficie px-3.5 text-[0.84rem] font-bold text-erro no-underline hover:bg-alta"
              >
                <span>Abrir Saúde</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          )}

          {temDenuncias && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-aviso/40 bg-aviso-tint p-3.5">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-aviso" aria-hidden="true" />
                <div className="grid gap-0.5">
                  <strong className="text-[0.9rem] text-forte">
                    {d.denunciasAbertas} denúncia(s) aguardando análise
                  </strong>
                  <p className="text-[0.82rem] text-suave">Análise manual na fila de moderação.</p>
                </div>
              </div>
              <Link
                to="/admin?aba=moderacao"
                className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-aviso/40 bg-superficie px-3.5 text-[0.84rem] font-bold text-aviso no-underline hover:bg-alta"
              >
                <span>Abrir Moderação</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      )}

      <section aria-labelledby="titulo-metricas-semanais" className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="titulo-metricas-semanais" className="text-[1.05rem] font-bold text-forte">
              Números semanais (horário de Brasília)
            </h2>
            <p className="text-[0.82rem] text-suave">Segunda 00:00 a domingo 23:59 · mesmos critérios da CLI de métricas.</p>
          </div>
          <div role="group" aria-label="Janela de semanas" className="flex flex-wrap gap-1.5">
            {JANELAS.map(n => (
              <button
                key={n}
                type="button"
                aria-pressed={semanas === n}
                onClick={() => setSemanas(n)}
                className={`btn-tactil min-h-[44px] rounded-xl border px-3 text-[0.82rem] font-bold transition-colors ${
                  semanas === n
                    ? 'border-marca bg-marca-tint text-marca-texto'
                    : 'border-borda bg-superficie text-suave hover:bg-alta hover:text-forte'
                }`}
              >
                {n} semanas
              </button>
            ))}
          </div>
        </div>

        <div className="hidden overflow-x-auto rounded-xl border border-borda bg-superficie md:block">
          <table className="w-full border-collapse text-left text-[0.86rem]">
            <caption className="sr-only">Métricas semanais do Garage Rock</caption>
            <thead>
              <tr className="border-b border-borda bg-alta text-[0.75rem] font-bold uppercase tracking-wider text-suave">
                <th scope="col" className="px-4 py-3">Semana (segunda)</th>
                <th scope="col" className="px-4 py-3 text-right">Bandas ativas</th>
                <th scope="col" className="px-4 py-3 text-right">Cadastros</th>
                <th scope="col" className="px-4 py-3 text-right">Bandas criadas</th>
                <th scope="col" className="px-4 py-3 text-right">Conversas 2 lados</th>
                <th scope="col" className="px-4 py-3 text-right">Ensaios realizados</th>
              </tr>
            </thead>
            <tbody>
              {d.semanas.map(s => {
                const rotuloSemana = formatarDataCompleta(s.inicio, { fuso: FUSO_BRASILIA });
                return (
                  <tr key={s.segunda} className="border-b border-borda/60 last:border-b-0">
                    <td className="px-4 py-3 font-semibold text-forte">
                      <span>{rotuloSemana}</span>
                      {s.parcial && (
                        <span className="ml-2 inline-flex rounded-full bg-marca-tint px-2 py-0.5 text-[0.75rem] font-bold text-marca-texto">
                          em andamento
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-forte">{s.bandasAtivas}</td>
                    <td className="px-4 py-3 text-right text-texto">{s.cadastros}</td>
                    <td className="px-4 py-3 text-right text-texto">{s.bandasCriadas}</td>
                    <td className="px-4 py-3 text-right text-texto">{s.anunciosComConversaDosDoisLados}</td>
                    <td className="px-4 py-3 text-right text-texto">{s.ensaiosRealizados}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <ul className="grid gap-2.5 md:hidden">
          {d.semanas.map(s => {
            const rotuloSemana = formatarDataCompleta(s.inicio, { fuso: FUSO_BRASILIA });
            return (
              <li key={s.segunda} className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-[0.92rem] text-forte">Semana de {rotuloSemana}</strong>
                  {s.parcial && (
                    <span className="rounded-full bg-marca-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-marca-texto">
                      em andamento
                    </span>
                  )}
                </div>
                <dl className="grid grid-cols-2 gap-2 text-[0.82rem]">
                  <div className="rounded-lg bg-alta px-2.5 py-2">
                    <dt className="text-[0.75rem] text-suave">Bandas ativas</dt>
                    <dd className="text-[1rem] font-bold text-forte">{s.bandasAtivas}</dd>
                  </div>
                  <div className="rounded-lg bg-alta px-2.5 py-2">
                    <dt className="text-[0.75rem] text-suave">Cadastros</dt>
                    <dd className="text-[1rem] font-bold text-forte">{s.cadastros}</dd>
                  </div>
                  <div className="rounded-lg bg-alta px-2.5 py-2">
                    <dt className="text-[0.75rem] text-suave">Bandas criadas</dt>
                    <dd className="text-[1rem] font-bold text-forte">{s.bandasCriadas}</dd>
                  </div>
                  <div className="rounded-lg bg-alta px-2.5 py-2">
                    <dt className="text-[0.75rem] text-suave">Conversas 2 lados</dt>
                    <dd className="text-[1rem] font-bold text-forte">{s.anunciosComConversaDosDoisLados}</dd>
                  </div>
                  <div className="col-span-2 rounded-lg bg-alta px-2.5 py-2">
                    <dt className="text-[0.75rem] text-suave">Ensaios realizados</dt>
                    <dd className="text-[1rem] font-bold text-forte">{s.ensaiosRealizados}</dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
