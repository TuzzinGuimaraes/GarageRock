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
        <p className="text-[0.9rem] text-suave">{alvo.rotulo}</p>
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-[0.8rem] font-bold uppercase tracking-wider text-suave">Motivo</legend>
          {Object.entries(MOTIVOS_DENUNCIA).map(([k, t]) => (
            <label key={k} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-borda bg-fundo px-3 py-2 text-forte">
              <input
                type="radio"
                name="motivo"
                value={k}
                required
                checked={motivo === k}
                onChange={() => setMotivo(k)}
                className="h-5 w-5 flex-none accent-marca"
              />
              <span>{t}</span>
            </label>
          ))}
        </fieldset>

        <label className="grid gap-1.5">
          <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Detalhes (opcional)</span>
          <textarea
            rows={3}
            maxLength={1000}
            value={detalhe}
            onChange={e => setDetalhe(e.target.value)}
            className="w-full rounded-xl border border-borda bg-fundo p-2.5 text-forte"
          />
        </label>

        {alvo.mensagensDeContexto && alvo.mensagensDeContexto.length > 0 && (
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-[0.8rem] font-bold uppercase tracking-wider text-suave">Anexar outras mensagens como contexto (opcional)</legend>
            <p className="text-[0.85rem] text-suave">A moderação vê só a mensagem denunciada e o que você marcar aqui.</p>
            {alvo.mensagensDeContexto.map(m => (
              <label key={m.id} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-borda bg-fundo px-3 py-2">
                <input
                  type="checkbox"
                  checked={contexto.includes(m.id)}
                  onChange={() => toggleCtx(m.id)}
                  className="h-5 w-5 flex-none accent-marca"
                />
                <span className="whitespace-pre-wrap break-words text-sm text-texto">{m.autor}: {m.texto}</span>
              </label>
            ))}
          </fieldset>
        )}

        {erro && <p role="alert" className="text-[0.88rem] font-semibold text-erro">{erro}</p>}

        <button
          type="submit"
          disabled={enviando}
          className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50"
        >
          Enviar denúncia
        </button>
        <button
          type="button"
          onClick={aoFechar}
          className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte"
        >
          Cancelar
        </button>
      </form>
    </Folha>
  );
}
