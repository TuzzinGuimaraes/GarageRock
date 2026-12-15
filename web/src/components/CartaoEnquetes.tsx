// Enquetes de ensaio abertas ("Horários em votação"): exibido no topo de Próximos em EnsaiosPage.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CalendarClock, Check, Clock, MapPin, Users, X } from 'lucide-react';
import type { EnqueteEnsaio, VotoEnquete } from '@shared/tipos';
import { formatarDataHora, formatarDuracao } from '@shared/tempo';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { FolhaConfirmar } from './Folha.tsx';

export function CartaoEnquetes() {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [cancelarAlvo, setCancelarAlvo] = useState<EnqueteEnsaio | null>(null);
  const [mostrarExtras, setMostrarExtras] = useState(false);

  const enquetesQuery = useQuery({
    queryKey: qk.enquetes,
    queryFn: () => api.get<EnqueteEnsaio[]>('/api/ensaios/enquetes'),
    staleTime: 10_000
  });

  const votarMut = useMutation({
    mutationFn: ({ enqueteId, opcaoId, voto }: { enqueteId: number; opcaoId: number; voto: VotoEnquete }) =>
      api.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId, voto }),
    onSuccess: (_d, { voto }) => {
      avisar(voto === 'posso' ? 'Voto registrado: Posso.' : 'Voto registrado: Não posso.');
      qc.invalidateQueries({ queryKey: qk.enquetes });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const confirmarMut = useMutation({
    mutationFn: ({ enqueteId, opcaoId }: { enqueteId: number; opcaoId: number }) =>
      api.post<{ ensaioId: number }>(`/api/ensaios/enquetes/${enqueteId}/confirmar`, { opcaoId }),
    onSuccess: () => {
      avisar('Horário confirmado! O ensaio já está em Próximos.');
      qc.invalidateQueries({ queryKey: qk.enquetes });
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
      qc.invalidateQueries({ queryKey: qk.avisos });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const cancelarMut = useMutation({
    mutationFn: (enqueteId: number) => api.del(`/api/ensaios/enquetes/${enqueteId}`),
    onSuccess: () => {
      setCancelarAlvo(null);
      avisar('Enquete cancelada. Os participantes foram avisados.');
      qc.invalidateQueries({ queryKey: qk.enquetes });
      qc.invalidateQueries({ queryKey: qk.avisos });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const lista = enquetesQuery.data || [];
  if (!lista.length) return null;
  const visiveis = mostrarExtras ? lista : lista.slice(0, 1);
  const extras = lista.length - visiveis.length;

  return (
    <section aria-label="Horários em votação" className="grid gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-[0.78rem] font-bold uppercase tracking-wider text-marca-texto">
          <CalendarClock className="h-4 w-4 flex-none" aria-hidden="true" />
          <span>Horários em votação ({lista.length})</span>
        </h2>
      </div>

      <ul className="grid gap-3">
        {visiveis.map(enq => {
          const maxPosso = Math.max(0, ...enq.opcoes.map(o => o.posso));
          return (
            <li key={enq.id}>
              <article className="grid gap-3 rounded-2xl border border-marca/40 bg-superficie p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-marca-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-marca-texto">
                    {enq.banda.titulo}{enq.ehTryout ? ' · Tryout' : ''}
                  </span>
                  <span className="text-[0.75rem] font-semibold text-suave">
                    Por {enq.criadorNome}
                  </span>
                </div>

                <div className="grid gap-1">
                  <h3 className="text-[1.02rem] font-bold leading-snug text-forte">{enq.titulo}</h3>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[0.8rem] text-suave">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                      {formatarDuracao(enq.duracaoMin)}
                    </span>
                    {enq.localTexto && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                        {enq.localTexto}
                      </span>
                    )}
                    {enq.candidatos.length > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                        Candidatos: {enq.candidatos.map(c => c.nome).join(', ')}
                      </span>
                    )}
                  </div>
                  {enq.observacoes && (
                    <p className="text-[0.82rem] text-texto">{enq.observacoes}</p>
                  )}
                </div>

                <ul className="grid gap-2" aria-label={`Opções de ${enq.titulo}`}>
                  {enq.opcoes.map(op => {
                    const nomesPodem = op.votos.filter(v => v.voto === 'posso').map(v => v.nome);
                    const nomesNao = op.votos.filter(v => v.voto === 'nao_posso').map(v => v.nome);
                    const liderando = maxPosso > 0 && op.posso === maxPosso;
                    return (
                      <li
                        key={op.id}
                        className={`grid gap-2 rounded-xl border p-3 ${
                          liderando ? 'border-ok/40 bg-fundo' : 'border-borda bg-fundo'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-[0.9rem] text-forte">
                            {formatarDataHora(op.dataInicio)}
                          </strong>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${
                              liderando ? 'bg-ok-tint text-ok' : 'bg-alta text-texto'
                            }`}
                          >
                            {op.posso === 1 ? '1 pode' : `${op.posso} podem`}
                          </span>
                        </div>

                        {(nomesPodem.length > 0 || nomesNao.length > 0) && (
                          <div className="grid gap-0.5 text-[0.78rem] text-suave">
                            {nomesPodem.length > 0 && (
                              <span>Podem: <strong className="font-semibold text-texto">{nomesPodem.join(', ')}</strong></span>
                            )}
                            {nomesNao.length > 0 && (
                              <span>Não podem: {nomesNao.join(', ')}</span>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            aria-pressed={op.meuVoto === 'posso'}
                            disabled={votarMut.isPending}
                            onClick={() => votarMut.mutate({ enqueteId: enq.id, opcaoId: op.id, voto: 'posso' })}
                            className={`btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-[0.82rem] font-bold ${
                              op.meuVoto === 'posso'
                                ? 'border-ok bg-ok-tint text-ok'
                                : 'border-borda bg-superficie text-forte'
                            }`}
                          >
                            <Check className="h-4 w-4 flex-none" aria-hidden="true" />
                            <span>Posso</span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={op.meuVoto === 'nao_posso'}
                            disabled={votarMut.isPending}
                            onClick={() => votarMut.mutate({ enqueteId: enq.id, opcaoId: op.id, voto: 'nao_posso' })}
                            className={`btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-[0.82rem] font-bold ${
                              op.meuVoto === 'nao_posso'
                                ? 'border-erro bg-erro-tint text-erro'
                                : 'border-borda bg-superficie text-suave'
                            }`}
                          >
                            <X className="h-4 w-4 flex-none" aria-hidden="true" />
                            <span>Não posso</span>
                          </button>
                        </div>

                        {enq.podeEncerrar && (
                          <button
                            type="button"
                            disabled={confirmarMut.isPending}
                            onClick={() => confirmarMut.mutate({ enqueteId: enq.id, opcaoId: op.id })}
                            className={`btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-[0.84rem] font-bold disabled:opacity-50 ${
                              liderando
                                ? 'bg-marca text-sobre-marca'
                                : 'border border-marca bg-marca-tint text-marca-texto'
                            }`}
                          >
                            <CalendarCheck className="h-4 w-4 flex-none" aria-hidden="true" />
                            <span>Confirmar este horário</span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>

                {enq.podeEncerrar && (
                  <div className="flex justify-end border-t border-borda pt-2">
                    <button
                      type="button"
                      onClick={() => setCancelarAlvo(enq)}
                      className="btn-tactil min-h-[44px] rounded-xl px-3 text-[0.82rem] font-bold text-erro"
                    >
                      Cancelar enquete
                    </button>
                  </div>
                )}
              </article>
            </li>
          );
        })}
      </ul>

      {lista.length > 1 && (
        <button
          type="button"
          aria-expanded={mostrarExtras}
          onClick={() => setMostrarExtras(v => !v)}
          className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-superficie px-3.5 text-[0.84rem] font-bold text-forte hover:bg-alta"
        >
          {mostrarExtras
            ? 'Ocultar enquetes extras'
            : `+ ${extras} ${extras === 1 ? 'enquete' : 'enquetes'} em votação`}
        </button>
      )}

      {cancelarAlvo && (
        <FolhaConfirmar
          titulo={`Cancelar enquete "${cancelarAlvo.titulo}"?`}
          mensagem="A votação será encerrada sem marcar ensaio e os participantes receberão um aviso."
          textoConfirmar="Cancelar enquete"
          perigo
          carregando={cancelarMut.isPending}
          aoConfirmar={() => cancelarMut.mutate(cancelarAlvo.id)}
          aoCancelar={() => setCancelarAlvo(null)}
        />
      )}
    </section>
  );
}
