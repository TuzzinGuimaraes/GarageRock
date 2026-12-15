// Moderação (restrita no servidor): fila de denúncias com diálogos em folha acessível.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus } from 'lucide-react';
import { REGIOES, type Regiao } from '@shared/catalogo';
import type { DenunciaAdmin, EscolaAdmin } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { tempoRelativo } from '@shared/tempo';
import { FolhaConfirmar, FolhaPedirTexto } from '../components/Folha.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

export function AdminPage() {
  const { usuario } = useSessao();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const aba = params.get('aba') === 'moderacao' ? 'moderacao' : 'escolas';
  const estado = params.get('estado') === 'resolvida' ? 'resolvida' : 'aberta';

  const [removerAlvo, setRemoverAlvo] = useState<number | null>(null);
  const [suspenderAlvo, setSuspenderAlvo] = useState<{ id: number; nome: string } | null>(null);
  const [resolverAlvo, setResolverAlvo] = useState<number | null>(null);

  const filaQuery = useQuery({
    queryKey: qk.adminDenuncias(estado),
    queryFn: () => api.get<DenunciaAdmin[]>('/api/admin/denuncias?estado=' + estado),
    enabled: usuario?.papel === 'admin' && aba === 'moderacao'
  });

  if (usuario?.papel !== 'admin') {
    return (
      <div className="grid gap-2 pt-6">
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold text-forte">Moderação</h1>
        <p className="text-suave">Área restrita.</p>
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
    <div className="grid gap-4 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold text-forte">Administração</h1>
        <div role="group" aria-label="Área administrativa" className="inline-flex gap-1 rounded-xl bg-alta p-1">
          <Link
            to="/admin"
            aria-current={aba === 'escolas' ? 'page' : undefined}
            className={`flex min-h-[44px] items-center justify-center rounded-lg px-3.5 text-[0.84rem] font-bold no-underline ${
              aba === 'escolas' ? 'bg-superficie text-forte shadow-sm' : 'text-suave'
            }`}
          >
            Escolas
          </Link>
          <Link
            to="/admin?aba=moderacao"
            aria-current={aba === 'moderacao' ? 'page' : undefined}
            className={`flex min-h-[44px] items-center justify-center rounded-lg px-3.5 text-[0.84rem] font-bold no-underline ${
              aba === 'moderacao' ? 'bg-superficie text-forte shadow-sm' : 'text-suave'
            }`}
          >
            Moderação
          </Link>
        </div>
      </div>

      {aba === 'escolas' ? (
        <AbaEscolasAdmin />
      ) : (
        <>
          <div role="group" aria-label="Fila" className="grid grid-cols-2 gap-1 rounded-xl bg-alta p-1">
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
        <SkeletonLista n={2} />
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
                    <button type="button" onClick={() => setRemoverAlvo(d.alvoId)} className="btn-tactil min-h-[44px] rounded-lg bg-erro-tint px-3 text-[0.82rem] font-bold text-erro">
                      Remover anúncio
                    </button>
                  )}
                  {d.alvoUsuario && !d.alvoUsuario.suspenso && (
                    <button type="button" onClick={() => setSuspenderAlvo(d.alvoUsuario)} className="btn-tactil min-h-[44px] rounded-lg bg-erro-tint px-3 text-[0.82rem] font-bold text-erro">
                      Suspender conta
                    </button>
                  )}
                  {d.alvoUsuario?.suspenso && (
                    <button type="button" onClick={() => executar(() => api.post(`/api/admin/usuarios/${d.alvoUsuario!.id}/reativar`), 'Conta reativada.')} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte">
                      Reativar conta
                    </button>
                  )}
                  <button type="button" onClick={() => setResolverAlvo(d.id)} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte">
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
        <p className="text-suave">Nada na fila.</p>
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
        </>
      )}
    </div>
  );
}

function AbaEscolasAdmin() {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [nome, setNome] = useState('');
  const [regiao, setRegiao] = useState<Regiao>('Plano Piloto');
  const [endereco, setEndereco] = useState('');
  const [contato, setContato] = useState('');
  const [gestorEmail, setGestorEmail] = useState('');
  const [addGestorEscolaId, setAddGestorEscolaId] = useState<number | null>(null);

  const escolasQuery = useQuery({
    queryKey: qk.adminEscolas,
    queryFn: () => api.get<EscolaAdmin[]>('/api/admin/escolas')
  });

  const criarMut = useMutation({
    mutationFn: () => api.post('/api/admin/escolas', { nome, regiao, endereco, contato, gestorEmail }),
    onSuccess: () => {
      avisar('Escola parceira cadastrada!');
      setNome('');
      setEndereco('');
      setContato('');
      setGestorEmail('');
      qc.invalidateQueries({ queryKey: qk.adminEscolas });
      qc.invalidateQueries({ queryKey: qk.sessao });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const addGestorMut = useMutation({
    mutationFn: ({ escolaId, email }: { escolaId: number; email: string }) =>
      api.post(`/api/admin/escolas/${escolaId}/gestores`, { email }),
    onSuccess: () => {
      avisar('Gestor adicionado à escola!');
      setAddGestorEscolaId(null);
      qc.invalidateQueries({ queryKey: qk.adminEscolas });
      qc.invalidateQueries({ queryKey: qk.sessao });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const escolas = escolasQuery.data || [];

  return (
    <div className="grid gap-4">
      <form
        onSubmit={e => { e.preventDefault(); criarMut.mutate(); }}
        className="grid gap-3 rounded-xl border border-borda bg-superficie p-4"
      >
        <h2 className="text-[0.95rem] font-bold text-forte">Cadastrar nova Escola parceira</h2>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
            <span>Nome da escola</span>
            <input type="text" required minLength={2} maxLength={120} value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Escola Acorde Brasília" className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
          </label>
          <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
            <span>Região</span>
            <select value={regiao} onChange={e => setRegiao(e.target.value as Regiao)} className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte">
              {REGIOES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
            <span>Endereço (opcional)</span>
            <input type="text" maxLength={200} value={endereco} onChange={e => setEndereco(e.target.value)} placeholder="SCLN 206, Bloco B" className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
          </label>
          <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
            <span>Contato (opcional)</span>
            <input type="text" maxLength={160} value={contato} onChange={e => setContato(e.target.value)} placeholder="(61) 3347-8190" className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
          </label>
        </div>
        <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
          <span>E-mail do primeiro Gestor (opcional · conta existente)</span>
          <input type="email" value={gestorEmail} onChange={e => setGestorEmail(e.target.value)} placeholder="secretaria@escola.com" className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
        </label>
        <button
          type="submit"
          disabled={criarMut.isPending}
          className="btn-tactil inline-flex min-h-[44px] w-fit items-center gap-1.5 rounded-xl bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {criarMut.isPending ? 'Criando...' : 'Criar escola'}
        </button>
      </form>

      {escolasQuery.isLoading ? (
        <SkeletonLista n={2} />
      ) : escolas.length === 0 ? (
        <p className="text-suave">Nenhuma Escola parceira cadastrada ainda.</p>
      ) : (
        <ul className="grid gap-2.5">
          {escolas.map(esc => (
            <li key={esc.id} className="grid gap-2 rounded-xl border border-borda bg-superficie p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <strong className="text-[1rem] text-forte">{esc.nome}</strong>
                  <p className="m-0 text-[0.82rem] text-suave">
                    {esc.regiao}{esc.endereco ? ` · ${esc.endereco}` : ''}{esc.contato ? ` · ${esc.contato}` : ''}
                  </p>
                </div>
                <span className="rounded-full bg-alta px-2.5 py-0.5 text-[0.75rem] font-bold text-suave">
                  {esc.totalAlunos} aluno(s)
                </span>
              </div>
              <div className="text-[0.82rem] text-suave">
                <strong className="text-forte">Gestores:</strong>{' '}
                {esc.gestores.length > 0
                  ? esc.gestores.map(g => `${g.nome} (${g.email})`).join(', ')
                  : 'Nenhum gestor atribuído'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/escola?escolas=${esc.id}`}
                  className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-marca px-3.5 text-[0.82rem] font-bold text-sobre-marca no-underline"
                >
                  <span>Abrir no Painel</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={() => setAddGestorEscolaId(esc.id)}
                  className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Adicionar gestor
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {addGestorEscolaId !== null && (
        <FolhaPedirTexto
          titulo="Adicionar gestor à escola"
          rotulo="E-mail da conta já cadastrada"
          inicial=""
          textoConfirmar="Adicionar gestor"
          aoConfirmar={async email => {
            await addGestorMut.mutateAsync({ escolaId: addGestorEscolaId, email });
          }}
          aoCancelar={() => setAddGestorEscolaId(null)}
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
