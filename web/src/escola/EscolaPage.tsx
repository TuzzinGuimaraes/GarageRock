// Painel administrativo da Escola parceira (/escola, desktop web, lazy-loaded fora do <Layout>, ADR 0004).
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  Disc3,
  Download,
  LayoutDashboard,
  LogOut,
  Moon,
  Music2,
  Plus,
  Printer,
  Shield,
  Sun,
  Users
} from 'lucide-react';
import { gerarCsvRelatorioMensal } from '@shared/escola-csv';
import type { EscolaResumo, ReservaEscola, SalaEscola, VisaoGeralEscola } from '@shared/tipos';
import { chaveDoDia, deslocarMes, formatarDataHoraCurta, FUSO_BRASILIA, nomeDoMes, partesDoInstante } from '@shared/tempo';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAtualizarSessao, useSessao } from '../lib/sessao.ts';
import { useTema } from '../lib/tema.tsx';
import { useAppUi } from '../lib/toast.tsx';
import { Rodape } from '../components/Rodape.tsx';
import { ModalBloqueioSala, ModalFormSala, SecaoSalas } from './SecaoSalas.tsx';
import { ModalCadastrarAluno, ModalSenhaTemporaria, SecaoAlunosEquipe, type InfoSenhaTemporaria } from './SecaoAlunosEquipe.tsx';
import { CartaoReservaEscola, ModalRecusarReserva, SecaoAgenda, SecaoReservas } from './SecaoReservasAgenda.tsx';
import { SecaoBandasEscola } from './SecaoBandasEscola.tsx';
import { baixarArquivoCsv } from './ModalImportarCsv.tsx';
import { FiltroMultiEscolas, type ComEscola } from './FiltroMultiEscolas.tsx';

type FiltroStatusReservaUrl = 'pendente' | 'aprovada' | 'recusada' | 'todas';
type FiltroComparecimentoUrl = 'sem-registro';

interface ExtrasNavegacaoEscola {
  escolaId?: number;
  escolaIds?: number[];
  semana?: string;
  mes?: string;
  status?: FiltroStatusReservaUrl;
  comparecimento?: FiltroComparecimentoUrl;
}

type SecaoId = 'visao' | 'reservas' | 'agenda' | 'salas' | 'bandas' | 'alunos';

interface VisaoAgregada {
  mesIso: string;
  mesReferencia: string;
  metricas: VisaoGeralEscola['metricas'];
  pendentes: ComEscola<ReservaEscola>[];
  pendentesComparecimento: number;
  reservasMes: ComEscola<ReservaEscola>[];
  usoPorSala: ComEscola<VisaoGeralEscola['usoPorSala'][number]>[];
  alunosDisponiveis: ComEscola<VisaoGeralEscola['alunosDisponiveis'][number]>[];
  brutas: { escolaNome: string; visao: VisaoGeralEscola }[];
}

function ultimos12Meses(): { iso: string; rotulo: string }[] {
  const atual = partesDoInstante(Date.now(), { fuso: FUSO_BRASILIA });
  return Array.from({ length: 12 }, (_, i) => {
    const { ano, mes } = deslocarMes(atual.ano, atual.mes, -i);
    return {
      iso: `${ano}-${String(mes).padStart(2, '0')}`,
      rotulo: `${nomeDoMes(mes)} ${ano}`
    };
  });
}

function agregarVisoes(listas: { escola: EscolaResumo; dados: VisaoGeralEscola }[]): VisaoAgregada {
  const base = listas[0].dados;
  const zero: VisaoGeralEscola['metricas'] = {
    totalAlunos: 0,
    alunosAdultos: 0,
    alunosMenores: 0,
    bandasComAlunos: 0,
    alunosEmBandas: 0,
    ensaiosMesTotal: 0,
    ensaiosAprovadosMes: 0,
    ensaiosRealizadosMes: 0,
    ensaiosPendentesMes: 0,
    ensaiosRecusadosMes: 0,
    ensaiosCompareceramMes: 0,
    ensaiosNaoCompareceramMes: 0,
    ensaiosSemRegistroMes: 0,
    taxaComparecimentoMes: null,
    salasAtivas: 0,
    salasTotal: 0,
    horasReservadasMes: 0,
    horasEfetivasMes: 0
  };
  let pendentesComparecimento = 0;
  for (const { dados } of listas) {
    const m = dados.metricas;
    zero.totalAlunos += m.totalAlunos;
    zero.alunosAdultos += m.alunosAdultos;
    zero.alunosMenores += m.alunosMenores;
    zero.bandasComAlunos += m.bandasComAlunos;
    zero.alunosEmBandas += m.alunosEmBandas;
    zero.ensaiosMesTotal += m.ensaiosMesTotal;
    zero.ensaiosAprovadosMes += m.ensaiosAprovadosMes;
    zero.ensaiosRealizadosMes += m.ensaiosRealizadosMes;
    zero.ensaiosPendentesMes += m.ensaiosPendentesMes;
    zero.ensaiosRecusadosMes += m.ensaiosRecusadosMes;
    zero.ensaiosCompareceramMes += m.ensaiosCompareceramMes;
    zero.ensaiosNaoCompareceramMes += m.ensaiosNaoCompareceramMes;
    zero.ensaiosSemRegistroMes += m.ensaiosSemRegistroMes;
    zero.salasAtivas += m.salasAtivas;
    zero.salasTotal += m.salasTotal;
    zero.horasReservadasMes = Math.round((zero.horasReservadasMes + m.horasReservadasMes) * 10) / 10;
    zero.horasEfetivasMes = Math.round((zero.horasEfetivasMes + m.horasEfetivasMes) * 10) / 10;
    pendentesComparecimento += dados.pendentesComparecimento;
  }
  const totalComp = zero.ensaiosCompareceramMes + zero.ensaiosNaoCompareceramMes;
  zero.taxaComparecimentoMes = totalComp > 0 ? Math.round((zero.ensaiosCompareceramMes / totalComp) * 100) : null;
  return {
    mesIso: base.mesIso,
    mesReferencia: base.mesReferencia,
    metricas: zero,
    pendentes: listas
      .flatMap(({ escola, dados }) => dados.pendentes.map(r => ({ ...r, _escolaId: escola.id, _escolaNome: escola.nome })))
      .sort((a, b) => a.dataInicio - b.dataInicio),
    pendentesComparecimento,
    reservasMes: listas
      .flatMap(({ escola, dados }) => dados.reservasMes.map(r => ({ ...r, _escolaId: escola.id, _escolaNome: escola.nome })))
      .sort((a, b) => a.dataInicio - b.dataInicio),
    usoPorSala: listas
      .flatMap(({ escola, dados }) => dados.usoPorSala.map(s => ({ ...s, _escolaId: escola.id, _escolaNome: escola.nome })))
      .sort((a, b) => b.horasMes - a.horasMes),
    alunosDisponiveis: listas
      .flatMap(({ escola, dados }) => dados.alunosDisponiveis.map(a => ({ ...a, _escolaId: escola.id, _escolaNome: escola.nome }))),
    brutas: listas.map(({ escola, dados }) => ({ escolaNome: escola.nome, visao: dados }))
  };
}

export function EscolaPage() {
  const { usuario } = useSessao();
  const ehAdmin = usuario?.papel === 'admin';
  const atualizarSessao = useAtualizarSessao();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const { efetivo: temaEfetivo, definirPreferencia: definirTema } = useTema();
  const [params, setParams] = useSearchParams();

  const minhasQuery = useQuery({
    queryKey: qk.escolaMinhas,
    queryFn: () => api.get<EscolaResumo[]>('/api/escola/minhas'),
    enabled: Boolean(usuario)
  });

  const escolas = minhasQuery.data || [];
  const escolasSelecionadas: EscolaResumo[] = (() => {
    if (!escolas.length) return [];
    if (ehAdmin) {
      const paramMulti = params.get('escolas') || params.get('escola') || '';
      const ids = paramMulti.split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
      if (ids.length > 0) {
        const filtradas = escolas.filter(e => ids.includes(e.id));
        if (filtradas.length > 0) return filtradas;
      }
      return escolas;
    }
    const escolaParam = Number(params.get('escola')) || 0;
    const unica = escolas.find(e => e.id === escolaParam) ?? escolas[0];
    return unica ? [unica] : [];
  })();

  const escolaAtiva = escolasSelecionadas[0] ?? null;
  const idsKey = escolasSelecionadas.map(e => e.id).join(',');
  const secaoParam = params.get('secao') as SecaoId | null;
  const secao: SecaoId = (['visao', 'reservas', 'agenda', 'salas', 'bandas', 'alunos'] as const).includes(secaoParam as SecaoId)
    ? (secaoParam as SecaoId)
    : 'visao';
  const semanaIso = params.get('semana') || chaveDoDia(Date.now(), { fuso: FUSO_BRASILIA });
  const opcoesMes = ultimos12Meses();
  const mesParam = params.get('mes') || '';
  const mesIso = opcoesMes.some(m => m.iso === mesParam) ? mesParam : opcoesMes[0].iso;

  const irPara = (novaSecao: SecaoId, extras?: ExtrasNavegacaoEscola) => {
    const next = new URLSearchParams(params);
    next.set('secao', novaSecao);
    if (ehAdmin) {
      if (extras?.escolaIds) {
        if (extras.escolaIds.length === escolas.length || extras.escolaIds.length === 0) next.delete('escolas');
        else next.set('escolas', extras.escolaIds.join(','));
      } else if (params.get('escola') && !params.get('escolas')) {
        if (escolasSelecionadas.length > 0 && escolasSelecionadas.length < escolas.length) {
          next.set('escolas', escolasSelecionadas.map(e => e.id).join(','));
        }
      }
      next.delete('escola');
    } else if (extras?.escolaId) {
      next.set('escola', String(extras.escolaId));
    } else if (escolaAtiva) {
      next.set('escola', String(escolaAtiva.id));
    }
    if (extras?.semana) next.set('semana', extras.semana);
    if (extras?.mes) {
      if (extras.mes === opcoesMes[0].iso) next.delete('mes');
      else next.set('mes', extras.mes);
    }
    if (extras?.status) next.set('status', extras.status);
    else if (novaSecao !== 'reservas') next.delete('status');
    if (extras?.comparecimento) next.set('comparecimento', extras.comparecimento);
    else if (novaSecao !== 'reservas') next.delete('comparecimento');
    setParams(next);
  };

  const visaoQuery = useQuery({
    queryKey: ['escola', 'multi', idsKey, 'visao-geral', mesIso],
    queryFn: async () => {
      const listas = await Promise.all(
        escolasSelecionadas.map(async e => ({
          escola: e,
          dados: await api.get<VisaoGeralEscola>(`/api/escola/${e.id}/visao-geral?mes=${mesIso}`)
        }))
      );
      return agregarVisoes(listas);
    },
    placeholderData: keepPreviousData,
    enabled: escolasSelecionadas.length > 0
  });

  const sair = async () => {
    await api.post('/api/sair');
    qc.clear();
    await atualizarSessao();
    navigate('/entrar', { replace: true });
  };

  if (minhasQuery.isLoading) {
    return (
      <div className="min-h-screen bg-fundo p-8">
        <div className="mx-auto grid max-w-[1180px] gap-4">
          <div className="h-8 w-56 animate-pulse rounded-lg bg-alta" />
          <div className="grid grid-cols-4 gap-3">
            {[1, 2, 3, 4].map(i => <div key={i} className="h-28 animate-pulse rounded-xl border border-borda bg-superficie" />)}
          </div>
        </div>
      </div>
    );
  }

  if (minhasQuery.isError) {
    return (
      <main className="mx-auto grid max-w-[540px] gap-4 px-6 py-20 text-center">
        <div className="grid justify-items-center gap-3 rounded-xl border-2 border-dashed border-borda bg-superficie p-8">
          <span className="rounded-full bg-erro-tint px-3 py-1 text-[0.78rem] font-bold text-erro">Erro ao carregar dados</span>
          <h1 className="font-display text-[1.45rem] font-bold text-forte">Não foi possível conectar ao servidor</h1>
          <p className="m-0 text-[0.88rem] text-suave">{erroDe(minhasQuery.error)}</p>
          <button type="button" onClick={() => void minhasQuery.refetch()} className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca">
            Tentar novamente
          </button>
        </div>
      </main>
    );
  }

  if (!escolaAtiva) {
    if (ehAdmin) {
      return (
        <main className="mx-auto grid max-w-[540px] gap-4 px-6 py-20 text-center">
          <div className="grid justify-items-center gap-3 rounded-xl border-2 border-dashed border-borda bg-superficie p-8">
            <h1 className="font-display text-[1.45rem] font-bold text-forte">Nenhuma escola parceira cadastrada</h1>
            <p className="m-0 text-[0.88rem] text-suave">
              Cadastre a primeira escola em Administração para acompanhar salas, alunos e reservas aqui.
            </p>
            <Link to="/admin?aba=escolas" className="btn-tactil inline-flex min-h-[44px] items-center rounded-lg bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca no-underline">
              Ir para Escolas
            </Link>
          </div>
        </main>
      );
    }
    return (
      <main className="mx-auto grid max-w-[540px] gap-4 px-6 py-20 text-center">
        <div className="grid justify-items-center gap-3 rounded-xl border-2 border-dashed border-borda bg-superficie p-8">
          <span className="rounded-full bg-erro-tint px-3 py-1 text-[0.78rem] font-bold text-erro">403 · Acesso restrito</span>
          <h1 className="font-display text-[1.45rem] font-bold text-forte">Painel exclusivo da gestão da escola</h1>
          <p className="m-0 text-[0.88rem] text-suave">
            Sua conta não possui permissão de Gestor em nenhuma Escola parceira. Se você trabalha na secretaria, peça acesso ao responsável pelo Garage Rock.
          </p>
          <Link to="/" className="btn-tactil inline-flex min-h-[44px] items-center rounded-lg bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca no-underline">
            Voltar ao app do músico
          </Link>
        </div>
      </main>
    );
  }

  const qtdPendentes = visaoQuery.data?.pendentes.length ?? 0;
  const totalSalas = visaoQuery.data?.metricas.salasTotal;
  const totalBandas = visaoQuery.data?.metricas.bandasComAlunos;
  const totalAlunos = visaoQuery.data?.metricas.totalAlunos;

  const itensMenu: { id: SecaoId; rotulo: string; icone: React.ReactNode; badge?: number; destaque?: boolean }[] = [
    { id: 'visao', rotulo: 'Visão geral', icone: <LayoutDashboard className="h-[18px] w-[18px]" aria-hidden="true" /> },
    { id: 'reservas', rotulo: 'Reservas', icone: <CheckSquare className="h-[18px] w-[18px]" aria-hidden="true" />, badge: qtdPendentes, destaque: true },
    { id: 'agenda', rotulo: 'Agenda das salas', icone: <CalendarDays className="h-[18px] w-[18px]" aria-hidden="true" /> },
    { id: 'salas', rotulo: 'Salas', icone: <Music2 className="h-[18px] w-[18px]" aria-hidden="true" />, badge: totalSalas },
    { id: 'bandas', rotulo: 'Bandas', icone: <Disc3 className="h-[18px] w-[18px]" aria-hidden="true" />, badge: totalBandas },
    { id: 'alunos', rotulo: 'Alunos & Equipe', icone: <Users className="h-[18px] w-[18px]" aria-hidden="true" />, badge: totalAlunos }
  ];

  return (
    <div className="grid min-h-screen bg-fundo text-texto lg:grid-cols-[264px_minmax(0,1fr)] print:block">
      <aside aria-label="Navegação do painel da escola" className="no-print flex flex-col gap-4 border-b border-borda bg-nav px-4 py-5 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-marca font-display text-[1rem] font-extrabold text-sobre-marca">
              GR
            </span>
            <div>
              <span className="block text-[1rem] font-extrabold leading-tight text-forte">Garage Rock</span>
              <span className="block text-[0.78rem] text-suave">{ehAdmin ? 'Painel das escolas' : 'Painel da Escola'}</span>
            </div>
          </div>
          <button
            type="button"
            aria-label={temaEfetivo === 'escuro' ? 'Usar tema claro' : 'Usar tema escuro'}
            onClick={() => definirTema(temaEfetivo === 'escuro' ? 'claro' : 'escuro')}
            className="btn-tactil grid h-[44px] w-[44px] place-items-center rounded-lg border border-borda bg-superficie text-forte hover:bg-alta"
          >
            {temaEfetivo === 'escuro' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>

        {ehAdmin ? (
          <FiltroMultiEscolas
            todas={escolas}
            selecionadasIds={escolasSelecionadas.map(e => e.id)}
            aoMudar={ids => irPara(secao, { escolaIds: ids })}
          />
        ) : (
          <label className="grid gap-1">
            <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Escola ativa</span>
            <select
              aria-label="Escolher escola"
              title={escolaAtiva.nome}
              value={escolaAtiva.id}
              onChange={e => irPara(secao, { escolaId: Number(e.target.value) })}
              className="min-h-[44px] w-full truncate rounded-lg border border-borda bg-superficie px-2.5 text-[0.86rem] font-bold text-forte"
            >
              {escolas.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
          </label>
        )}

        <nav className="grid gap-1">
          {itensMenu.map(item => {
            const ativo = secao === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={ativo ? 'page' : undefined}
                onClick={() => irPara(item.id)}
                className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-[0.9rem] transition-colors ${
                  ativo
                    ? 'border-marca/35 bg-marca-tint font-bold text-marca-texto'
                    : 'border-transparent bg-transparent font-semibold text-texto hover:bg-alta'
                }`}
              >
                <span className="inline-flex min-w-0 items-center gap-2.5">
                  {item.icone}
                  <span className="truncate">{item.rotulo}</span>
                </span>
                {typeof item.badge === 'number' && (item.destaque ? item.badge > 0 : true) && (
                  <span className={`rounded-full px-2 py-0.5 text-[0.75rem] font-bold ${
                    item.destaque ? 'bg-marca text-sobre-marca' : 'bg-alta text-suave'
                  }`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto grid gap-2 border-t border-borda pt-3">
          <div className="text-[0.82rem] text-suave">
            <strong className="block text-[0.88rem] text-forte">{usuario?.nome}</strong>
            {ehAdmin
              ? `Admin · ${escolasSelecionadas.length} escola(s)`
              : `Gestor · ${escolaAtiva.regiao}`}
          </div>
          {ehAdmin && (
            <Link
              to="/admin?aba=escolas"
              className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-borda bg-superficie px-3 text-[0.84rem] font-bold text-forte no-underline hover:bg-alta"
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
              Cadastro de escolas
            </Link>
          )}
          <Link
            to="/"
            className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-borda bg-superficie px-3 text-[0.84rem] font-bold text-forte no-underline hover:bg-alta"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Abrir app do músico
          </Link>
          <button
            type="button"
            onClick={() => void sair()}
            className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-borda bg-superficie px-3 text-[0.84rem] font-bold text-forte hover:bg-alta"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sair da conta
          </button>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-col">
        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 lg:px-8">
          {secao === 'visao' && (
            <SecaoVisaoGeral
              escolas={escolasSelecionadas}
              visaoQuery={visaoQuery}
              mesIso={mesIso}
              opcoesMes={opcoesMes}
              aoMudarMes={novo => irPara('visao', { mes: novo })}
              aoIr={irPara}
              avisar={avisar}
            />
          )}
          {secao === 'reservas' && <SecaoReservas escolas={escolasSelecionadas} />}
          {secao === 'agenda' && (
            <SecaoAgenda
              escolas={escolasSelecionadas}
              semanaIso={semanaIso}
              aoMudarSemana={nova => irPara('agenda', { semana: nova })}
            />
          )}
          {secao === 'salas' && <SecaoSalas escolas={escolasSelecionadas} />}
          {secao === 'bandas' && <SecaoBandasEscola escolas={escolasSelecionadas} />}
          {secao === 'alunos' && <SecaoAlunosEquipe escolas={escolasSelecionadas} />}
        </main>
        <Rodape />
      </div>
    </div>
  );
}

function SecaoVisaoGeral({
  escolas,
  visaoQuery,
  mesIso,
  opcoesMes,
  aoMudarMes,
  aoIr,
  avisar
}: {
  escolas: EscolaResumo[];
  visaoQuery: ReturnType<typeof useQuery<VisaoAgregada>>;
  mesIso: string;
  opcoesMes: { iso: string; rotulo: string }[];
  aoMudarMes: (mes: string) => void;
  aoIr: (secao: SecaoId, extras?: Pick<ExtrasNavegacaoEscola, 'status' | 'comparecimento'>) => void;
  avisar: (msg: string, erro?: boolean) => void;
}) {
  const qc = useQueryClient();
  const multi = escolas.length > 1;
  const escolaPrincipal = escolas[0];
  const idsKey = escolas.map(e => e.id).join(',');
  const [modalCadAluno, setModalCadAluno] = useState(false);
  const [modalNovaSala, setModalNovaSala] = useState(false);
  const [modalBloq, setModalBloq] = useState(false);
  const [recusarAlvo, setRecusarAlvo] = useState<ComEscola<ReservaEscola> | null>(null);
  const [senhaGerada, setSenhaGerada] = useState<InfoSenhaTemporaria | null>(null);

  const salasQuery = useQuery({
    queryKey: ['escola', 'multi', idsKey, 'salas'],
    queryFn: async () => {
      const listas = await Promise.all(
        escolas.map(async e => {
          const itens = await api.get<SalaEscola[]>(`/api/escola/${e.id}/salas`);
          return itens.map(s => ({ ...s, _escolaId: e.id, _escolaNome: e.nome }));
        })
      );
      return listas.flat();
    },
    enabled: escolas.length > 0
  });

  const aprovarMut = useMutation({
    mutationFn: ({ escolaId, ensaioId }: { escolaId: number; ensaioId: number }) =>
      api.post(`/api/escola/${escolaId}/reservas/${ensaioId}/aprovar`),
    onSuccess: () => {
      avisar('Reserva aprovada! Aviso enviado aos integrantes da banda.');
      qc.invalidateQueries({ queryKey: ['escola'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  if (visaoQuery.isLoading) {
    return (
      <div className="grid gap-4">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-alta" />
        <div className="grid gap-3 md:grid-cols-4">
          {[1, 2, 3, 4].map(i => <div key={i} className="h-28 animate-pulse rounded-xl border border-borda bg-superficie" />)}
        </div>
      </div>
    );
  }

  if (visaoQuery.isError || !visaoQuery.data) {
    return (
      <div className="grid justify-items-center gap-3 rounded-xl border-2 border-dashed border-borda bg-superficie p-8 text-center">
        <strong className="text-forte">Não foi possível carregar a visão geral</strong>
        <button type="button" onClick={() => void visaoQuery.refetch()} className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca">
          Tentar novamente
        </button>
      </div>
    );
  }

  const dados = visaoQuery.data;
  const m = dados.metricas;
  const salas = salasQuery.data || [];
  const maxHoras = Math.max(1, ...dados.usoPorSala.map(s => s.horasMes));
  const escolaVazia = m.salasTotal === 0 && m.totalAlunos === 0;

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.65rem] font-bold leading-tight text-forte">Visão geral</h1>
          <p className="mt-1 text-[0.9rem] text-suave">
            {multi
              ? `${escolas.length} escolas filtradas · ${dados.mesReferencia}`
              : `${escolaPrincipal.nome} · ${escolaPrincipal.regiao} · ${dados.mesReferencia}`}
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <select
            aria-label="Mês de referência"
            value={mesIso}
            onChange={e => aoMudarMes(e.target.value)}
            className="min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.86rem] font-bold text-forte"
          >
            {opcoesMes.map(op => <option key={op.iso} value={op.iso}>{op.rotulo}</option>)}
          </select>
          {!escolaVazia && (
            <>
              <button
                type="button"
                onClick={() => {
                  baixarArquivoCsv(gerarCsvRelatorioMensal(dados.brutas), `relatorio-escola-${dados.mesIso}.csv`);
                  avisar('Relatório CSV exportado.');
                }}
                className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3.5 text-[0.86rem] font-bold text-forte hover:bg-alta"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3.5 text-[0.86rem] font-bold text-forte hover:bg-alta"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Imprimir / Salvar PDF
              </button>
            </>
          )}
          <button
            type="button"
            disabled={!salas.length}
            onClick={() => setModalBloq(true)}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3.5 text-[0.86rem] font-bold text-forte hover:bg-alta disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Bloquear horário
          </button>
          <button
            type="button"
            onClick={() => setModalCadAluno(true)}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Cadastrar aluno
          </button>
        </div>
      </div>

      {escolaVazia ? (
        <div className="grid justify-items-center gap-3 rounded-xl border-2 border-dashed border-borda bg-superficie px-6 py-12 text-center">
          <h2 className="font-display text-[1.35rem] font-bold text-forte">Bem-vinda ao Painel da Escola</h2>
          <p className="m-0 max-w-[460px] text-[0.9rem] text-suave">
            Comece cadastrando a primeira sala de ensaio e vinculando os primeiros alunos para receber pedidos pelo app.
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-2.5">
            <button type="button" onClick={() => setModalNovaSala(true)} className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Cadastrar primeira sala
            </button>
            <button type="button" onClick={() => setModalCadAluno(true)} className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-4 text-[0.88rem] font-bold text-forte hover:bg-alta">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Cadastrar primeiro aluno
            </button>
          </div>
        </div>
      ) : (
        <>
          <section aria-label="Indicadores da escola" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-borda bg-superficie p-4">
              <div className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Alunos vinculados</div>
              <div className="my-1 font-display text-[1.8rem] font-bold text-forte">{m.totalAlunos}</div>
              <div className="text-[0.82rem] text-suave">{m.alunosAdultos} adultos · {m.alunosMenores} juvenis (-18)</div>
            </div>
            <div className="rounded-xl border border-borda bg-superficie p-4">
              <div className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Bandas com alunos</div>
              <div className="my-1 font-display text-[1.8rem] font-bold text-forte">{m.bandasComAlunos}</div>
              <div className="text-[0.82rem] text-suave">{m.alunosEmBandas} aluno(s) em bandas ativas</div>
            </div>
            <div className="rounded-xl border border-borda bg-superficie p-4">
              <div className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Ensaios no mês</div>
              <div className="my-1 flex flex-wrap items-baseline gap-2">
                <span className="font-display text-[1.8rem] font-bold text-forte">{m.ensaiosMesTotal}</span>
                {m.taxaComparecimentoMes !== null && (
                  <span className="rounded-full bg-ok-tint px-2 py-0.5 text-[0.75rem] font-bold text-ok">
                    {m.taxaComparecimentoMes}% comparecimento
                  </span>
                )}
              </div>
              <div className="text-[0.82rem] text-suave">
                {m.ensaiosCompareceramMes} compareceram · {m.ensaiosNaoCompareceramMes} falta(s) · {m.ensaiosSemRegistroMes} sem registro
              </div>
              <div className="mt-0.5 text-[0.78rem] text-suave">
                {m.ensaiosAprovadosMes} aprovados · {m.ensaiosPendentesMes} aguardando · {m.ensaiosRecusadosMes} recusado(s)
              </div>
            </div>
            <div className="rounded-xl border border-borda bg-superficie p-4">
              <div className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Salas ativas</div>
              <div className="my-1 font-display text-[1.8rem] font-bold text-forte">{m.salasAtivas}/{m.salasTotal}</div>
              <div className="text-[0.82rem] text-suave">
                {m.horasEfetivasMes !== m.horasReservadasMes
                  ? `${m.horasEfetivasMes} h efetivas / ${m.horasReservadasMes} h reservadas`
                  : `${m.horasReservadasMes} h reservadas no mês`}
              </div>
            </div>
          </section>

          {dados.pendentesComparecimento > 0 && (
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-aviso/35 bg-aviso-tint px-4 py-3 text-[0.86rem]">
              <div className="flex items-center gap-2 font-semibold text-aviso">
                <AlertTriangle className="h-4 w-4 flex-none" aria-hidden="true" />
                <span>
                  {dados.pendentesComparecimento} {dados.pendentesComparecimento === 1 ? 'reserva encerrada aguarda' : 'reservas encerradas aguardam'} registro de comparecimento.
                </span>
              </div>
              <button
                type="button"
                onClick={() => aoIr('reservas', { status: 'aprovada', comparecimento: 'sem-registro' })}
                className="btn-tactil min-h-[44px] rounded-lg border border-aviso/40 bg-superficie px-3.5 text-[0.82rem] font-bold text-forte hover:bg-alta"
              >
                Registrar agora
              </button>
            </div>
          )}

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <section className="no-print grid gap-3 rounded-xl border border-borda bg-superficie p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[1.12rem] font-bold text-forte">Aguardando aprovação ({dados.pendentes.length})</h2>
                <button type="button" onClick={() => aoIr('reservas')} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-bold text-forte hover:bg-alta">
                  Ver todas
                </button>
              </div>
              {dados.pendentes.length > 0 ? (
                <div className="grid gap-3">
                  {dados.pendentes.slice(0, 4).map(r => (
                    <CartaoReservaEscola
                      key={r.id}
                      r={r}
                      escolaId={r._escolaId}
                      escolaNome={multi ? r._escolaNome : undefined}
                      aprovando={aprovarMut.isPending}
                      aoAprovar={id => aprovarMut.mutate({ escolaId: r._escolaId, ensaioId: id })}
                      aoRecusar={() => setRecusarAlvo(r)}
                    />
                  ))}
                </div>
              ) : (
                <div className="grid justify-items-center gap-1 rounded-xl border-2 border-dashed border-borda px-4 py-8 text-center">
                  <strong className="text-forte">Tudo em dia!</strong>
                  <span className="text-[0.84rem] text-suave">Nenhum pedido de sala aguardando resposta.</span>
                </div>
              )}
            </section>

            <div className="grid gap-4">
              <section className="grid gap-3 rounded-xl border border-borda bg-superficie p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-[1.12rem] font-bold text-forte">Uso das salas no mês</h2>
                  <button type="button" onClick={() => aoIr('agenda')} className="no-print btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-bold text-forte hover:bg-alta">
                    Grade semanal
                  </button>
                </div>
                {dados.usoPorSala.length > 0 ? dados.usoPorSala.map(s => (
                  <div key={`${s._escolaId}-${s.salaId}`} className="grid gap-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[0.84rem]">
                      <span className="font-bold text-forte">
                        {s.nome}{' '}
                        {multi && <span className="rounded-full bg-azul-tint px-2 py-0.5 text-[0.75rem] text-azul">{s._escolaNome}</span>}{' '}
                        {!s.ativa && <span className="rounded-full bg-alta px-2 py-0.5 text-[0.75rem] text-suave">Inativa</span>}
                      </span>
                      <span className="text-suave">
                        {s.faltasMes > 0 ? (
                          <>
                            <strong className="text-forte">{s.horasEfetivasMes} h efetivas</strong> / {s.horasMes} h ({s.ensaiosMes}) ·{' '}
                            <span className="font-semibold text-erro">{s.faltasMes} {s.faltasMes === 1 ? 'falta' : 'faltas'}</span>
                          </>
                        ) : (
                          `${s.horasMes} h (${s.ensaiosMes})`
                        )}
                      </span>
                    </div>
                    <div className="relative h-2.5 overflow-hidden rounded-full bg-alta">
                      <div className="absolute inset-y-0 left-0 rounded-full bg-marca/30" style={{ width: `${Math.round((s.horasMes / maxHoras) * 100)}%` }} />
                      <div className="relative h-full rounded-full bg-marca" style={{ width: `${Math.round((s.horasEfetivasMes / maxHoras) * 100)}%` }} />
                    </div>
                  </div>
                )) : <p className="m-0 text-[0.84rem] text-suave">Cadastre salas para acompanhar o uso mensal.</p>}
              </section>

              <section className="no-print grid gap-3 rounded-xl border border-borda bg-superficie p-4">
                <h2 className="font-display text-[1.12rem] font-bold text-forte">
                  Alunos disponíveis para banda ({dados.alunosDisponiveis.length})
                </h2>
                <p className="m-0 text-[0.8rem] text-suave">
                  Mostra apenas alunos adultos da escola que ativaram &quot;Estou disponível&quot; no app.
                </p>
                {dados.alunosDisponiveis.length > 0 ? (
                  <div className="grid gap-2">
                    {dados.alunosDisponiveis.map(a => (
                      <div key={`${a._escolaId}-${a.usuarioId}`} className="flex items-start justify-between gap-2 rounded-lg border border-borda p-2.5">
                        <div>
                          {multi && <span className="mb-1 inline-flex rounded-full bg-azul-tint px-2 py-0.5 text-[0.75rem] font-bold text-azul">{a._escolaNome}</span>}
                          <strong className="block text-[0.9rem] text-forte">{a.nome}</strong>
                          <span className="block text-[0.8rem] text-suave">{a.instrumentos.join(', ')} · {a.nivel}</span>
                          {a.disponibilidade.length > 0 && (
                            <span className="block text-[0.78rem] text-suave">{a.disponibilidade.join(' · ')}</span>
                          )}
                        </div>
                        <span className="rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-ok">Disponível</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-[0.84rem] text-suave">Nenhum aluno marcou &quot;Estou disponível&quot; no momento.</p>
                )}
              </section>
            </div>
          </div>

          <section aria-label="Reservas do mês" className="grid gap-3 rounded-xl border border-borda bg-superficie p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-[1.12rem] font-bold text-forte">
                Reservas de {dados.mesReferencia} ({dados.reservasMes.length})
              </h2>
            </div>
            {dados.reservasMes.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border border-borda">
                <table className="w-full border-collapse text-left text-[0.84rem]">
                  <caption className="sr-only">Reservas de sala em {dados.mesReferencia}</caption>
                  <thead>
                    <tr className="border-b border-borda bg-alta text-[0.75rem] font-bold uppercase tracking-wider text-suave">
                      <th scope="col" className="px-3 py-2">Data/Hora</th>
                      {multi && <th scope="col" className="px-3 py-2">Escola</th>}
                      <th scope="col" className="px-3 py-2">Sala</th>
                      <th scope="col" className="px-3 py-2">Banda / Ensaio</th>
                      <th scope="col" className="px-3 py-2">Duração</th>
                      <th scope="col" className="px-3 py-2">Situação</th>
                      <th scope="col" className="px-3 py-2">Comparecimento</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.reservasMes.map(r => {
                      const encerrada = r.dataInicio + r.duracaoMin * 60_000 <= Date.now();
                      return (
                        <tr key={r.id} className="border-b border-borda/60 last:border-b-0">
                          <td className="whitespace-nowrap px-3 py-2 font-semibold text-forte">
                            {formatarDataHoraCurta(r.dataInicio, { fuso: FUSO_BRASILIA })}
                          </td>
                          {multi && <td className="px-3 py-2 text-suave">{r._escolaNome}</td>}
                          <td className="px-3 py-2 text-forte">{r.salaNome}</td>
                          <td className="px-3 py-2">
                            <strong className="text-forte">{r.bandaTitulo}</strong>
                            <span className="text-suave"> · {r.titulo}</span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-suave">{r.duracaoMin} min</td>
                          <td className="px-3 py-2">
                            {r.status === 'aprovada' && <span className="rounded-full bg-ok-tint px-2 py-0.5 text-[0.75rem] font-bold text-ok">Aprovada</span>}
                            {r.status === 'pendente' && <span className="rounded-full bg-aviso-tint px-2 py-0.5 text-[0.75rem] font-bold text-aviso">Aguardando aprovação</span>}
                            {r.status === 'recusada' && <span className="rounded-full bg-erro-tint px-2 py-0.5 text-[0.75rem] font-bold text-erro">Recusada</span>}
                          </td>
                          <td className="px-3 py-2">
                            {r.comparecimento === 'compareceu' && (
                              <span className="rounded-full bg-ok-tint px-2 py-0.5 text-[0.75rem] font-bold text-ok">Compareceu</span>
                            )}
                            {r.comparecimento === 'nao_compareceu' && (
                              <span className="rounded-full bg-erro-tint px-2 py-0.5 text-[0.75rem] font-bold text-erro">Não compareceu</span>
                            )}
                            {r.comparecimento === null && r.status === 'aprovada' && encerrada && (
                              <span className="rounded-full bg-aviso-tint px-2 py-0.5 text-[0.75rem] font-bold text-aviso">Sem registro</span>
                            )}
                            {r.comparecimento === null && r.status === 'aprovada' && !encerrada && (
                              <span className="text-[0.8rem] text-suave">Previsto</span>
                            )}
                            {r.status !== 'aprovada' && <span className="text-suave">—</span>}
                            {r.comparecimentoObs && (
                              <span className="mt-0.5 block text-[0.76rem] text-suave">{r.comparecimentoObs}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="m-0 text-[0.84rem] text-suave">Nenhuma reserva registrada neste mês.</p>
            )}
          </section>
        </>
      )}

      {modalCadAluno && (
        <ModalCadastrarAluno
          escolaId={escolaPrincipal.id}
          escolas={escolas}
          aoFechar={() => setModalCadAluno(false)}
          aoCriarComSenha={info => setSenhaGerada(info)}
        />
      )}
      {modalNovaSala && (
        <ModalFormSala
          escolaId={escolaPrincipal.id}
          escolas={escolas}
          aoFechar={() => setModalNovaSala(false)}
        />
      )}
      {modalBloq && <ModalBloqueioSala escolaId={escolaPrincipal.id} salas={salas} aoFechar={() => setModalBloq(false)} />}
      {recusarAlvo && (
        <ModalRecusarReserva
          escolaId={recusarAlvo._escolaId}
          reserva={recusarAlvo}
          salasAtivas={salas.filter(s => s.ativa && s._escolaId === recusarAlvo._escolaId)}
          aoFechar={() => setRecusarAlvo(null)}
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
    </div>
  );
}
