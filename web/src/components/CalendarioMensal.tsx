// Calendário mensal dos Ensaios: marca os dias com Ensaio e devolve o dia escolhido. `grande` é a versão do desktop.
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Ensaio } from '@shared/tipos';
import {
  chaveDeData, chaveDoDia, deslocarMes, diaDaSemanaDoPrimeiro, diasNoMes, nomeDoMes, partesDoInstante
} from '@shared/tempo';

const DIAS_SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

type Props = {
  ensaios: Ensaio[];
  diaSelecionado: string;
  aoEscolherDia: (chave: string) => void;
  agoraMs: number;
  grande?: boolean;
};

export function CalendarioMensal({ ensaios, diaSelecionado, aoEscolherDia, agoraMs, grande = false }: Props) {
  const [mesVisao, setMesVisao] = useState(() => {
    const { ano, mes } = partesDoInstante(agoraMs);
    return { ano, mes };
  });

  const eventosPorDia = useMemo(() => {
    const mapa = new Map<string, Ensaio[]>();
    for (const e of ensaios) {
      const k = chaveDoDia(e.dataInicio);
      mapa.set(k, [...(mapa.get(k) || []), e]);
    }
    return mapa;
  }, [ensaios]);

  const offsetInicio = diaDaSemanaDoPrimeiro(mesVisao.ano, mesVisao.mes);
  const totalDias = diasNoMes(mesVisao.ano, mesVisao.mes);
  const chaveHoje = chaveDoDia(agoraMs);
  const mudarMes = (delta: number) => setMesVisao(deslocarMes(mesVisao.ano, mesVisao.mes, delta));

  return (
    <section aria-label="Calendário de ensaios" className={`grid rounded-2xl border border-borda bg-superficie ${grande ? 'gap-3 p-5' : 'gap-2.5 p-3.5'}`}>
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label="Mês anterior"
          onClick={() => mudarMes(-1)}
          className="btn-tactil grid h-[44px] w-[44px] place-items-center rounded-lg border border-borda bg-fundo text-forte"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <h2 className={`font-bold text-forte ${grande ? 'text-[1.1rem]' : 'text-[0.94rem]'}`}>
          {nomeDoMes(mesVisao.mes)} {mesVisao.ano}
        </h2>
        <button
          type="button"
          aria-label="Próximo mês"
          onClick={() => mudarMes(1)}
          className="btn-tactil grid h-[44px] w-[44px] place-items-center rounded-lg border border-borda bg-fundo text-forte"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className={`grid grid-cols-7 text-center ${grande ? 'gap-1.5' : 'gap-1'}`}>
        {DIAS_SEMANA.map((d, i) => (
          <span key={i} className="pb-1 text-[0.75rem] font-bold text-suave">{d}</span>
        ))}
        {Array.from({ length: offsetInicio }).map((_, i) => (
          <span key={`v-${i}`} />
        ))}
        {Array.from({ length: totalDias }).map((_, idx) => {
          const dia = idx + 1;
          const k = chaveDeData(mesVisao.ano, mesVisao.mes, dia);
          const evs = eventosPorDia.get(k) || [];
          const ehHoje = k === chaveHoje;
          const sel = k === diaSelecionado;
          return (
            <button
              key={k}
              type="button"
              onClick={() => aoEscolherDia(k)}
              aria-pressed={sel}
              aria-label={`Dia ${dia}${evs.length ? `, ${evs.length} ensaio${evs.length > 1 ? 's' : ''}` : ''}`}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border text-[0.8rem] font-semibold transition-colors ${grande ? 'h-14' : 'h-[44px]'} ${
                sel
                  ? 'border-marca bg-marca text-sobre-marca'
                  : ehHoje
                  ? 'border-borda bg-alta text-forte'
                  : 'border-transparent text-texto hover:bg-alta/60'
              }`}
            >
              <span aria-hidden="true">{dia}</span>
              <span aria-hidden="true" className="flex h-1.5 gap-0.5">
                {evs.slice(0, 3).map(ev => {
                  const passado = ev.dataInicio + ev.duracaoMin * 60_000 < agoraMs;
                  const cor = sel ? 'bg-sobre-marca' : passado ? 'bg-ok' : ev.meuStatus === 'pendente' ? 'bg-aviso' : 'bg-marca-texto';
                  return <span key={ev.id} className={`h-1.5 w-1.5 rounded-full ${cor}`} />;
                })}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
