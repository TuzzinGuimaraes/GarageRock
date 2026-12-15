// Moldura principal identidade Disco & Capa: cabeçalho com monograma GR + sino de Avisos + perfil, e 5 abas inferiores.
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, Building2, CalendarDays, ChevronDown, Compass, Home, LayoutDashboard, LogIn, MessageSquare, Music2, Shield, UserPlus } from 'lucide-react';
import { api, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { Avatar } from './Avatar.tsx';
import { Folha } from './Folha.tsx';
import { SkeletonPagina } from './Skeleton.tsx';
import type { Contagens } from '@shared/tipos';

// Páginas com lista e detalhe lado a lado usam a largura toda no desktop (ADR 0004); as demais ficam em coluna de leitura.
const ROTAS_LARGAS = /^\/(ensaios|meus-anuncios\/[^/]+)\/?$/;

// Formulários com rodapé de ação próprio: a barra de abas sai para não cobrir os botões (ADR 0004).
const ROTAS_SEM_ABAS = /^\/(cadastro|entrar|publicar|bem-vindo|estou-disponivel)\/?$/;

export function Layout() {
  const { usuario, trocaDeSenhaObrigatoria } = useSessao();
  const location = useLocation();
  const navigate = useNavigate();
  const [folhaGestaoAberta, setFolhaGestaoAberta] = useState(false);

  const { data: contagens } = useQuery({
    queryKey: qk.contagens,
    queryFn: () => api.get<Contagens>('/api/avisos/contagem'),
    enabled: Boolean(usuario),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true
  });

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data?.tipo === 'abrir' && typeof e.data.url === 'string' && e.data.url.startsWith('/')) {
        navigate(e.data.url);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [navigate]);

  useEffect(() => {
    if (!location.pathname.startsWith('/conversa/')) window.scrollTo(0, 0);
  }, [location.pathname]);

  const abaAtiva = (() => {
    const p = location.pathname;
    if (p === '/') return usuario ? 'inicio' : 'mural';
    if (p.startsWith('/ensaios')) return 'ensaios';
    if (p.startsWith('/mural') || (p.startsWith('/anuncio/') && !p.endsWith('/editar'))) return 'mural';
    if (p.startsWith('/conversa')) return 'conversas';
    if (p.startsWith('/meus-anuncios') || p === '/publicar' || p.endsWith('/editar')) return 'bandas';
    if (p.startsWith('/avisos')) return 'avisos';
    if (p.startsWith('/admin')) {
      const aba = new URLSearchParams(location.search).get('aba');
      return aba === 'moderacao' ? 'admin-moderacao' : 'admin-escolas';
    }
    if (p.startsWith('/escola')) return 'escola';
    if (p === '/entrar') return 'entrar';
    if (p.startsWith('/cadastro')) return 'cadastro';
    return null;
  })();

  if (trocaDeSenhaObrigatoria && location.pathname !== '/nova-senha') return <Navigate to="/nova-senha" replace />;

  const largo = ROTAS_LARGAS.test(location.pathname);
  const semAbas = ROTAS_SEM_ABAS.test(location.pathname);
  const avisosBadge = contagens?.naoLidos || 0;
  const ensaiosBadge = contagens?.ensaiosPendentes || 0;
  const ehAdmin = usuario?.papel === 'admin';
  const temGestao = Boolean(ehAdmin || usuario?.ehGestorEscola);
  const emRotaGestao = abaAtiva === 'admin-escolas' || abaAtiva === 'admin-moderacao' || abaAtiva === 'escola';

  return (
    <>
      <a href="#conteudo" className="sr-only focus:not-sr-only">Ir para o conteúdo</a>

      <header className={`sticky top-0 z-20 border-b ${trocaDeSenhaObrigatoria ? '' : 'lg:hidden'} border-borda bg-nav/95 pb-2 pl-4 pr-3 pt-[max(8px,env(safe-area-inset-top))] backdrop-blur`}>
        <div className="mx-auto flex max-w-[520px] items-center justify-between gap-2">
          <Link to="/" className="flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap text-forte no-underline">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-marca text-[0.78rem] font-extrabold tracking-tight text-sobre-marca">
              GR
            </span>
            <span className="text-[1.08rem] font-bold tracking-tight">Garage Rock</span>
          </Link>

          {trocaDeSenhaObrigatoria ? null : usuario ? (
            <div className="flex shrink-0 items-center gap-1.5">
              {temGestao && (
                <button
                  type="button"
                  aria-label="Gestão"
                  aria-haspopup="dialog"
                  aria-expanded={folhaGestaoAberta}
                  onClick={() => setFolhaGestaoAberta(true)}
                  className={`btn-tactil grid h-[44px] w-[44px] place-items-center rounded-full border transition-colors ${
                    emRotaGestao
                      ? 'border-marca bg-marca-tint text-marca-texto'
                      : 'border-borda bg-superficie text-forte'
                  }`}
                >
                  {ehAdmin
                    ? <Shield className="h-[18px] w-[18px]" aria-hidden="true" />
                    : <Building2 className="h-[18px] w-[18px]" aria-hidden="true" />}
                </button>
              )}
              <Link
                to="/avisos"
                aria-label={avisosBadge > 0 ? `Avisos (${avisosBadge} não lidos)` : 'Avisos'}
                className={`btn-tactil relative grid h-[44px] w-[44px] place-items-center rounded-full border no-underline transition-colors ${
                  abaAtiva === 'avisos'
                    ? 'border-marca bg-marca-tint text-marca-texto'
                    : 'border-borda bg-superficie text-forte'
                }`}
              >
                <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
                {avisosBadge > 0 && (
                  <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-marca px-1 text-center text-[0.75rem] font-bold leading-[18px] text-sobre-marca">
                    {avisosBadge > 99 ? '99+' : avisosBadge}
                  </span>
                )}
              </Link>
              {temGestao ? (
                <Link
                  to="/perfil"
                  aria-label={`Meu perfil (${usuario.nome})`}
                  className="btn-tactil grid h-[44px] w-[44px] place-items-center rounded-full border border-borda bg-superficie text-forte no-underline"
                >
                  <Avatar pessoa={usuario} tamanho="pequeno" />
                </Link>
              ) : (
                <Link
                  to="/perfil"
                  aria-label={`Meu perfil (${usuario.nome})`}
                  className="btn-tactil flex min-h-[44px] items-center gap-2 rounded-full border border-borda bg-superficie py-0.5 pl-1.5 pr-3.5 text-[0.84rem] font-semibold text-forte no-underline"
                >
                  <Avatar pessoa={usuario} tamanho="pequeno" />
                  <span aria-hidden="true" className="max-w-[96px] truncate">{usuario.nome}</span>
                </Link>
              )}
            </div>
          ) : (
            <Link
              to="/entrar"
              className="btn-tactil flex min-h-[44px] items-center rounded-lg bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca no-underline"
            >
              Entrar
            </Link>
          )}
        </div>
      </header>

      {folhaGestaoAberta && temGestao && (
        <Folha titulo="Gestão" compacta aoFechar={() => setFolhaGestaoAberta(false)}>
          <nav aria-label="Navegação administrativa" className="grid gap-2">
            {ehAdmin ? (
              <>
                <Link
                  to="/admin"
                  onClick={() => setFolhaGestaoAberta(false)}
                  aria-current={abaAtiva === 'admin-escolas' ? 'page' : undefined}
                  className={`btn-tactil flex min-h-[46px] items-center justify-between rounded-xl border px-3.5 text-[0.9rem] font-bold no-underline ${
                    abaAtiva === 'admin-escolas' ? 'border-marca bg-marca-tint text-marca-texto' : 'border-borda bg-superficie text-forte'
                  }`}
                >
                  <span className="flex items-center gap-2.5"><Building2 className="h-5 w-5" aria-hidden="true" />Escolas</span>
                  <span className="text-[0.8rem] font-medium text-suave">Cadastro</span>
                </Link>
                <Link
                  to="/escola"
                  onClick={() => setFolhaGestaoAberta(false)}
                  aria-current={abaAtiva === 'escola' ? 'page' : undefined}
                  className={`btn-tactil flex min-h-[46px] items-center justify-between rounded-xl border px-3.5 text-[0.9rem] font-bold no-underline ${
                    abaAtiva === 'escola' ? 'border-marca bg-marca-tint text-marca-texto' : 'border-borda bg-superficie text-forte'
                  }`}
                >
                  <span className="flex items-center gap-2.5"><LayoutDashboard className="h-5 w-5" aria-hidden="true" />Painel das escolas</span>
                  <span className="text-[0.8rem] font-medium text-suave">Multi-escola</span>
                </Link>
                <Link
                  to="/admin?aba=moderacao"
                  onClick={() => setFolhaGestaoAberta(false)}
                  aria-current={abaAtiva === 'admin-moderacao' ? 'page' : undefined}
                  className={`btn-tactil flex min-h-[46px] items-center justify-between rounded-xl border px-3.5 text-[0.9rem] font-bold no-underline ${
                    abaAtiva === 'admin-moderacao' ? 'border-marca bg-marca-tint text-marca-texto' : 'border-borda bg-superficie text-forte'
                  }`}
                >
                  <span className="flex items-center gap-2.5"><Shield className="h-5 w-5" aria-hidden="true" />Moderação</span>
                  <span className="text-[0.8rem] font-medium text-suave">Denúncias</span>
                </Link>
              </>
            ) : (
              <Link
                to="/escola"
                onClick={() => setFolhaGestaoAberta(false)}
                aria-current={abaAtiva === 'escola' ? 'page' : undefined}
                className={`btn-tactil flex min-h-[46px] items-center gap-2.5 rounded-xl border px-3.5 text-[0.9rem] font-bold no-underline ${
                  abaAtiva === 'escola' ? 'border-marca bg-marca-tint text-marca-texto' : 'border-borda bg-superficie text-forte'
                }`}
              >
                <Building2 className="h-5 w-5" aria-hidden="true" />
                <span>Painel da escola</span>
              </Link>
            )}
          </nav>
        </Folha>
      )}

      <main
        id="conteudo"
        tabIndex={-1}
        className={`px-4 ${semAbas ? 'pb-[calc(136px+env(safe-area-inset-bottom))]' : 'pb-[calc(var(--abas)+36px+env(safe-area-inset-bottom))] lg:pb-10'} lg:px-8 ${trocaDeSenhaObrigatoria ? '' : 'lg:ml-[var(--lateral)]'}`}
      >
        <div className={`mx-auto max-w-[520px] ${largo ? 'lg:max-w-[1200px]' : 'lg:max-w-[760px]'}`}>
          <Outlet />
        </div>
      </main>

      {!trocaDeSenhaObrigatoria && <BarraLateral
        abaAtiva={abaAtiva}
        contagens={{ avisos: avisosBadge, ensaios: ensaiosBadge, conversas: contagens?.conversasNaoLidas || 0 }}
      />}

      {!trocaDeSenhaObrigatoria && !semAbas && (
        <nav
          aria-label="Navegação principal"
          className="fixed bottom-0 left-0 right-0 z-20 border-t border-borda bg-nav pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          {usuario ? (
            usuario.faixaEtaria === 'menor' ? (
              <div className="mx-auto grid max-w-[520px] grid-cols-3">
                <Aba to="/" ativa={abaAtiva === 'inicio'} icone={<Home className="h-[19px] w-[19px]" />} rotulo="Início" />
                <Aba to="/ensaios" ativa={abaAtiva === 'ensaios'} icone={<CalendarDays className="h-[19px] w-[19px]" />} rotulo="Ensaios" badge={ensaiosBadge} />
                <Aba to="/meus-anuncios" ativa={abaAtiva === 'bandas'} icone={<Music2 className="h-[19px] w-[19px]" />} rotulo="Bandas" />
              </div>
            ) : (
              <div className="mx-auto grid max-w-[520px] grid-cols-5">
                <Aba to="/" ativa={abaAtiva === 'inicio'} icone={<Home className="h-[19px] w-[19px]" />} rotulo="Início" />
                <Aba to="/ensaios" ativa={abaAtiva === 'ensaios'} icone={<CalendarDays className="h-[19px] w-[19px]" />} rotulo="Ensaios" badge={ensaiosBadge} />
                <Aba to="/mural" ativa={abaAtiva === 'mural'} icone={<Compass className="h-[19px] w-[19px]" />} rotulo="Mural" />
                <Aba to="/conversas" ativa={abaAtiva === 'conversas'} icone={<MessageSquare className="h-[19px] w-[19px]" />} rotulo="Conversas" badge={contagens?.conversasNaoLidas || 0} />
                <Aba to="/meus-anuncios" ativa={abaAtiva === 'bandas'} icone={<Music2 className="h-[19px] w-[19px]" />} rotulo="Bandas" />
              </div>
            )
          ) : (
            // Visitante: só o que funciona sem conta (Mural) e os dois caminhos para ter uma.
            <div className="mx-auto grid max-w-[520px] grid-cols-3">
              <Aba to="/mural" ativa={abaAtiva === 'mural'} icone={<Compass className="h-[19px] w-[19px]" />} rotulo="Mural" />
              <Aba to="/entrar" ativa={abaAtiva === 'entrar'} icone={<LogIn className="h-[19px] w-[19px]" />} rotulo="Entrar" />
              <Aba to="/cadastro" ativa={abaAtiva === 'cadastro'} icone={<UserPlus className="h-[19px] w-[19px]" />} rotulo="Criar conta" />
            </div>
          )}
        </nav>
      )}
    </>
  );
}

type ContagensBarra = { avisos: number; ensaios: number; conversas: number };

// Barra lateral do desktop (a partir de 1024 px); abaixo disso a navegação é a de abas no rodapé.
function BarraLateral({ abaAtiva, contagens }: { abaAtiva: string | null; contagens: ContagensBarra }) {
  const { usuario } = useSessao();
  const ehMenor = usuario?.faixaEtaria === 'menor';
  const ehAdmin = usuario?.papel === 'admin';
  const temGestao = Boolean(ehAdmin || usuario?.ehGestorEscola);
  const emRotaAdmin = abaAtiva === 'admin-escolas' || abaAtiva === 'admin-moderacao' || abaAtiva === 'escola';
  const [adminAberto, setAdminAberto] = useState(emRotaAdmin);
  const submenuAdminId = useId();

  const itens: { to: string; id: string; rotulo: string; icone: ReactNode; badge?: number; logado?: boolean; soAdulto?: boolean }[] = [
    { to: '/', id: 'inicio', rotulo: 'Início', icone: <Home className="h-5 w-5" />, logado: true },
    { to: '/ensaios', id: 'ensaios', rotulo: 'Ensaios', icone: <CalendarDays className="h-5 w-5" />, badge: contagens.ensaios, logado: true },
    { to: '/mural', id: 'mural', rotulo: 'Mural', icone: <Compass className="h-5 w-5" />, soAdulto: true },
    { to: '/conversas', id: 'conversas', rotulo: 'Conversas', icone: <MessageSquare className="h-5 w-5" />, badge: contagens.conversas, logado: true, soAdulto: true },
    { to: '/meus-anuncios', id: 'bandas', rotulo: 'Bandas', icone: <Music2 className="h-5 w-5" />, logado: true },
    { to: '/avisos', id: 'avisos', rotulo: 'Avisos', icone: <Bell className="h-5 w-5" />, badge: contagens.avisos, logado: true }
  ];
  return (
    <aside className="fixed bottom-0 left-0 top-0 z-20 hidden w-[var(--lateral)] flex-col gap-1 overflow-y-auto border-r border-borda bg-nav px-3 py-4 lg:flex">
      <Link to="/" className="mb-4 flex min-h-[44px] shrink-0 items-center gap-2 px-2 text-forte no-underline">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-marca text-[0.8rem] font-extrabold tracking-tight text-sobre-marca">GR</span>
        <span className="text-[1.1rem] font-bold tracking-tight">Garage Rock</span>
      </Link>
      <nav aria-label="Navegação lateral" className="grid gap-1">
        {itens.filter(i => (!i.logado || usuario) && (!i.soAdulto || !ehMenor)).map(i => (
          <Link
            key={i.id}
            to={i.to}
            aria-current={abaAtiva === i.id ? 'page' : undefined}
            className={`relative flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-[0.92rem] no-underline transition-colors ${
              abaAtiva === i.id ? 'bg-marca-tint font-bold text-marca-texto' : 'font-medium text-suave hover:bg-alta hover:text-forte'
            }`}
          >
            <span aria-hidden="true">{i.icone}</span>
            <span>{i.rotulo}</span>
            {(i.badge || 0) > 0 && (
              <span className="ml-auto min-w-[20px] rounded-full bg-marca px-1.5 text-center text-[0.75rem] font-bold leading-5 text-sobre-marca">
                {(i.badge || 0) > 99 ? '99+' : i.badge}
                <span className="sr-only"> pendentes</span>
              </span>
            )}
          </Link>
        ))}
      </nav>
      {temGestao && (
        <div className="mt-auto grid gap-1 rounded-xl border border-borda bg-superficie p-2">
          <p className="px-2 pb-0.5 text-[0.75rem] font-bold uppercase tracking-wider text-suave">
            Gestão
          </p>
          <nav aria-label="Navegação administrativa" className="grid gap-0.5">
            {ehAdmin ? (
              <>
                <button
                  type="button"
                  aria-expanded={adminAberto}
                  aria-controls={submenuAdminId}
                  onClick={() => setAdminAberto(v => !v)}
                  className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[0.9rem] transition-colors ${
                    emRotaAdmin && !adminAberto
                      ? 'bg-marca-tint font-bold text-marca-texto'
                      : emRotaAdmin
                        ? 'font-bold text-forte hover:bg-alta'
                        : 'font-semibold text-suave hover:bg-alta hover:text-forte'
                  }`}
                >
                  <Shield className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>Administração</span>
                  <ChevronDown className={`ml-auto h-4 w-4 shrink-0 transition-transform ${adminAberto ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                {adminAberto && (
                  <div id={submenuAdminId} className="ml-3.5 grid gap-0.5 border-l-2 border-borda pl-2.5">
                    <Link
                      to="/admin"
                      aria-current={abaAtiva === 'admin-escolas' ? 'page' : undefined}
                      className={`flex min-h-[44px] items-center rounded-xl px-2.5 text-[0.86rem] no-underline transition-colors ${
                        abaAtiva === 'admin-escolas' ? 'bg-marca-tint font-bold text-marca-texto' : 'font-medium text-suave hover:bg-alta hover:text-forte'
                      }`}
                    >
                      Escolas
                    </Link>
                    <Link
                      to="/escola"
                      aria-current={abaAtiva === 'escola' ? 'page' : undefined}
                      className={`flex min-h-[44px] items-center rounded-xl px-2.5 text-[0.86rem] no-underline transition-colors ${
                        abaAtiva === 'escola' ? 'bg-marca-tint font-bold text-marca-texto' : 'font-medium text-suave hover:bg-alta hover:text-forte'
                      }`}
                    >
                      Painel das escolas
                    </Link>
                    <Link
                      to="/admin?aba=moderacao"
                      aria-current={abaAtiva === 'admin-moderacao' ? 'page' : undefined}
                      className={`flex min-h-[44px] items-center rounded-xl px-2.5 text-[0.86rem] no-underline transition-colors ${
                        abaAtiva === 'admin-moderacao' ? 'bg-marca-tint font-bold text-marca-texto' : 'font-medium text-suave hover:bg-alta hover:text-forte'
                      }`}
                    >
                      Moderação
                    </Link>
                  </div>
                )}
              </>
            ) : (
              <Link
                to="/escola"
                aria-current={abaAtiva === 'escola' ? 'page' : undefined}
                className={`flex min-h-[44px] items-center gap-2.5 rounded-xl px-2.5 text-[0.9rem] no-underline transition-colors ${
                  abaAtiva === 'escola' ? 'bg-marca-tint font-bold text-marca-texto' : 'font-semibold text-suave hover:bg-alta hover:text-forte'
                }`}
              >
                <Building2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>Painel da escola</span>
              </Link>
            )}
          </nav>
        </div>
      )}
      <div className={`${temGestao ? 'mt-2' : 'mt-auto'} grid shrink-0 gap-2`}>
        {usuario ? (
          <Link
            to="/perfil"
            aria-label={`Meu perfil (${usuario.nome})`}
            className="btn-tactil flex min-h-[44px] items-center gap-2 rounded-xl border border-borda bg-superficie px-2 text-[0.88rem] font-semibold text-forte no-underline"
          >
            <Avatar pessoa={usuario} tamanho="pequeno" />
            <span aria-hidden="true" className="truncate">{usuario.nome}</span>
          </Link>
        ) : (
          <div className="grid gap-2">
            <Link to="/entrar" className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl bg-marca px-3.5 text-[0.9rem] font-bold text-sobre-marca no-underline">
              Entrar
            </Link>
            <Link to="/cadastro" className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-superficie px-3.5 text-[0.9rem] font-bold text-forte no-underline">
              Criar conta
            </Link>
          </div>
        )}
      </div>
    </aside>
  );
}

function Aba({ to, ativa, icone, rotulo, badge = 0 }: { to: string; ativa: boolean; icone: ReactNode; rotulo: string; badge?: number }) {
  return (
    <Link
      to={to}
      aria-current={ativa ? 'page' : undefined}
      className={`relative flex min-h-[var(--abas)] flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[0.75rem] no-underline transition-colors ${
        ativa ? 'font-bold text-marca-texto' : 'font-medium text-suave hover:text-forte'
      }`}
    >
      <span aria-hidden="true">{icone}</span>
      <span className="whitespace-nowrap">{rotulo}</span>
      {badge > 0 && (
        <span className="absolute left-[calc(50%+6px)] top-1.5 min-w-[18px] rounded-full bg-marca px-1 text-center text-[0.75rem] font-bold leading-[18px] text-sobre-marca">
          {badge > 99 ? '99+' : badge}
          <span className="sr-only"> pendentes</span>
        </span>
      )}
    </Link>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { usuario, carregando } = useSessao();
  const location = useLocation();
  if (carregando) return <SkeletonPagina />;
  if (!usuario) {
    const volta = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/entrar?volta=${volta}`} replace />;
  }
  return <>{children}</>;
}
