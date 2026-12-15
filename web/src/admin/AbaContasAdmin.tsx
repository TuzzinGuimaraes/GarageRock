// Aba Contas do /admin: busca, filtros, paginação, Senha temporária e suspender/reativar (promover/rebaixar só CLI).
import { useEffect, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, MoreHorizontal, Search, UserCheck, UserX } from 'lucide-react';
import type { ContaAdmin, FiltroContasAdmin, RespostaContasAdmin, RespostaSenhaTemporariaAdmin } from '@shared/tipos';
import { formatarDataCompleta } from '@shared/tempo';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Folha, FolhaConfirmar } from '../components/Folha.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';
import { ErroAdmin } from './ErroAdmin.tsx';

const FILTROS: { id: FiltroContasAdmin; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'admins', rotulo: 'Admins' },
  { id: 'suspensas', rotulo: 'Suspensas' },
  { id: 'menores', rotulo: 'Juvenis -18' }
];

const LIMITE_PAGINA = 50;

export function AbaContasAdmin() {
  const { usuario: eu } = useSessao();
  const qc = useQueryClient();
  const { avisar } = useAppUi();

  const [buscaInput, setBuscaInput] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [filtro, setFiltro] = useState<FiltroContasAdmin>('todas');

  const [menuConta, setMenuConta] = useState<ContaAdmin | null>(null);
  const [confirmarSenha, setConfirmarSenha] = useState<ContaAdmin | null>(null);
  const [senhaGerada, setSenhaGerada] = useState<{ conta: ContaAdmin; senha: string } | null>(null);
  const [copiada, setCopiada] = useState(false);
  const [confirmarSuspensao, setConfirmarSuspensao] = useState<ContaAdmin | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setBuscaAplicada(buscaInput.trim());
    }, 220);
    return () => window.clearTimeout(id);
  }, [buscaInput]);

  const query = useInfiniteQuery({
    queryKey: qk.adminContas(buscaAplicada, filtro),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ filtro, limite: String(LIMITE_PAGINA), offset: String(pageParam) });
      if (buscaAplicada) qs.set('q', buscaAplicada);
      return api.get<RespostaContasAdmin>(`/api/admin/contas?${qs.toString()}`);
    },
    getNextPageParam: (ultimaPagina, todasPaginas) => {
      if (!ultimaPagina.temMais) return undefined;
      return todasPaginas.reduce((acc, p) => acc + p.contas.length, 0);
    }
  });

  const invalidarContas = () => {
    qc.invalidateQueries({ queryKey: ['admin-contas'] });
    qc.invalidateQueries({ queryKey: ['admin-visao-geral'] });
  };

  const senhaMut = useMutation({
    mutationFn: (conta: ContaAdmin) =>
      api.post<RespostaSenhaTemporariaAdmin>(`/api/admin/contas/${conta.id}/senha-temporaria`),
    onSuccess: (res, conta) => {
      setConfirmarSenha(null);
      setCopiada(false);
      setSenhaGerada({ conta, senha: res.senhaTemporaria });
      avisar('Senha temporária gerada.');
    },
    onError: e => avisar(erroDe(e), true)
  });

  const suspensaoMut = useMutation({
    mutationFn: ({ id, suspender }: { id: number; suspender: boolean }) =>
      api.post(`/api/admin/usuarios/${id}/${suspender ? 'suspender' : 'reativar'}`),
    onSuccess: (_res, vars) => {
      avisar(vars.suspender ? 'Conta suspensa.' : 'Conta reativada.');
      setConfirmarSuspensao(null);
      invalidarContas();
    },
    onError: e => avisar(erroDe(e), true)
  });

  const contas = (() => {
    const vistos = new Set<number>();
    const lista: ContaAdmin[] = [];
    for (const pagina of query.data?.pages ?? []) {
      for (const c of pagina.contas) {
        if (!vistos.has(c.id)) {
          vistos.add(c.id);
          lista.push(c);
        }
      }
    }
    return lista;
  })();
  const total = query.data?.pages[0]?.total ?? 0;
  const temFiltroAtivo = Boolean(buscaAplicada || filtro !== 'todas');

  async function copiarSenha(valor: string) {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiada(true);
      avisar('Senha temporária copiada.');
    } catch {
      avisar('Não foi possível copiar automaticamente. Selecione o código e copie.', true);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-1 min-w-[220px]">
            <span className="sr-only">Buscar por nome ou e-mail</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-suave" aria-hidden="true" />
            <input
              type="search"
              maxLength={120}
              value={buscaInput}
              onChange={e => setBuscaInput(e.target.value)}
              placeholder="Buscar por nome ou e-mail..."
              className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie pl-9 pr-3 text-[0.9rem] text-forte"
            />
          </label>
          {temFiltroAtivo && (
            <button
              type="button"
              onClick={() => { setBuscaInput(''); setBuscaAplicada(''); setFiltro('todas'); }}
              className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-superficie px-3.5 text-[0.82rem] font-bold text-forte hover:bg-alta"
            >
              Limpar filtros
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Filtrar contas" className="flex flex-wrap gap-1.5">
            {FILTROS.map(f => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filtro === f.id}
                onClick={() => setFiltro(f.id)}
                className={`btn-tactil min-h-[44px] rounded-xl border px-3 text-[0.82rem] font-bold transition-colors ${
                  filtro === f.id
                    ? 'border-marca bg-marca-tint text-marca-texto'
                    : 'border-borda bg-superficie text-suave hover:bg-alta hover:text-forte'
                }`}
              >
                {f.rotulo}
              </button>
            ))}
          </div>
          {!query.isLoading && !query.isError && (
            <p className="text-[0.82rem] text-suave">
              Exibindo {contas.length} de {total} conta(s)
            </p>
          )}
        </div>
      </div>

      {query.isLoading ? (
        <div role="status">
          <span className="sr-only">Carregando contas...</span>
          <SkeletonLista n={3} />
        </div>
      ) : query.isError ? (
        <ErroAdmin erro={query.error} aoTentar={() => void query.refetch()} />
      ) : contas.length === 0 ? (
        <div className="grid gap-3 rounded-xl border border-borda bg-superficie p-4">
          <p className="text-suave">Nenhuma conta encontrada com esse filtro.</p>
          {temFiltroAtivo && (
            <button
              type="button"
              onClick={() => { setBuscaInput(''); setBuscaAplicada(''); setFiltro('todas'); }}
              className="btn-tactil min-h-[44px] w-fit rounded-xl border border-borda bg-fundo px-4 text-[0.84rem] font-bold text-forte"
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border border-borda bg-superficie md:block">
            <table className="w-full border-collapse text-left text-[0.86rem]">
              <caption className="sr-only">Contas cadastradas no Garage Rock</caption>
              <thead>
                <tr className="border-b border-borda bg-alta text-[0.75rem] font-bold uppercase tracking-wider text-suave">
                  <th scope="col" className="px-4 py-3">Conta</th>
                  <th scope="col" className="px-4 py-3">Situação e vínculos</th>
                  <th scope="col" className="px-4 py-3">Cadastro</th>
                  <th scope="col" className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {contas.map(c => (
                  <tr key={c.id} className="border-b border-borda/60 last:border-b-0">
                    <td className="px-4 py-3">
                      <div className="grid gap-0.5">
                        <strong className="text-forte">
                          {c.nome}{c.id === eu?.id ? ' (você)' : ''}
                        </strong>
                        <span className="text-[0.8rem] text-suave">{c.email}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <SelosConta conta={c} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-suave">
                      {formatarDataCompleta(c.criadoEm)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        aria-label={`Ações para ${c.nome}`}
                        aria-haspopup="dialog"
                        onClick={() => setMenuConta(c)}
                        className="btn-tactil inline-grid h-[44px] w-[44px] place-items-center rounded-xl border border-borda bg-fundo text-forte hover:bg-alta"
                      >
                        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="grid gap-2.5 md:hidden">
            {contas.map(c => (
              <li key={c.id} className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="grid gap-0.5 min-w-0">
                    <strong className="truncate text-[0.95rem] text-forte">
                      {c.nome}{c.id === eu?.id ? ' (você)' : ''}
                    </strong>
                    <span className="truncate text-[0.82rem] text-suave">{c.email}</span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Ações para ${c.nome}`}
                    aria-haspopup="dialog"
                    onClick={() => setMenuConta(c)}
                    className="btn-tactil grid h-[44px] w-[44px] shrink-0 place-items-center rounded-xl border border-borda bg-fundo text-forte hover:bg-alta"
                  >
                    <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
                <SelosConta conta={c} />
                <p className="text-[0.78rem] text-suave">
                  Cadastro em {formatarDataCompleta(c.criadoEm)}
                </p>
              </li>
            ))}
          </ul>

          {query.hasNextPage && (
            <button
              type="button"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
              className="btn-tactil mx-auto min-h-[44px] rounded-xl border border-borda bg-superficie px-5 text-[0.86rem] font-bold text-forte hover:bg-alta disabled:opacity-50"
            >
              {query.isFetchingNextPage ? 'Carregando...' : 'Carregar mais'}
            </button>
          )}
        </>
      )}

      {menuConta && (
        <Folha titulo={menuConta.nome} compacta aoFechar={() => setMenuConta(null)}>
          <p className="text-[0.84rem] text-suave">{menuConta.email}</p>
          <div className="grid gap-2.5">
            {menuConta.id === eu?.id ? (
              <p className="rounded-xl border border-borda bg-alta px-3.5 py-2.5 text-[0.82rem] text-suave">
                Não é possível gerar Senha temporária para a própria conta em uso.
              </p>
            ) : menuConta.suspensa ? (
              <p className="rounded-xl border border-borda bg-alta px-3.5 py-2.5 text-[0.82rem] text-suave">
                Reative a conta antes de gerar uma Senha temporária.
              </p>
            ) : (
              <button
                type="button"
                onClick={() => { const alvo = menuConta; setMenuConta(null); setConfirmarSenha(alvo); }}
                className="btn-tactil flex min-h-[44px] items-center gap-2.5 rounded-xl border border-borda bg-fundo px-3.5 text-left text-[0.88rem] font-bold text-forte hover:bg-alta"
              >
                <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                Gerar Senha temporária
              </button>
            )}

            {menuConta.papel === 'admin' ? (
              <p className="rounded-xl border border-borda bg-alta px-3.5 py-2.5 text-[0.82rem] text-suave">
                Contas de administração só podem ser promovidas, rebaixadas ou suspensas pela CLI.
              </p>
            ) : menuConta.suspensa ? (
              <button
                type="button"
                onClick={() => { const alvo = menuConta; setMenuConta(null); setConfirmarSuspensao(alvo); }}
                className="btn-tactil flex min-h-[44px] items-center gap-2.5 rounded-xl border border-borda bg-fundo px-3.5 text-left text-[0.88rem] font-bold text-forte hover:bg-alta"
              >
                <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                Reativar conta
              </button>
            ) : (
              <button
                type="button"
                onClick={() => { const alvo = menuConta; setMenuConta(null); setConfirmarSuspensao(alvo); }}
                className="btn-tactil flex min-h-[44px] items-center gap-2.5 rounded-xl border border-erro/40 bg-superficie px-3.5 text-left text-[0.88rem] font-bold text-erro hover:bg-alta"
              >
                <UserX className="h-4 w-4 shrink-0" aria-hidden="true" />
                Suspender conta
              </button>
            )}
          </div>
        </Folha>
      )}

      {confirmarSenha && (
        <FolhaConfirmar
          titulo={`Gerar Senha temporária para ${confirmarSenha.nome}?`}
          mensagem="A senha vale por 30 minutos para uso único e encerra todas as sessões abertas desta conta."
          textoConfirmar={senhaMut.isPending ? 'Gerando...' : 'Gerar Senha temporária'}
          carregando={senhaMut.isPending}
          aoConfirmar={() => senhaMut.mutate(confirmarSenha)}
          aoCancelar={() => setConfirmarSenha(null)}
        />
      )}

      {senhaGerada && (
        <Folha
          titulo="Senha temporária gerada"
          compacta
          bloquearFecharFora
          aoFechar={() => setSenhaGerada(null)}
        >
          <p className="text-[0.88rem] text-suave">
            Entregue o código abaixo para <strong className="text-forte">{senhaGerada.conta.nome}</strong> ({senhaGerada.conta.email}).
            Ele vale por 30 minutos, funciona uma única vez e não pode ser exibido de novo.
          </p>
          <div
            data-testid="senha-temporaria-gerada"
            className="rounded-xl border border-borda bg-alta px-4 py-3 text-center font-mono text-[1.25rem] font-bold tracking-widest text-forte select-all"
          >
            {senhaGerada.senha}
          </div>
          <div className="grid gap-2">
            <button
              type="button"
              onClick={() => void copiarSenha(senhaGerada.senha)}
              className="btn-tactil flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-marca px-4 font-bold text-sobre-marca"
            >
              {copiada ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copiada ? 'Copiada' : 'Copiar senha'}
            </button>
            <button
              type="button"
              onClick={() => setSenhaGerada(null)}
              className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte"
            >
              Já copiei, fechar
            </button>
          </div>
        </Folha>
      )}

      {confirmarSuspensao && (
        <FolhaConfirmar
          titulo={confirmarSuspensao.suspensa ? `Reativar ${confirmarSuspensao.nome}?` : `Suspender ${confirmarSuspensao.nome}?`}
          mensagem={confirmarSuspensao.suspensa
            ? 'A conta volta a entrar no app e seus anúncios ativos voltam a ficar visíveis.'
            : 'Todas as sessões serão encerradas imediatamente e os anúncios da conta saem do mural.'}
          textoConfirmar={suspensaoMut.isPending
            ? 'Salvando...'
            : confirmarSuspensao.suspensa ? 'Reativar conta' : 'Suspender conta'}
          perigo={!confirmarSuspensao.suspensa}
          carregando={suspensaoMut.isPending}
          aoConfirmar={() => suspensaoMut.mutate({ id: confirmarSuspensao.id, suspender: !confirmarSuspensao.suspensa })}
          aoCancelar={() => setConfirmarSuspensao(null)}
        />
      )}
    </div>
  );
}

function SelosConta({ conta }: { conta: ContaAdmin }) {
  const temSelos = conta.papel === 'admin' || conta.faixaEtaria === 'menor' || conta.suspensa || conta.escolas.length > 0;
  if (!temSelos) return <span className="text-[0.8rem] text-suave">Conta padrão</span>;

  return (
    <div className="flex flex-wrap gap-1.5">
      {conta.papel === 'admin' && (
        <span className="rounded-full bg-marca-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-marca-texto">
          Admin
        </span>
      )}
      {conta.faixaEtaria === 'menor' && (
        <span className="rounded-full bg-azul-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-azul">
          -18
        </span>
      )}
      {conta.suspensa && (
        <span className="rounded-full bg-erro-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-erro">
          Suspensa
        </span>
      )}
      {conta.escolas.map(esc => (
        <span
          key={`${esc.id}-${esc.papel}`}
          className="rounded-full bg-alta px-2.5 py-0.5 text-[0.75rem] font-semibold text-texto"
        >
          {esc.nome}{esc.papel === 'gestor' ? ' (gestor)' : ''}
        </span>
      ))}
    </div>
  );
}
