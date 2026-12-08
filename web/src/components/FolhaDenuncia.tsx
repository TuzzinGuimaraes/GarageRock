import { useState } from 'react';
import { MOTIVOS_DENUNCIA } from '@shared/catalogo';
import { api, erroDe } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Folha } from './Folha.tsx';

export interface AlvoDenuncia {
  alvoTipo: 'perfil' | 'anuncio' | 'mensagem';
  alvoId: number;
  rotulo: string;
  mensagensDeContexto?: { id: number; texto: string; autor: string }[];
}

export function FolhaDenuncia({ alvo, aoFechar }: { alvo: AlvoDenuncia; aoFechar: () => void }) {
  const { avisar } = useAppUi();
  const [motivo, setMotivo] = useState('');
  const [detalhe, setDetalhe] = useState('');
  const [contexto, setContexto] = useState<number[]>([]);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const toggleCtx = (id: number) =>
    setContexto(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  return (
    <Folha titulo="Denunciar" aoFechar={aoFechar}>
      <form
        className="grid gap-3"
        onSubmit={async e => {
          e.preventDefault();
          setErro('');
          setEnviando(true);
          try {
            await api.post('/api/denuncias', {
              alvoTipo: alvo.alvoTipo,
              alvoId: alvo.alvoId,
              motivo,
              detalhe,
              contexto
            });
            aoFechar();
            avisar('Denúncia enviada. A moderação vai analisar manualmente.');
          } catch (ex) {
            setErro(erroDe(ex));
            setEnviando(false);
          }
        }}
      >
        <p className="text-[0.92rem] text-suave">{alvo.rotulo}</p>
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 font-extrabold">Motivo</legend>
          {Object.entries(MOTIVOS_DENUNCIA).map(([k, t]) => (
            <label key={k} className="flex min-h-12 items-center gap-3 rounded-[10px] border border-borda bg-cartao px-3 py-1.5">
              <input
                type="radio"
                name="motivo"
                value={k}
                required
                checked={motivo === k}
                onChange={() => setMotivo(k)}
                className="h-[22px] w-[22px] flex-none accent-acento"
              />
              <span>{t}</span>
            </label>
          ))}
        </fieldset>

        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Detalhes (opcional)</span>
          <textarea
            rows={3}
            maxLength={1000}
            value={detalhe}
            onChange={e => setDetalhe(e.target.value)}
            className="w-full rounded-[10px] border border-[#8b8170] bg-cartao p-2.5"
          />
        </label>

        {alvo.mensagensDeContexto && alvo.mensagensDeContexto.length > 0 && (
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-extrabold">Anexar outras mensagens como contexto (opcional)</legend>
            <p className="text-[0.9rem] text-suave">A moderação vê só a mensagem denunciada e o que você marcar aqui.</p>
            {alvo.mensagensDeContexto.map(m => (
              <label key={m.id} className="flex min-h-12 items-center gap-3 rounded-[10px] border border-borda bg-cartao px-3 py-1.5">
                <input
                  type="checkbox"
                  checked={contexto.includes(m.id)}
                  onChange={() => toggleCtx(m.id)}
                  className="h-[22px] w-[22px] flex-none accent-acento"
                />
                <span className="whitespace-pre-wrap break-words text-sm">{m.autor}: {m.texto}</span>
              </label>
            ))}
          </fieldset>
        )}

        {erro && <p role="alert" className="font-bold text-[#8a1c1c]">{erro}</p>}

        <button
          type="submit"
          disabled={enviando}
          className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white disabled:bg-[#c9bfb0] disabled:text-[#3a3a3a]"
        >
          Enviar denúncia
        </button>
        <button
          type="button"
          onClick={aoFechar}
          className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
        >
          Cancelar
        </button>
      </form>
    </Folha>
  );
}
