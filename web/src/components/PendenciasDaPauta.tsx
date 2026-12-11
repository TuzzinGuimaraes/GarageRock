// Pendências na Pauta (ticket 16): o próximo Ensaio da Banda mostra os itens não concluídos do último, e um toque traz
// cada um para a Pauta nova.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CornerDownRight } from 'lucide-react';
import type { Ensaio } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { formatarDiaDaSemana } from '@shared/tempo';

export function PendenciasDaPauta({ ensaio }: { ensaio: Ensaio }) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const trazerMut = useMutation({
    mutationFn: (notaId: number) => api.post(`/api/ensaios/${ensaio.id}/pendencias`, { notaId }),
    onSuccess: () => {
      avisar('Item trazido para esta Pauta.');
      qc.invalidateQueries({ queryKey: qk.ensaios });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const p = ensaio.pendencias;
  if (!p || !ensaio.podeGerir) return null;
  return (
    <section aria-label="Pendências do último ensaio" className="grid gap-1.5 rounded-xl border border-dashed border-borda bg-fundo p-2.5">
      <p className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">
        Ficou do último ensaio ({formatarDiaDaSemana(p.ensaio.dataInicio)})
      </p>
      <ul className="grid gap-1">
        {p.itens.map(item => (
          <li key={item.id} className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[0.82rem] text-texto">{item.texto}</span>
            <button
              type="button"
              disabled={trazerMut.isPending}
              onClick={() => trazerMut.mutate(item.id)}
              aria-label={`Trazer para esta Pauta: ${item.texto}`}
              className="btn-tactil inline-flex min-h-[44px] flex-none items-center gap-1 rounded-lg border border-borda bg-superficie px-2.5 text-[0.76rem] font-bold text-marca-texto disabled:opacity-50"
            >
              <CornerDownRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Trazer para esta Pauta</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
