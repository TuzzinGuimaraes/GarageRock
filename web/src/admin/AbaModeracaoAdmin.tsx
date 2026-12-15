// Aba Moderação do /admin: fila de denúncias (Abertas / Resolvidas) preservada intacta.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DenunciaAdmin } from '@shared/tipos';
import { tempoRelativo } from '@shared/tempo';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { FolhaConfirmar, FolhaPedirTexto } from '../components/Folha.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';
import { ErroAdmin } from './ErroAdmin.tsx';

export function AbaModeracaoAdmin() {
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const estado = params.get('estado') === 'resolvida' ? 'resolvida' : 'aberta';

  const [removerAlvo, setRemoverAlvo] = useState<number | null>(null);
  const [suspenderAlvo, setSuspenderAlvo] = useState<{ id: number; nome: string } | null>(null);
  const [resolverAlvo, setResolverAlvo] = useState<number | null>(null);
  const [executando, setExecutando] = useState(false);

  const filaQuery = useQuery({
    queryKey: qk.adminDenuncias(estado),
    queryFn: () => api.get<DenunciaAdmin[]>('/api/admin/denuncias?estado=' + estado)
  });

  const executar = async (fn: () => Promise<unknown>, msg: string) => {
    setExecutando(true);
    try {
      await fn();
      avisar(msg);
      qc.invalidateQueries({ queryKey: ['admin-denuncias'] });
      qc.invalidateQueries({ queryKey: ['admin-visao-geral'] });
    } catch (e) {
      avisar(erroDe(e), true);
    } finally {
      setExecutando(false);
    }
  };

  const fila = filaQuery.data || [];

  return (
    <div className="grid gap-4">
      <div role="group" aria-label="Fila de denúncias" className="grid max-w-[360px] grid-cols-2 gap-1 rounded-xl bg-alta p-1">
        <Link
          to="/admin?aba=moderacao"
          aria-current={estado === 'aberta' ? 'page' : undefined}
          className={`flex min-h-[44px] items-center justify-center rounded-lg text-[0.84rem] font-bold no-underline ${
            estado === 'aberta' ? 'bg-superficie text-forte shadow-sm' : 'text-suave'
          }`}
        >
          Abertas
        </Link>
        <Link
          to="/admin?aba=moderacao&estado=resolvida"
          aria-current={estado === 'resolvida' ? 'page' : undefined}
          className={`flex min-h-[44px] items-center justify-center rounded-lg text-[0.84rem] font-bold no-underline ${
            estado === 'resolvida' ? 'bg-superficie text-forte shadow-sm' : 'text-suave'
          }`}
        >
          Resolvidas
        </Link>
      </div>

      <div>
        <h2 className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">
          {estado === 'aberta' ? `Denúncias abertas · ${fila.length}` : 'Denúncias resolvidas'}
        </h2>
        <p className="mt-0.5 text-[0.84rem] text-suave">Análise manual: uma denúncia isolada não pune ninguém automaticamente.</p>
      </div>

      {filaQuery.isLoading ? (
        <div role="status">
          <span className="sr-only">Carregando denúncias...</span>
          <SkeletonLista n={2} />
        </div>
      ) : filaQuery.isError ? (
        <ErroAdmin erro={filaQuery.error} aoTentar={() => void filaQuery.refetch()} />
      ) : fila.length > 0 ? (
        <ul className="grid gap-2.5">
          {fila.map(d => (
            <li key={d.id} className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-4">
              <p className="text-[0.75rem] font-bold uppercase tracking-wider text-erro">{d.alvoTipo} · {d.motivo}</p>
              <p className="text-[0.82rem] text-suave">Por {d.denunciante} · {tempoRelativo(d.criadaEm, Date.now())}</p>
              {d.detalhe && <p className="whitespace-pre-wrap break-words text-forte">“{d.detalhe}”</p>}
              <RegistroDenuncia d={d} />
              {d.alvoUsuario && (
                <p className="text-[0.82rem] text-suave">
                  Conta: {d.alvoUsuario.nome}{d.alvoUsuario.suspenso ? ' (suspensa)' : ''} · outras denúncias: {d.outrasDenuncias}
                </p>
              )}
              {estado === 'aberta' ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {d.alvoTipo === 'anuncio' && !d.anuncioRemovido && (
                    <button
                      type="button"
                      disabled={executando}
                      onClick={() => setRemoverAlvo(d.alvoId)}
                      className="btn-tactil min-h-[44px] rounded-xl border border-erro/40 bg-superficie px-3 text-[0.82rem] font-bold text-erro hover:bg-alta disabled:opacity-50"
                    >
                      Remover anúncio
                    </button>
                  )}
                  {d.alvoUsuario && !d.alvoUsuario.suspenso && (
                    <button
                      type="button"
                      disabled={executando}
                      onClick={() => setSuspenderAlvo(d.alvoUsuario)}
                      className="btn-tactil min-h-[44px] rounded-xl border border-erro/40 bg-superficie px-3 text-[0.82rem] font-bold text-erro hover:bg-alta disabled:opacity-50"
                    >
                      Suspender conta
                    </button>
                  )}
                  {d.alvoUsuario?.suspenso && (
                    <button
                      type="button"
                      disabled={executando}
                      onClick={() => void executar(() => api.post(`/api/admin/usuarios/${d.alvoUsuario!.id}/reativar`), 'Conta reativada.')}
                      className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte disabled:opacity-50"
                    >
                      Reativar conta
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={executando}
                    onClick={() => setResolverAlvo(d.id)}
                    className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte disabled:opacity-50"
                  >
                    Resolver
                  </button>
                </div>
              ) : (
                <p className="text-[0.84rem] text-suave">Resolução: {d.resolucao}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-borda bg-superficie p-4 text-suave">Nada na fila.</p>
      )}

      {removerAlvo !== null && (
        <FolhaConfirmar
          titulo="Remover anúncio?"
          mensagem="O anúncio sai do mural definitivamente."
          textoConfirmar={executando ? 'Removendo...' : 'Remover anúncio'}
          perigo
          carregando={executando}
          aoConfirmar={async () => { const id = removerAlvo; setRemoverAlvo(null); await executar(() => api.post(`/api/admin/anuncios/${id}/remover`), 'Anúncio removido.'); }}
          aoCancelar={() => setRemoverAlvo(null)}
        />
      )}
      {suspenderAlvo && (
        <FolhaConfirmar
          titulo={`Suspender ${suspenderAlvo.nome}?`}
          mensagem="As sessões serão encerradas e os anúncios saem do mural."
          textoConfirmar={executando ? 'Suspendendo...' : 'Suspender conta'}
          perigo
          carregando={executando}
          aoConfirmar={async () => { const u = suspenderAlvo; setSuspenderAlvo(null); await executar(() => api.post(`/api/admin/usuarios/${u.id}/suspender`), 'Conta suspensa.'); }}
          aoCancelar={() => setSuspenderAlvo(null)}
        />
      )}
      {resolverAlvo !== null && (
        <FolhaPedirTexto
          titulo="Resolver denúncia"
          rotulo="Resolução (o que foi decidido)"
          inicial="Analisada"
          textoConfirmar={executando ? 'Salvando...' : 'Marcar como resolvida'}
          carregando={executando}
          aoConfirmar={async texto => { const id = resolverAlvo; setResolverAlvo(null); await executar(() => api.post(`/api/admin/denuncias/${id}/resolver`, { resolucao: texto }), 'Denúncia resolvida.'); }}
          aoCancelar={() => setResolverAlvo(null)}
        />
      )}
    </div>
  );
}

function RegistroDenuncia({ d }: { d: DenunciaAdmin }) {
  const r = d.registro;
  if (d.alvoTipo === 'mensagem') {
    const remetente = r.remetente as { nome: string };
    const mensagem = r.mensagem as { texto: string };
    const contexto = (r.contexto || []) as { remetente: string; texto: string }[];
    return (
      <div className="grid gap-2">
        <p className="text-[0.88rem]"><strong className="text-forte">Mensagem de {remetente.nome}</strong> · anúncio “{String(r.anuncio)}”</p>
        <p className="whitespace-pre-wrap break-words rounded-xl border border-borda bg-fundo p-3 text-[0.88rem] text-forte">{mensagem.texto}</p>
        {contexto.length > 0 ? (
          <>
            <p className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Contexto anexado</p>
            <ul className="grid gap-1">
              {contexto.map((m, i) => <li key={i} className="whitespace-pre-wrap break-words text-[0.84rem] text-texto">{m.remetente}: {m.texto}</li>)}
            </ul>
          </>
        ) : <p className="text-[0.82rem] text-suave">Sem contexto anexado.</p>}
      </div>
    );
  }
  if (d.alvoTipo === 'anuncio') {
    const autor = r.autor as { nome: string };
    return (
      <div className="grid gap-1">
        <p className="text-[0.88rem]"><strong className="text-forte">{String(r.titulo)}</strong> · por {autor.nome}</p>
        <p className="whitespace-pre-wrap break-words text-[0.84rem] text-suave">{String(r.descricao)}</p>
      </div>
    );
  }
  const insts = (r.instrumentos || []) as string[];
  return (
    <div className="grid gap-1">
      <p className="text-[0.88rem]"><strong className="text-forte">Perfil: {String(r.nome)}</strong> · {insts.join(', ')}</p>
      {Boolean(r.descricao) && <p className="whitespace-pre-wrap break-words text-[0.84rem] text-suave">{String(r.descricao)}</p>}
      {Boolean(r.experiencia) && <p className="whitespace-pre-wrap break-words text-[0.84rem] text-suave">{String(r.experiencia)}</p>}
    </div>
  );
}
