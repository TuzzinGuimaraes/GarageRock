// Aba Escolas do /admin: cadastro, gestores, edição de dados e desativação/reativação preservando histórico.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, MoreHorizontal, Pencil, Plus, Power } from 'lucide-react';
import { REGIOES, type Regiao } from '@shared/catalogo';
import type { EscolaAdmin } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Folha, FolhaConfirmar, FolhaPedirTexto } from '../components/Folha.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';
import { ErroAdmin } from './ErroAdmin.tsx';

export function AbaEscolasAdmin() {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [nome, setNome] = useState('');
  const [regiao, setRegiao] = useState<Regiao>('Plano Piloto');
  const [endereco, setEndereco] = useState('');
  const [contato, setContato] = useState('');
  const [gestorEmail, setGestorEmail] = useState('');

  const [menuEscola, setMenuEscola] = useState<EscolaAdmin | null>(null);
  const [addGestorEscola, setAddGestorEscola] = useState<EscolaAdmin | null>(null);
  const [editarEscola, setEditarEscola] = useState<EscolaAdmin | null>(null);
  const [toggleAtivaEscola, setToggleAtivaEscola] = useState<EscolaAdmin | null>(null);

  const escolasQuery = useQuery({
    queryKey: qk.adminEscolas,
    queryFn: () => api.get<EscolaAdmin[]>('/api/admin/escolas')
  });

  const invalidarEscolas = () => {
    qc.invalidateQueries({ queryKey: qk.adminEscolas });
    qc.invalidateQueries({ queryKey: ['admin-visao-geral'] });
    qc.invalidateQueries({ queryKey: qk.escolaMinhas });
    qc.invalidateQueries({ queryKey: qk.sessao });
  };

  const criarMut = useMutation({
    mutationFn: () => api.post('/api/admin/escolas', { nome, regiao, endereco, contato, gestorEmail }),
    onSuccess: () => {
      avisar('Escola parceira cadastrada!');
      setNome('');
      setEndereco('');
      setContato('');
      setGestorEmail('');
      invalidarEscolas();
    },
    onError: e => avisar(erroDe(e), true)
  });

  const addGestorMut = useMutation({
    mutationFn: ({ escolaId, email }: { escolaId: number; email: string }) =>
      api.post(`/api/admin/escolas/${escolaId}/gestores`, { email }),
    onSuccess: () => {
      avisar('Gestor adicionado à escola!');
      setAddGestorEscola(null);
      invalidarEscolas();
    },
    onError: e => avisar(erroDe(e), true)
  });

  const editarMut = useMutation({
    mutationFn: ({ escolaId, dados }: { escolaId: number; dados: { nome: string; regiao: Regiao; endereco: string; contato: string } }) =>
      api.patch(`/api/admin/escolas/${escolaId}`, dados),
    onSuccess: () => {
      avisar('Dados da escola atualizados.');
      setEditarEscola(null);
      invalidarEscolas();
    },
    onError: e => avisar(erroDe(e), true)
  });

  const toggleAtivaMut = useMutation({
    mutationFn: ({ escolaId, ativa }: { escolaId: number; ativa: boolean }) =>
      api.patch(`/api/admin/escolas/${escolaId}`, { ativa }),
    onSuccess: (_res, vars) => {
      avisar(vars.ativa ? 'Escola reativada.' : 'Escola desativada.');
      setToggleAtivaEscola(null);
      invalidarEscolas();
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
        <h2 className="text-[1rem] font-bold text-forte">Cadastrar nova Escola parceira</h2>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
            <span>Nome da escola</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={nome}
              onChange={e => setNome(e.target.value)}
              placeholder="Ex.: Escola Acorde Brasília"
              className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
            />
          </label>
          <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
            <span>Região</span>
            <select
              value={regiao}
              onChange={e => setRegiao(e.target.value as Regiao)}
              className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
            >
              {REGIOES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
            <span>Endereço (opcional)</span>
            <input
              type="text"
              maxLength={200}
              value={endereco}
              onChange={e => setEndereco(e.target.value)}
              placeholder="SCLN 206, Bloco B"
              className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
            />
          </label>
          <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
            <span>Contato (opcional)</span>
            <input
              type="text"
              maxLength={160}
              value={contato}
              onChange={e => setContato(e.target.value)}
              placeholder="(61) 3347-8190"
              className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
            />
          </label>
        </div>
        <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
          <span>E-mail do primeiro Gestor (opcional · conta existente)</span>
          <input
            type="email"
            value={gestorEmail}
            onChange={e => setGestorEmail(e.target.value)}
            placeholder="secretaria@escola.com"
            className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
          />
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
        <div role="status">
          <span className="sr-only">Carregando escolas...</span>
          <SkeletonLista n={2} />
        </div>
      ) : escolasQuery.isError ? (
        <ErroAdmin erro={escolasQuery.error} aoTentar={() => void escolasQuery.refetch()} />
      ) : escolas.length === 0 ? (
        <p className="rounded-xl border border-borda bg-superficie p-4 text-suave">
          Nenhuma Escola parceira cadastrada ainda.
        </p>
      ) : (
        <ul className="grid gap-2.5">
          {escolas.map(esc => (
            <li
              key={esc.id}
              className={`grid gap-2.5 rounded-xl border bg-superficie p-4 ${
                esc.ativa ? 'border-borda' : 'border-borda/70 opacity-90'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="grid gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-[1rem] text-forte">{esc.nome}</strong>
                    {!esc.ativa && (
                      <span className="rounded-full bg-erro-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-erro">
                        Inativa
                      </span>
                    )}
                  </div>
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

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {esc.ativa ? (
                  <Link
                    to={`/escola?escolas=${esc.id}`}
                    className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-marca px-3.5 text-[0.84rem] font-bold text-sobre-marca no-underline"
                  >
                    <span>Abrir no Painel</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setToggleAtivaEscola(esc)}
                    className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-marca px-3.5 text-[0.84rem] font-bold text-sobre-marca"
                  >
                    <Power className="h-4 w-4" aria-hidden="true" />
                    Reativar escola
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAddGestorEscola(esc)}
                  className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-borda bg-fundo px-3 text-[0.84rem] font-bold text-forte"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Adicionar gestor
                </button>
                <button
                  type="button"
                  aria-label={`Mais ações para ${esc.nome}`}
                  aria-haspopup="dialog"
                  onClick={() => setMenuEscola(esc)}
                  className="btn-tactil grid h-[44px] w-[44px] place-items-center rounded-xl border border-borda bg-fundo text-forte hover:bg-alta"
                >
                  <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {menuEscola && (
        <Folha titulo={menuEscola.nome} compacta aoFechar={() => setMenuEscola(null)}>
          <p className="text-[0.84rem] text-suave">
            {menuEscola.regiao}{menuEscola.ativa ? ' · Ativa' : ' · Inativa'}
          </p>
          <div className="grid gap-2">
            <button
              type="button"
              onClick={() => { const alvo = menuEscola; setMenuEscola(null); setEditarEscola(alvo); }}
              className="btn-tactil flex min-h-[44px] items-center gap-2.5 rounded-xl border border-borda bg-fundo px-3.5 text-left text-[0.88rem] font-bold text-forte hover:bg-alta"
            >
              <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
              Editar dados da escola
            </button>
            <button
              type="button"
              onClick={() => { const alvo = menuEscola; setMenuEscola(null); setAddGestorEscola(alvo); }}
              className="btn-tactil flex min-h-[44px] items-center gap-2.5 rounded-xl border border-borda bg-fundo px-3.5 text-left text-[0.88rem] font-bold text-forte hover:bg-alta"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              Adicionar gestor
            </button>
            <button
              type="button"
              onClick={() => { const alvo = menuEscola; setMenuEscola(null); setToggleAtivaEscola(alvo); }}
              className={`btn-tactil flex min-h-[44px] items-center gap-2.5 rounded-xl border px-3.5 text-left text-[0.88rem] font-bold ${
                menuEscola.ativa
                  ? 'border-erro/40 bg-superficie text-erro hover:bg-alta'
                  : 'border-borda bg-fundo text-forte hover:bg-alta'
              }`}
            >
              <Power className="h-4 w-4 shrink-0" aria-hidden="true" />
              {menuEscola.ativa ? 'Desativar escola' : 'Reativar escola'}
            </button>
          </div>
        </Folha>
      )}

      {addGestorEscola && (
        <FolhaPedirTexto
          titulo={`Adicionar gestor · ${addGestorEscola.nome}`}
          rotulo="E-mail da conta já cadastrada"
          tipo="email"
          inicial=""
          textoConfirmar={addGestorMut.isPending ? 'Adicionando...' : 'Adicionar gestor'}
          carregando={addGestorMut.isPending}
          aoConfirmar={email => { addGestorMut.mutate({ escolaId: addGestorEscola.id, email }); }}
          aoCancelar={() => setAddGestorEscola(null)}
        />
      )}

      {editarEscola && (
        <FolhaEditarEscola
          escola={editarEscola}
          carregando={editarMut.isPending}
          aoSalvar={dados => editarMut.mutate({ escolaId: editarEscola.id, dados })}
          aoFechar={() => setEditarEscola(null)}
        />
      )}

      {toggleAtivaEscola && (
        <FolhaConfirmar
          titulo={toggleAtivaEscola.ativa ? `Desativar ${toggleAtivaEscola.nome}?` : `Reativar ${toggleAtivaEscola.nome}?`}
          mensagem={toggleAtivaEscola.ativa
            ? 'O acesso ao /escola e novas reservas de salas ficam pausados até reativar. Nenhum histórico, aluno ou sala será apagado.'
            : 'Os gestores voltam a acessar /escola e os alunos vinculados voltam a reservar salas ativas.'}
          textoConfirmar={toggleAtivaMut.isPending
            ? 'Salvando...'
            : toggleAtivaEscola.ativa ? 'Desativar escola' : 'Reativar escola'}
          perigo={toggleAtivaEscola.ativa}
          carregando={toggleAtivaMut.isPending}
          aoConfirmar={() => toggleAtivaMut.mutate({ escolaId: toggleAtivaEscola.id, ativa: !toggleAtivaEscola.ativa })}
          aoCancelar={() => setToggleAtivaEscola(null)}
        />
      )}
    </div>
  );
}

function FolhaEditarEscola({
  escola,
  carregando,
  aoSalvar,
  aoFechar
}: {
  escola: EscolaAdmin;
  carregando: boolean;
  aoSalvar: (dados: { nome: string; regiao: Regiao; endereco: string; contato: string }) => void;
  aoFechar: () => void;
}) {
  const [nome, setNome] = useState(escola.nome);
  const [regiao, setRegiao] = useState<Regiao>(escola.regiao);
  const [endereco, setEndereco] = useState(escola.endereco);
  const [contato, setContato] = useState(escola.contato);

  return (
    <Folha titulo="Editar dados da escola" compacta aoFechar={aoFechar}>
      <form
        className="grid gap-3"
        onSubmit={e => {
          e.preventDefault();
          if (!carregando) aoSalvar({ nome, regiao, endereco, contato });
        }}
      >
        <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
          <span>Nome da escola</span>
          <input
            type="text"
            required
            minLength={2}
            maxLength={120}
            autoFocus
            value={nome}
            onChange={e => setNome(e.target.value)}
            className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
          />
        </label>
        <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
          <span>Região</span>
          <select
            value={regiao}
            onChange={e => setRegiao(e.target.value as Regiao)}
            className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
          >
            {REGIOES.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
          <span>Endereço</span>
          <input
            type="text"
            maxLength={200}
            value={endereco}
            onChange={e => setEndereco(e.target.value)}
            className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
          />
        </label>
        <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
          <span>Contato</span>
          <input
            type="text"
            maxLength={160}
            value={contato}
            onChange={e => setContato(e.target.value)}
            className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
          />
        </label>
        <div className="grid gap-2 pt-1">
          <button
            type="submit"
            disabled={carregando}
            className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50"
          >
            {carregando ? 'Salvando...' : 'Salvar alterações'}
          </button>
          <button
            type="button"
            onClick={aoFechar}
            className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Folha>
  );
}
