// Avisos: apenas eventos reais (candidaturas, decisões, convites, ensaios e lembretes), com update otimista ao marcar lidos.
import { Link } from 'react-router-dom';
import { BellRing, CalendarClock, CalendarDays, Check, MapPin, Music, Repeat, Star } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Aviso, StatusPresenca } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { pushAtivoNesteAparelho, suportePush } from '../lib/push.ts';
import { tempoRelativo } from '@shared/tempo';
import { Avatar } from '../components/Avatar.tsx';
import { IconeInstrumento } from '../components/IconeInstrumento.tsx';
import { EstadoErro, EstadoVazio } from '../components/Estados.tsx';
import { SeloPresenca } from '../components/SeloPresenca.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

// Ensaio que se repete (ticket 16): o Aviso é da série inteira, então a Presença se responde em cada ocorrência, em
// Ensaios, e não aqui.
const daSerie = (n: Aviso) => n.evento === 'serie-marcada' || n.evento === 'serie-cancelada';

export function AvisosPage() {
  const qc = useQueryClient();
  const { avisar } = useAppUi();

  const avisosQuery = useQuery({
    queryKey: qk.avisos,
    queryFn: () => api.get<Aviso[]>('/api/avisos'),
    staleTime: 10_000
  });

  const pushQuery = useQuery({
    queryKey: qk.pushAtivo,
    queryFn: () => suportePush().ok ? pushAtivoNesteAparelho() : false,
    staleTime: 30_000
  });

  const marcarUm = (id: number) => {
    qc.setQueryData<Aviso[]>(qk.avisos, old => old?.map(a => a.id === id ? { ...a, lido: true } : a));
    api.post('/api/avisos/lidos', { avisoId: id })
      .then(() => qc.invalidateQueries({ queryKey: qk.contagens }))
      .catch(() => {});
  };

  const marcarTodosMut = useMutation({
    mutationFn: () => api.post('/api/avisos/lidos', {}),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: qk.avisos });
      const prev = qc.getQueryData<Aviso[]>(qk.avisos);
      qc.setQueryData<Aviso[]>(qk.avisos, old => old?.map(a => ({ ...a, lido: true })));
      return { prev };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.contagens }),
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.avisos, ctx.prev);
      avisar(erroDe(e), true);
    }
  });

  const presencaMut = useMutation({
    mutationFn: ({ ensaioId, status }: { ensaioId: number; status: StatusPresenca }) =>
      api.post(`/api/ensaios/${ensaioId}/presenca`, { status }),
    onSuccess: (_d, { status }) => {
      avisar(status === 'confirmado' ? 'Presença confirmada! A banda foi avisada.' : 'Você avisou que não poderá ir.');
      qc.invalidateQueries({ queryKey: qk.avisos });
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const lista = avisosQuery.data || [];
  // Lembrete e "Ensaio marcado" do mesmo Ensaio: só o Aviso mais recente (a lista vem do mais novo) oferece a Presença.
  const comPresenca = new Set<number>();
  const ensaiosVistos = new Set<number>();
  for (const n of lista) {
    if (n.tipo !== 'ensaio' || daSerie(n) || !n.ensaio || n.ensaio.meuStatus !== 'pendente' || ensaiosVistos.has(n.ensaio.id)) continue;
    ensaiosVistos.add(n.ensaio.id);
    comPresenca.add(n.id);
  }

  return (
    <div className="grid gap-3 pt-4">
      <div className="flex items-center justify-between gap-2">
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold text-forte">Avisos</h1>
        {lista.some(n => !n.lido) && (
          <button
            type="button"
            onClick={() => marcarTodosMut.mutate()}
            className="text-[0.82rem] font-bold text-marca-texto"
          >
            Marcar lidos
          </button>
        )}
      </div>

      <p className="rounded-xl border border-borda bg-superficie px-3.5 py-2.5 text-[0.84rem] text-suave">
        {pushQuery.data ? 'Notificações ativas neste aparelho. ' : 'Candidaturas, aprovações, convites e vagas novas aparecem aqui. '}
        <Link to="/conta" className="font-semibold text-marca-texto underline">Configurar</Link>
      </p>

      {avisosQuery.isLoading ? (
        <SkeletonLista n={3} />
      ) : avisosQuery.error ? (
        <EstadoErro mensagem={erroDe(avisosQuery.error)} aoTentar={() => { void avisosQuery.refetch(); }} />
      ) : lista.length > 0 ? (
        <ul className="grid gap-2.5">
          {lista.map(n => {
            const seloNovo = !n.lido && (
              <span className="ml-2 rounded-full bg-marca px-2 py-0.5 text-[0.75rem] font-bold tracking-normal text-sobre-marca">novo</span>
            );
            if (n.tipo === 'interesse') {
              return (
                <li
                  key={n.id}
                  className={`aviso interesse grid gap-2.5 rounded-xl border bg-superficie p-3.5 ${n.lido ? 'border-borda' : 'border-marca'}`}
                >
                  <p className="inline-flex items-center gap-1 text-[0.75rem] font-bold uppercase tracking-wider text-marca-texto">
                    <Star className="h-3.5 w-3.5" aria-hidden="true" />
                    Nova candidatura{seloNovo}
                  </p>
                  <div className="flex items-start gap-2.5">
                    <Avatar pessoa={n.de} />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <strong className="text-forte">{n.de.nome}</strong>
                      <span className="text-[0.84rem] text-texto">{n.de.instrumentos.join(', ')}</span>
                      <span className="text-[0.8rem] text-suave">Candidatura {n.resumo} · {n.titulo} · {tempoRelativo(n.em, Date.now())}</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to={`/perfil/${n.de.id}`}
                      onClick={() => marcarUm(n.id)}
                      className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-fundo px-3 text-[0.85rem] font-bold text-forte no-underline"
                    >
                      Ver perfil
                    </Link>
                    <Link
                      to={`/conversa/${n.contatoId}`}
                      className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl bg-marca px-3 text-[0.85rem] font-bold text-sobre-marca no-underline"
                    >
                      Conversar
                    </Link>
                  </div>
                </li>
              );
            }
            if (n.tipo === 'decisao') {
              const convite = n.evento === 'convite-estou-disponivel';
              const rotulo = convite ? 'Convite para tocar'
                : n.resumo === 'aprovado' ? 'Candidatura aprovada'
                : n.resumo === 'recusado' ? 'Atualização da candidatura'
                : 'Candidatura reaberta';
              const IconeRotulo = convite ? Music : n.resumo === 'aprovado' ? Check : null;
              const texto = convite ? `${n.titulo} viu seu Estou disponível e convidou você. Responda na Conversa.`
                : n.resumo === 'aprovado' ? `${n.titulo} aprovou você para avançar.`
                : n.resumo === 'recusado' ? `${n.titulo} seguiu com outro perfil desta vez.`
                : `${n.titulo} colocou sua candidatura de volta em análise.`;
              return (
                <li key={n.id}>
                  <Link
                    to={`/conversa/${n.contatoId}`}
                    className={`aviso decisao btn-tactil grid gap-2 rounded-xl border bg-superficie p-3.5 text-inherit no-underline ${n.lido ? 'border-borda' : 'border-marca'}`}
                  >
                    <span className={`inline-flex items-center gap-1 text-[0.75rem] font-bold uppercase tracking-wider ${n.resumo === 'recusado' ? 'text-suave' : 'text-ok'}`}>
                      {IconeRotulo && <IconeRotulo className="h-3.5 w-3.5" aria-hidden="true" />}
                      {rotulo}{seloNovo}
                    </span>
                    <span className="flex items-start gap-2.5">
                      <Avatar pessoa={n.de} />
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <strong className="text-forte">{n.titulo}</strong>
                        <span className="text-[0.86rem] text-texto">{texto}</span>
                        <span className="text-[0.78rem] text-suave">{tempoRelativo(n.em, Date.now())}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              );
            }
            if (n.tipo === 'vaga') {
              // Alerta de vaga nova (ticket 13): o texto sai da Vaga como está agora; o resumo guarda o instrumento.
              const instrumento = n.vaga?.instrumento ?? n.resumo;
              const aberta = n.vaga?.aberta ?? false;
              return (
                <li
                  key={n.id}
                  className={`aviso vaga grid gap-2.5 rounded-xl border bg-superficie p-3.5 ${n.lido ? 'border-borda' : 'border-marca'}`}
                >
                  <span className="inline-flex items-center gap-1 text-[0.75rem] font-bold uppercase tracking-wider text-marca-texto">
                    <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                    Vaga nova{seloNovo}
                  </span>
                  <div className="flex items-start gap-2.5">
                    <span className="grid h-10 w-10 flex-none place-items-center rounded-lg bg-marca-tint text-marca-texto">
                      <IconeInstrumento nome={instrumento} className="h-5 w-5" />
                    </span>
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <strong className="text-forte">{n.titulo}</strong>
                      <span className="text-[0.86rem] text-texto">
                        Procura {instrumento}{n.vaga ? ` · ${n.vaga.nivel}` : ''}
                      </span>
                      <span className="inline-flex flex-wrap items-center gap-1 text-[0.78rem] text-suave">
                        {n.regiao && (
                          <>
                            <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                            <span>{n.regiao} ·</span>
                          </>
                        )}
                        <span>{aberta ? tempoRelativo(n.em, Date.now()) : 'Esta Vaga já foi fechada.'}</span>
                      </span>
                    </span>
                  </div>
                  <Link
                    to={`/anuncio/${n.anuncioId}`}
                    onClick={() => marcarUm(n.id)}
                    className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-fundo px-3 text-[0.85rem] font-bold text-forte no-underline"
                  >
                    {aberta ? 'Ver a vaga' : 'Ver a banda'}
                  </Link>
                </li>
              );
            }
            if (n.tipo === 'ensaio') {
              const ens = n.ensaio;
              const serie = daSerie(n);
              const pendente = comPresenca.has(n.id);
              // Lembrete da véspera (ticket 15): vem do app, não de uma pessoa, e leva ao próprio Ensaio.
              const lembrete = n.evento === 'lembrete';
              const enqueteConfirmada = n.evento === 'enquete-confirmada';
              const enquete = n.evento === 'enquete-aberta' || n.evento === 'enquete-cancelada';
              return (
                <li
                  key={n.id}
                  className={`aviso ensaio grid gap-2.5 rounded-xl border bg-superficie p-3.5 ${n.lido && !pendente ? 'border-borda' : 'border-marca'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[0.75rem] font-bold uppercase tracking-wider text-marca-texto">
                      {lembrete || enquete || enqueteConfirmada
                        ? <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        : serie ? <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                        : <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />}
                      {lembrete ? 'Lembrete de ensaio' : enqueteConfirmada ? 'Horário confirmado' : enquete ? 'Enquete de ensaio' : serie ? 'Ensaio toda semana' : 'Ensaio / Tryout'}{seloNovo}
                    </span>
                    {ens && !serie && <SeloPresenca status={ens.meuStatus} compacto />}
                  </div>
                  <div className="flex items-start gap-2.5">
                    {lembrete ? (
                      <span className="grid h-10 w-10 flex-none place-items-center rounded-lg bg-marca-tint text-marca-texto">
                        <CalendarClock className="h-5 w-5" aria-hidden="true" />
                      </span>
                    ) : (
                      <Avatar pessoa={n.de} />
                    )}
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <strong className="text-forte">{n.titulo}</strong>
                      <span className="text-[0.86rem] text-texto">{lembrete || enqueteConfirmada ? n.resumo : `${n.de.nome} ${n.resumo}`}.</span>
                      {ens?.localTexto && (
                        <span className="inline-flex items-center gap-1 text-[0.78rem] text-suave">
                          <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                          {ens.localTexto}
                        </span>
                      )}
                      <span className="text-[0.76rem] text-suave">{tempoRelativo(n.em, Date.now())}</span>
                    </span>
                  </div>
                  {pendente && ens ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={presencaMut.isPending}
                        onClick={() => presencaMut.mutate({ ensaioId: ens.id, status: 'confirmado' })}
                        className="btn-tactil min-h-[44px] rounded-xl bg-marca px-3 text-[0.84rem] font-bold text-sobre-marca"
                      >
                        Confirmar presença
                      </button>
                      <button
                        type="button"
                        disabled={presencaMut.isPending}
                        onClick={() => presencaMut.mutate({ ensaioId: ens.id, status: 'recusado' })}
                        className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.84rem] font-bold text-erro"
                      >
                        Não vou
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Link
                        to={lembrete || serie || enqueteConfirmada ? n.url : '/ensaios'}
                        onClick={() => marcarUm(n.id)}
                        className="btn-tactil flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte no-underline"
                      >
                        {lembrete || enqueteConfirmada ? 'Ver o ensaio' : 'Ver em Ensaios'}
                      </Link>
                      {n.contatoId && (
                        <Link
                          to={`/conversa/${n.contatoId}`}
                          onClick={() => marcarUm(n.id)}
                          className="btn-tactil flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte no-underline"
                        >
                          Abrir conversa
                        </Link>
                      )}
                    </div>
                  )}
                </li>
              );
            }
            return (
              <li key={n.id}>
                <Link
                  to={`/meus-anuncios/${n.anuncioId}`}
                  onClick={() => marcarUm(n.id)}
                  className={`aviso convite btn-tactil grid gap-2 rounded-xl border bg-superficie p-3.5 text-inherit no-underline ${n.lido ? 'border-borda' : 'border-marca'}`}
                >
                  <span className="inline-flex items-center gap-1 text-[0.75rem] font-bold uppercase tracking-wider text-azul">
                    <Music className="h-3.5 w-3.5" aria-hidden="true" />
                    Banda &amp; formação{seloNovo}
                  </span>
                  <span className="flex items-start gap-2.5">
                    <Avatar pessoa={n.de} />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <strong className="text-forte">{n.titulo}</strong>
                      <span className="text-[0.86rem] text-texto">{n.de.nome} {n.resumo}.</span>
                      <span className="text-[0.78rem] text-suave">{tempoRelativo(n.em, Date.now())}</span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EstadoVazio titulo="Nenhum aviso ainda" texto="Novas candidaturas, aprovações e convites aparecem aqui." />
      )}
    </div>
  );
}
