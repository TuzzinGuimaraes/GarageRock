// Moderação (restrita no servidor): fila de denúncias com diálogos em folha acessível.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DenunciaAdmin } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { tempo } from '../lib/formato.ts';
import { FolhaConfirmar, FolhaPedirTexto } from '../components/Folha.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

export function AdminPage() {
  const { usuario } = useSessao();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const estado = params.get('estado') === 'resolvida' ? 'resolvida' : 'aberta';

  const [removerAlvo, setRemoverAlvo] = useState<number | null>(null);
  const [suspenderAlvo, setSuspenderAlvo] = useState<{ id: number; nome: string } | null>(null);
  const [resolverAlvo, setResolverAlvo] = useState<number | null>(null);

  const filaQuery = useQuery({
    queryKey: qk.adminDenuncias(estado),
    queryFn: () => api.get<DenunciaAdmin[]>('/api/admin/denuncias?estado=' + estado),
    enabled: usuario?.papel === 'admin'
  });

  if (usuario?.papel !== 'admin') {
    return (
      <div className="grid gap-2 pt-4">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold">Moderação</h1>
        <p>Área restrita.</p>
      </div>
    );
  }

  const executar = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      avisar(msg);
      qc.invalidateQueries({ queryKey: ['admin-denuncias'] });
    } catch (e) { avisar(erroDe(e), true); }
  };

  const fila = filaQuery.data || [];

  return (
    <div className="grid gap-3">
      <div className="grid justify-items-start gap-1 pb-1 pt-4">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Moderação</h1>
      </div>

      <div role="group" aria-label="Fila" className="grid grid-cols-2 overflow-hidden rounded-[10px] border-2 border-tinta">
        <Link
          to="/admin"
          aria-current={estado === 'aberta' ? 'page' : undefined}
          className={`flex min-h-11 items-center justify-center font-bold no-underline ${estado === 'aberta' ? 'bg-tinta text-papel' : 'bg-cartao text-tinta'}`}
        >
          Abertas
        </Link>
        <Link
          to="/admin?estado=resolvida"
          aria-current={estado === 'resolvida' ? 'page' : undefined}
          className={`flex min-h-11 items-center justify-center border-l-2 border-tinta font-bold no-underline ${estado === 'resolvida' ? 'bg-tinta text-papel' : 'bg-cartao text-tinta'}`}
        >
          Resolvidas
        </Link>
      </div>

      <h2 className="mt-2 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">
        {estado === 'aberta' ? `Denúncias abertas · ${fila.length}` : 'Denúncias resolvidas'}
      </h2>
      <p className="text-[0.92rem] text-suave">Análise manual: uma denúncia isolada não pune ninguém automaticamente.</p>

      {filaQuery.isLoading ? (
        <SkeletonLista n={2} />
      ) : fila.length > 0 ? (
        <ul className="grid gap-2.5">
          {fila.map(d => (
            <li key={d.id} className="grid gap-2.5 rounded-[10px] border border-borda bg-cartao p-3.5">
              <p className="text-[0.75rem] font-black uppercase tracking-[0.12em] text-acento">{d.alvoTipo} · {d.motivo}</p>
              <p className="text-[0.9rem] text-suave">Por {d.denunciante} · {tempo(d.criadaEm)}</p>
              {d.detalhe && <p className="whitespace-pre-wrap break-words">“{d.detalhe}”</p>}
              <RegistroDenuncia d={d} />
              {d.alvoUsuario && (
                <p className="text-[0.9rem] text-suave">
                  Conta: {d.alvoUsuario.nome}{d.alvoUsuario.suspenso ? ' (suspensa)' : ''} · outras denúncias: {d.outrasDenuncias}
                </p>
              )}
              {estado === 'aberta' ? (
                <div className="flex flex-wrap items-center gap-2">
                  {d.alvoTipo === 'anuncio' && !d.anuncioRemovido && (
                    <button type="button" onClick={() => setRemoverAlvo(d.alvoId)} className="btn-tactil min-h-11 rounded-[10px] border-2 border-acento bg-cartao px-3.5 font-extrabold text-acento">
                      Remover anúncio
                    </button>
                  )}
                  {d.alvoUsuario && !d.alvoUsuario.suspenso && (
                    <button type="button" onClick={() => setSuspenderAlvo(d.alvoUsuario)} className="btn-tactil min-h-11 rounded-[10px] border-2 border-acento bg-cartao px-3.5 font-extrabold text-acento">
                      Suspender conta
                    </button>
                  )}
                  {d.alvoUsuario?.suspenso && (
                    <button type="button" onClick={() => executar(() => api.post(`/api/admin/usuarios/${d.alvoUsuario!.id}/reativar`), 'Conta reativada.')} className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3.5 font-extrabold text-tinta">
                      Reativar conta
                    </button>
                  )}
                  <button type="button" onClick={() => setResolverAlvo(d.id)} className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3.5 font-extrabold text-tinta">
                    Resolver
                  </button>
                </div>
              ) : (
                <p className="text-[0.9rem] text-suave">Resolução: {d.resolucao}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="my-2 text-suave">Nada na fila.</p>
      )}

      {removerAlvo !== null && (
        <FolhaConfirmar
          titulo="Remover anúncio?"
          mensagem="O anúncio sai do mural definitivamente."
          textoConfirmar="Remover anúncio"
          perigo
          aoConfirmar={async () => { const id = removerAlvo; setRemoverAlvo(null); await executar(() => api.post(`/api/admin/anuncios/${id}/remover`), 'Anúncio removido.'); }}
          aoCancelar={() => setRemoverAlvo(null)}
        />
      )}
      {suspenderAlvo && (
        <FolhaConfirmar
          titulo={`Suspender ${suspenderAlvo.nome}?`}
          mensagem="As sessões serão encerradas e os anúncios saem do mural."
          textoConfirmar="Suspender conta"
          perigo
          aoConfirmar={async () => { const u = suspenderAlvo; setSuspenderAlvo(null); await executar(() => api.post(`/api/admin/usuarios/${u.id}/suspender`), 'Conta suspensa.'); }}
          aoCancelar={() => setSuspenderAlvo(null)}
        />
      )}
      {resolverAlvo !== null && (
        <FolhaPedirTexto
          titulo="Resolver denúncia"
          rotulo="Resolução (o que foi decidido)"
          inicial="Analisada"
          textoConfirmar="Marcar como resolvida"
          aoConfirmar={async texto => { const id = resolverAlvo; setResolverAlvo(null); await executar(() => api.post(`/api/admin/denuncias/${id}/resolver`, { resolucao: texto }), 'Denúncia resolvida.'); }}
          aoCancelar={() => setResolverAlvo(null)}
        />
      )}
    </div>
  );
}

function RegistroDenuncia({ d }: { d: DenunciaAdmin }) {
  const r = d.registro as Record<string, unknown>;
  if (d.alvoTipo === 'mensagem') {
    const remetente = r.remetente as { nome: string };
    const mensagem = r.mensagem as { texto: string };
    const contexto = (r.contexto || []) as { remetente: string; texto: string }[];
    return (
      <div className="grid gap-2">
        <p><strong>Mensagem de {remetente.nome}</strong> · anúncio “{String(r.anuncio)}”</p>
        <p className="whitespace-pre-wrap break-words rounded-[10px] border border-borda bg-papel/50 p-3">{mensagem.texto}</p>
        {contexto.length > 0 ? (
          <>
            <p className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Contexto anexado por quem denunciou</p>
            <ul className="grid gap-1">
              {contexto.map((m, i) => <li key={i} className="whitespace-pre-wrap break-words text-[0.9rem]">{m.remetente}: {m.texto}</li>)}
            </ul>
          </>
        ) : <p className="text-[0.9rem] text-suave">Sem contexto anexado.</p>}
      </div>
    );
  }
  if (d.alvoTipo === 'anuncio') {
    const autor = r.autor as { nome: string };
    return (
      <div className="grid gap-1">
        <p><strong>{String(r.titulo)}</strong> · por {autor.nome}</p>
        <p className="whitespace-pre-wrap break-words text-[0.9rem]">{String(r.descricao)}</p>
      </div>
    );
  }
  const insts = (r.instrumentos || []) as string[];
  return (
    <div className="grid gap-1">
      <p><strong>Perfil: {String(r.nome)}</strong> · {insts.join(', ')}</p>
      {Boolean(r.descricao) && <p className="whitespace-pre-wrap break-words text-[0.9rem]">{String(r.descricao)}</p>}
      {Boolean(r.experiencia) && <p className="whitespace-pre-wrap break-words text-[0.9rem]">{String(r.experiencia)}</p>}
    </div>
  );
}
