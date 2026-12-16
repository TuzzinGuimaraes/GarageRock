// Seção Alunos & Equipe do Painel da Escola: cadastro 18+ e -18 (LGPD Art. 14), vínculo, Senha temporária e Gestores.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plus, Upload } from 'lucide-react';
import { INSTRUMENTOS } from '@shared/catalogo';
import type { AlunoEscola, EscolaResumo, FaixaEtaria, GestorEscola, ResultadoImportacaoLote } from '@shared/tipos';
import { formatarDataCompleta, FUSO_BRASILIA } from '@shared/tempo';
import { api, erroDe } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { ModalConfirmacaoEscola, ModalEscola } from './ModalEscola.tsx';
import { ModalImportarAlunosCsv, ModalResultadoImportacao } from './ModalImportarCsv.tsx';
import { SeletorEscolaDestino, type ComEscola } from './FiltroMultiEscolas.tsx';

export interface InfoSenhaTemporaria {
  nome: string;
  email: string;
  senha: string;
  motivo: string;
  validadeTexto?: string;
}

export function ModalSenhaTemporaria({
  nome,
  email,
  motivo,
  senha,
  validadeTexto = '30 minutos',
  aoFechar
}: {
  nome: string;
  email: string;
  motivo: string;
  senha: string;
  validadeTexto?: string;
  aoFechar: () => void;
}) {
  const { avisar } = useAppUi();
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(senha);
      avisar('Senha temporária copiada!');
    } catch {
      avisar('Selecione e copie a senha exibida acima.');
    }
  };
  return (
    <ModalEscola
      titulo="Senha temporária gerada"
      aoFechar={aoFechar}
      rodape={
        <>
          <button type="button" onClick={copiar} className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte">
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copiar senha
          </button>
          <button type="button" onClick={aoFechar} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte hover:bg-alta">
            Fechar
          </button>
        </>
      }
    >
      <p className="m-0 text-[0.9rem] text-texto">
        {motivo} <strong className="text-forte">{nome}</strong> ({email}).
      </p>
      <div data-testid="senha-temporaria-gerada" className="rounded-xl border-2 border-dashed border-marca bg-alta px-4 py-4 text-center font-mono text-[1.45rem] font-extrabold tracking-widest text-forte select-all">
        {senha}
      </div>
      <div className="rounded-lg bg-alta px-3.5 py-2.5 text-[0.84rem] text-texto">
        Vale por <strong>{validadeTexto}</strong> e uma única vez. O aluno definirá uma senha nova no primeiro acesso. Entregue presencialmente ou pelo canal oficial da escola.
      </div>
    </ModalEscola>
  );
}

export function ModalCadastrarAluno({
  escolaId,
  escolas,
  aoFechar,
  aoCriarComSenha
}: {
  escolaId: number;
  escolas?: EscolaResumo[];
  aoFechar: () => void;
  aoCriarComSenha: (info: InfoSenhaTemporaria) => void;
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const multi = Boolean(escolas && escolas.length > 1);
  const [escolaDestino, setEscolaDestino] = useState<number | ''>(multi ? '' : escolaId);
  const [faixaEtaria, setFaixaEtaria] = useState<FaixaEtaria>('adulto');
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [instrumentos, setInstrumentos] = useState<string[]>(['Guitarra']);
  const [responsavelNome, setResponsavelNome] = useState('');
  const [responsavelContato, setResponsavelContato] = useState('');
  const [consentimentoResponsavel, setConsentimentoResponsavel] = useState(false);

  const destinoId = typeof escolaDestino === 'number' ? escolaDestino : escolaId;

  const toggleInst = (inst: string) => {
    setInstrumentos(prev => {
      if (prev.includes(inst)) return prev.length > 1 ? prev.filter(x => x !== inst) : prev;
      return [...prev, inst];
    });
  };

  const criarMut = useMutation({
    mutationFn: () => api.post<{ aluno: AlunoEscola; senhaTemporaria: string; validadeDias?: number }>(`/api/escola/${destinoId}/alunos`, {
      nome,
      email,
      instrumentos,
      faixaEtaria,
      responsavelNome,
      responsavelContato,
      consentimentoResponsavel
    }),
    onSuccess: res => {
      qc.invalidateQueries({ queryKey: ['escola'] });
      aoFechar();
      aoCriarComSenha({
        nome: res.aluno.nome,
        email: res.aluno.email,
        senha: res.senhaTemporaria,
        motivo: 'Conta criada e vinculada à escola para',
        validadeTexto: `${res.validadeDias ?? 7} dias`
      });
    },
    onError: e => avisar(erroDe(e), true)
  });

  return (
    <ModalEscola
      titulo="Cadastrar novo aluno na escola"
      aoFechar={aoFechar}
      onSubmit={e => { e.preventDefault(); if (multi && !escolaDestino) return; criarMut.mutate(); }}
      rodape={
        <>
          <button type="button" onClick={aoFechar} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte hover:bg-alta">
            Cancelar
          </button>
          <button type="submit" disabled={criarMut.isPending || (multi && !escolaDestino)} className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte disabled:opacity-50">
            {criarMut.isPending ? 'Cadastrando...' : 'Cadastrar e gerar senha temporária'}
          </button>
        </>
      }
    >
      {multi && escolas && (
        <SeletorEscolaDestino escolas={escolas} valor={escolaDestino} aoMudar={setEscolaDestino} />
      )}
      <div role="tablist" aria-label="Faixa etária do aluno" className="grid grid-cols-2 gap-1 rounded-lg bg-alta p-1">
        <button
          type="button"
          role="tab"
          aria-selected={faixaEtaria === 'adulto'}
          onClick={() => setFaixaEtaria('adulto')}
          className={`min-h-[44px] rounded-md px-3 text-[0.84rem] font-bold ${faixaEtaria === 'adulto' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'}`}
        >
          Adulto (18+)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={faixaEtaria === 'menor'}
          onClick={() => setFaixaEtaria('menor')}
          className={`min-h-[44px] rounded-md px-3 text-[0.84rem] font-bold ${faixaEtaria === 'menor' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'}`}
        >
          Menor de 18 (-18 · LGPD)
        </button>
      </div>

      {faixaEtaria === 'menor' && (
        <div className="rounded-lg border-l-4 border-azul bg-alta px-3.5 py-2.5 text-[0.84rem] text-texto">
          <strong className="text-forte">Conta juvenil isolada:</strong> o aluno <strong>-18</strong> não vê o Mural público adulto nem conversas externas — usa o app apenas em Bandas fechadas e Salas da escola.
        </div>
      )}

      <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
        <span>Nome do aluno</span>
        <input type="text" required minLength={2} maxLength={40} value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Lucas Andrade" className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
      </label>

      <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
        <span>E-mail do aluno</span>
        <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="lucas@exemplo.com" className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
      </label>

      <div className="grid gap-1.5">
        <span className="text-[0.84rem] font-bold text-forte">Instrumentos do aluno (selecione um ou mais)</span>
        <div className="flex flex-wrap gap-2">
          {INSTRUMENTOS.map(inst => {
            const ativo = instrumentos.includes(inst);
            return (
              <button
                key={inst}
                type="button"
                aria-pressed={ativo}
                onClick={() => toggleInst(inst)}
                className={`btn-tactil min-h-[44px] rounded-full border px-3.5 text-[0.82rem] font-semibold ${
                  ativo ? 'border-marca bg-marca-tint text-marca-texto' : 'border-borda bg-fundo text-texto'
                }`}
              >
                {inst}
              </button>
            );
          })}
        </div>
      </div>

      {faixaEtaria === 'menor' && (
        <div className="grid gap-3">
          <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
            <span>Nome completo do responsável legal</span>
            <input type="text" required minLength={3} maxLength={120} value={responsavelNome} onChange={e => setResponsavelNome(e.target.value)} placeholder="Ex.: Fernanda Andrade (mãe)" className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
          </label>
          <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
            <span>Telefone ou e-mail do responsável</span>
            <input type="text" required minLength={5} maxLength={120} value={responsavelContato} onChange={e => setResponsavelContato(e.target.value)} placeholder="(61) 99999-0000" className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 text-[0.84rem] text-texto">
            <input
              type="checkbox"
              required
              checked={consentimentoResponsavel}
              onChange={e => setConsentimentoResponsavel(e.target.checked)}
              className="mt-1 h-5 w-5 flex-none accent-marca"
            />
            <span>Confirmo que a escola possui autorização expressa do responsável legal para criar esta conta juvenil (LGPD Art. 14).</span>
          </label>
        </div>
      )}
    </ModalEscola>
  );
}

export function SecaoAlunosEquipe({ escolas }: { escolas: EscolaResumo[] }) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const multi = escolas.length > 1;
  const escolaPrincipal = escolas[0];
  const idsKey = escolas.map(e => e.id).join(',');
  const [params, setParams] = useSearchParams();
  const aba: 'alunos' | 'gestores' = params.get('aba') === 'gestores' ? 'gestores' : 'alunos';
  const mudarAba = (nova: 'alunos' | 'gestores') => {
    const next = new URLSearchParams(params);
    next.set('aba', nova);
    setParams(next);
  };
  const [busca, setBusca] = useState('');
  const [filtroFaixa, setFiltroFaixa] = useState<'todos' | 'adulto' | 'menor' | 'sem-banda'>('todos');
  const [modalCad, setModalCad] = useState(false);
  const [modalVinc, setModalVinc] = useState(false);
  const [modalAddGestor, setModalAddGestor] = useState(false);
  const [escolaDestinoModal, setEscolaDestinoModal] = useState<number | ''>('');
  const [emailVinc, setEmailVinc] = useState('');
  const [emailGestor, setEmailGestor] = useState('');
  const [confirmarReset, setConfirmarReset] = useState<ComEscola<AlunoEscola> | null>(null);
  const [confirmarDesv, setConfirmarDesv] = useState<ComEscola<AlunoEscola> | null>(null);
  const [confirmarRemGestor, setConfirmarRemGestor] = useState<ComEscola<GestorEscola> | null>(null);
  const [senhaGerada, setSenhaGerada] = useState<InfoSenhaTemporaria | null>(null);
  const [modalCsv, setModalCsv] = useState(false);
  const [resultadoLote, setResultadoLote] = useState<ResultadoImportacaoLote | null>(null);

  const alunosQuery = useQuery({
    queryKey: ['escola', 'multi', idsKey, 'alunos'],
    queryFn: async () => {
      const listas = await Promise.all(
        escolas.map(async e => {
          const itens = await api.get<AlunoEscola[]>(`/api/escola/${e.id}/alunos`);
          return itens.map(a => ({ ...a, _escolaId: e.id, _escolaNome: e.nome }));
        })
      );
      return listas.flat();
    },
    enabled: escolas.length > 0
  });

  const gestoresQuery = useQuery({
    queryKey: ['escola', 'multi', idsKey, 'gestores'],
    queryFn: async () => {
      const listas = await Promise.all(
        escolas.map(async e => {
          const itens = await api.get<GestorEscola[]>(`/api/escola/${e.id}/gestores`);
          return itens.map(g => ({ ...g, _escolaId: e.id, _escolaNome: e.nome }));
        })
      );
      return listas.flat();
    },
    enabled: escolas.length > 0
  });

  const destinoModalId = multi ? escolaDestinoModal : escolaPrincipal.id;

  const vincMut = useMutation({
    mutationFn: () => api.post<AlunoEscola>(`/api/escola/${destinoModalId}/alunos/vincular`, { email: emailVinc }),
    onSuccess: a => {
      avisar(`${a.nome} vinculado(a) à escola!`);
      setEmailVinc('');
      setEscolaDestinoModal('');
      setModalVinc(false);
      qc.invalidateQueries({ queryKey: ['escola'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const resetMut = useMutation({
    mutationFn: (a: ComEscola<AlunoEscola>) =>
      api.post<{ senhaTemporaria: string }>(`/api/escola/${a._escolaId}/alunos/${a.usuarioId}/senha-temporaria`),
    onSuccess: (res, a) => {
      setConfirmarReset(null);
      setSenhaGerada({
        nome: a.nome,
        email: a.email,
        senha: res.senhaTemporaria,
        motivo: 'Nova senha temporária gerada pela escola para'
      });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const desvMut = useMutation({
    mutationFn: (a: ComEscola<AlunoEscola>) => api.del(`/api/escola/${a._escolaId}/alunos/${a.usuarioId}`),
    onSuccess: (_d, a) => {
      avisar(`${a.nome} desvinculado(a) da escola.`);
      setConfirmarDesv(null);
      qc.invalidateQueries({ queryKey: ['escola'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const addGestorMut = useMutation({
    mutationFn: () => api.post<GestorEscola>(`/api/escola/${destinoModalId}/gestores`, { email: emailGestor }),
    onSuccess: g => {
      avisar(`${g.nome} adicionado(a) à equipe de gestores!`);
      setEmailGestor('');
      setEscolaDestinoModal('');
      setModalAddGestor(false);
      qc.invalidateQueries({ queryKey: ['escola'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const remGestorMut = useMutation({
    mutationFn: (g: ComEscola<GestorEscola>) => api.del(`/api/escola/${g._escolaId}/gestores/${g.usuarioId}`),
    onSuccess: () => {
      avisar('Gestor removido da equipe.');
      setConfirmarRemGestor(null);
      qc.invalidateQueries({ queryKey: ['escola'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const alunos = alunosQuery.data || [];
  const gestores = gestoresQuery.data || [];
  const q = busca.trim().toLowerCase();
  const filtrados = alunos.filter(a => {
    if (filtroFaixa === 'adulto' && a.faixaEtaria !== 'adulto') return false;
    if (filtroFaixa === 'menor' && a.faixaEtaria !== 'menor') return false;
    if (filtroFaixa === 'sem-banda' && a.bandas.length > 0) return false;
    if (q && !a.nome.toLowerCase().includes(q) && !a.email.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.65rem] font-bold leading-tight text-forte">Alunos & Equipe</h1>
          <p className="mt-1 text-[0.9rem] text-suave">Gerencie vínculos, senhas temporárias, contas juvenis (-18) e gestores da secretaria.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setModalCsv(true)}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3.5 text-[0.86rem] font-bold text-forte hover:bg-alta"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Importar CSV
          </button>
          <button
            type="button"
            onClick={() => setModalVinc(true)}
            className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-3.5 text-[0.86rem] font-bold text-forte hover:bg-alta"
          >
            Vincular existente
          </button>
          <button
            type="button"
            onClick={() => setModalCad(true)}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Cadastrar aluno
          </button>
        </div>
      </div>

      <div role="tablist" aria-label="Abas de Alunos e Equipe" className="inline-flex w-fit flex-wrap gap-1 rounded-lg bg-alta p-1">
        <button
          type="button"
          role="tab"
          aria-selected={aba === 'alunos'}
          onClick={() => mudarAba('alunos')}
          className={`min-h-[44px] rounded-md px-4 text-[0.86rem] font-bold ${aba === 'alunos' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'}`}
        >
          Alunos vinculados ({alunos.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={aba === 'gestores'}
          onClick={() => mudarAba('gestores')}
          className={`min-h-[44px] rounded-md px-4 text-[0.86rem] font-bold ${aba === 'gestores' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'}`}
        >
          Equipe de gestores ({gestores.length})
        </button>
      </div>

      {aba === 'alunos' ? (
        <>
          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="busca-alunos-escola" className="sr-only">Buscar aluno por nome ou e-mail</label>
            <input
              id="busca-alunos-escola"
              type="search"
              value={busca}
              onChange={e => setBusca(e.target.value)}
              placeholder="Buscar por nome ou e-mail..."
              className="min-h-[44px] min-w-[240px] flex-1 rounded-lg border border-borda bg-superficie px-3 text-[0.9rem] text-forte"
            />
            <div role="group" aria-label="Filtrar alunos" className="inline-flex flex-wrap gap-1 rounded-lg bg-alta p-1">
              {([['todos', 'Todos'], ['adulto', '18+'], ['menor', '-18 (LGPD)'], ['sem-banda', 'Sem banda']] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={filtroFaixa === k}
                  onClick={() => setFiltroFaixa(k)}
                  className={`min-h-[44px] rounded-md px-3 text-[0.84rem] font-bold ${filtroFaixa === k ? 'bg-superficie text-forte shadow-xs' : 'text-suave'}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-borda bg-superficie">
            <table className="w-full border-collapse text-left text-[0.88rem]">
              <thead>
                <tr className="border-b border-borda bg-alta text-[0.75rem] font-bold uppercase tracking-wider text-suave">
                  <th className="px-4 py-3">Aluno</th>
                  <th className="px-4 py-3">Faixa / LGPD</th>
                  <th className="px-4 py-3">Instrumentos & Bandas</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {alunosQuery.isLoading ? (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-suave">Carregando alunos...</td></tr>
                ) : filtrados.length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-suave">Nenhum aluno encontrado com esses filtros.</td></tr>
                ) : filtrados.map(a => (
                  <tr key={`${a._escolaId}-${a.usuarioId}`} className="border-b border-borda last:border-0">
                    <td className="px-4 py-3">
                      {multi && (
                        <span className="mb-1 inline-flex rounded-full bg-azul-tint px-2 py-0.5 text-[0.75rem] font-bold text-azul">
                          {a._escolaNome}
                        </span>
                      )}
                      <strong className="block text-forte">{a.nome}</strong>
                      <span className="text-[0.8rem] text-suave">{a.email}</span>
                    </td>
                    <td className="px-4 py-3">
                      {a.faixaEtaria === 'menor' ? (
                        <div>
                          <span className="inline-flex rounded-full bg-azul-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-azul">-18 · Isolada</span>
                          {a.responsavelNome && (
                            <p className="mt-1 mb-0 text-[0.78rem] text-suave">
                              Resp.: {a.responsavelNome}
                              <br />
                              {a.responsavelContato}
                              {a.consentimentoResponsavelEm ? ` · OK ${formatarDataCompleta(a.consentimentoResponsavelEm, { fuso: FUSO_BRASILIA })}` : ''}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex rounded-full bg-alta px-2.5 py-0.5 text-[0.75rem] font-bold text-suave">18+</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-forte">{a.instrumentos.join(', ')}</div>
                      <div className="text-[0.8rem] text-suave">
                        {a.bandas.length > 0
                          ? `Bandas: ${a.bandas.map(b => b.titulo).join(', ')}`
                          : a.estouDisponivelAtivo
                            ? 'Sem banda · Estou disponível ativo'
                            : 'Sem banda'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmarReset(a)}
                          className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-bold text-forte hover:bg-alta"
                        >
                          Senha temporária
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmarDesv(a)}
                          className="btn-tactil min-h-[44px] rounded-lg border border-erro/35 bg-erro-tint px-3 text-[0.82rem] font-bold text-erro hover:bg-erro/20"
                        >
                          Desvincular
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="grid gap-3 rounded-xl border border-borda bg-superficie p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[1.1rem] font-bold text-forte">Equipe com acesso ao painel /escola</h2>
            <button
              type="button"
              onClick={() => setModalAddGestor(true)}
              className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-3.5 text-[0.84rem] font-bold text-sobre-marca hover:bg-marca-forte"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Adicionar gestor
            </button>
          </div>
          {gestores.map(g => {
            const qtdNaEscola = gestores.filter(x => x._escolaId === g._escolaId).length;
            return (
            <div key={`${g._escolaId}-${g.usuarioId}`} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-borda px-3.5 py-3">
              <div>
                {multi && (
                  <span className="mb-1 inline-flex rounded-full bg-azul-tint px-2 py-0.5 text-[0.75rem] font-bold text-azul">
                    {g._escolaNome}
                  </span>
                )}
                <strong className="block text-forte">{g.nome}</strong>
                <span className="text-[0.82rem] text-suave">{g.email}</span>
              </div>
              <button
                type="button"
                disabled={qtdNaEscola <= 1}
                title={qtdNaEscola <= 1 ? 'A escola precisa manter pelo menos um gestor ativo' : undefined}
                onClick={() => setConfirmarRemGestor(g)}
                className="btn-tactil min-h-[44px] rounded-lg border border-erro/35 bg-erro-tint px-3 text-[0.82rem] font-bold text-erro disabled:opacity-45"
              >
                Remover
              </button>
            </div>
            );
          })}
        </div>
      )}

      {modalCad && (
        <ModalCadastrarAluno
          escolaId={escolaPrincipal.id}
          escolas={escolas}
          aoFechar={() => setModalCad(false)}
          aoCriarComSenha={info => setSenhaGerada(info)}
        />
      )}

      {modalVinc && (
        <ModalEscola
          titulo="Vincular conta já existente"
          aoFechar={() => { setModalVinc(false); setEscolaDestinoModal(''); }}
          onSubmit={e => { e.preventDefault(); if (multi && !escolaDestinoModal) return; vincMut.mutate(); }}
          rodape={
            <>
              <button type="button" onClick={() => { setModalVinc(false); setEscolaDestinoModal(''); }} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte">Cancelar</button>
              <button type="submit" disabled={vincMut.isPending || (multi && !escolaDestinoModal)} className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca disabled:opacity-50">
                {vincMut.isPending ? 'Vinculando...' : 'Vincular à escola'}
              </button>
            </>
          }
        >
          <p className="m-0 text-[0.84rem] text-suave">Use quando o músico já tem conta no Garage Rock. Ele passa a enxergar as salas desta escola imediatamente.</p>
          {multi && <SeletorEscolaDestino escolas={escolas} valor={escolaDestinoModal} aoMudar={setEscolaDestinoModal} />}
          <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
            <span>E-mail da conta existente</span>
            <input type="email" required value={emailVinc} onChange={e => setEmailVinc(e.target.value)} placeholder="musico@exemplo.com" className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
          </label>
        </ModalEscola>
      )}

      {modalAddGestor && (
        <ModalEscola
          titulo="Adicionar gestor da escola"
          aoFechar={() => { setModalAddGestor(false); setEscolaDestinoModal(''); }}
          onSubmit={e => { e.preventDefault(); if (multi && !escolaDestinoModal) return; addGestorMut.mutate(); }}
          rodape={
            <>
              <button type="button" onClick={() => { setModalAddGestor(false); setEscolaDestinoModal(''); }} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte">Cancelar</button>
              <button type="submit" disabled={addGestorMut.isPending || (multi && !escolaDestinoModal)} className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca disabled:opacity-50">
                {addGestorMut.isPending ? 'Adicionando...' : 'Adicionar gestor'}
              </button>
            </>
          }
        >
          <p className="m-0 text-[0.84rem] text-suave">Informe o e-mail de uma conta adulta (18+) já cadastrada no Garage Rock.</p>
          {multi && <SeletorEscolaDestino escolas={escolas} valor={escolaDestinoModal} aoMudar={setEscolaDestinoModal} />}
          <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
            <span>E-mail da conta</span>
            <input type="email" required value={emailGestor} onChange={e => setEmailGestor(e.target.value)} placeholder="secretaria@escola.com" className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
          </label>
        </ModalEscola>
      )}

      {confirmarReset && (
        <ModalConfirmacaoEscola
          titulo={`Gerar senha temporária para ${confirmarReset.nome}?`}
          mensagem={`Uma senha de uso único (válida por 30 minutos) será gerada para ${confirmarReset.email}.`}
          aviso="As sessões ativas desse aluno em outros aparelhos serão encerradas até ele definir uma nova senha."
          textoConfirmar="Gerar senha temporária"
          carregando={resetMut.isPending}
          aoCancelar={() => setConfirmarReset(null)}
          aoConfirmar={() => resetMut.mutate(confirmarReset)}
        />
      )}

      {confirmarDesv && (
        <ModalConfirmacaoEscola
          titulo={`Desvincular ${confirmarDesv.nome}?`}
          mensagem={confirmarDesv.faixaEtaria === 'menor'
            ? `Ao desvincular ${confirmarDesv.nome}, caso fique sem nenhuma escola vinculada, esta conta juvenil será pausada automaticamente.`
            : `${confirmarDesv.nome} perderá acesso às salas de ${confirmarDesv._escolaNome}. A conta e as bandas continuam ativas.`}
          aviso={confirmarDesv.faixaEtaria === 'menor' ? 'As sessões ativas desta conta -18 serão encerradas imediatamente se esta for a última escola vinculada.' : undefined}
          textoConfirmar="Desvincular aluno"
          perigo
          carregando={desvMut.isPending}
          aoCancelar={() => setConfirmarDesv(null)}
          aoConfirmar={() => desvMut.mutate(confirmarDesv)}
        />
      )}

      {confirmarRemGestor && (
        <ModalConfirmacaoEscola
          titulo={`Remover ${confirmarRemGestor.nome} da equipe?`}
          mensagem={`${confirmarRemGestor.nome} (${confirmarRemGestor.email}) perderá acesso ao painel administrativo de ${confirmarRemGestor._escolaNome}.`}
          textoConfirmar="Remover gestor"
          perigo
          carregando={remGestorMut.isPending}
          aoCancelar={() => setConfirmarRemGestor(null)}
          aoConfirmar={() => remGestorMut.mutate(confirmarRemGestor)}
        />
      )}

      {senhaGerada && (
        <ModalSenhaTemporaria
          nome={senhaGerada.nome}
          email={senhaGerada.email}
          motivo={senhaGerada.motivo}
          senha={senhaGerada.senha}
          validadeTexto={senhaGerada.validadeTexto}
          aoFechar={() => setSenhaGerada(null)}
        />
      )}

      {modalCsv && (
        <ModalImportarAlunosCsv
          escolaId={escolaPrincipal.id}
          escolas={escolas}
          aoFechar={() => setModalCsv(false)}
          aoConcluir={res => setResultadoLote(res)}
        />
      )}

      {resultadoLote && (
        <ModalResultadoImportacao
          resultado={resultadoLote}
          aoFechar={() => setResultadoLote(null)}
        />
      )}
    </div>
  );
}
