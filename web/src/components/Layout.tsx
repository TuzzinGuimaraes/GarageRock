// Moldura principal identidade Disco & Capa: cabeçalho com monograma GR + sino de Avisos + perfil, e 5 abas inferiores.
import { useEffect, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, Building2, CalendarDays, Compass, Home, LogIn, MessageSquare, Music2, Shield, UserPlus } from 'lucide-react';
import { api, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { Avatar } from './Avatar.tsx';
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
    if (p.startsWith('/admin')) return 'admin';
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
  const itensAdmin = itensAdministrativos(usuario);

  return (
    <>
      <a href="#conteudo" className="sr-only focus:not-sr-only">Ir para o conteúdo</a>

      <header className={`sticky top-0 z-20 border-b ${trocaDeSenhaObrigatoria ? '' : 'lg:hidden'} border-borda bg-nav/95 pb-2 pl-4 pr-3 pt-[max(8px,env(safe-area-inset-top))] backdrop-blur`}>
        <div className="mx-auto flex max-w-[520px] items-center justify-between gap-2">
          <Link to="/" className="flex min-h-[44px] items-center gap-2 text-forte no-underline">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-marca text-[0.78rem] font-extrabold tracking-tight text-sobre-marca">
              GR
            </span>
            <span className="text-[1.08rem] font-bold tracking-tight">Garage Rock</span>
          </Link>

          {trocaDeSenhaObrigatoria ? null : usuario ? (
            <div className="flex items-center gap-2">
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
              <Link
                to="/perfil"
                aria-label={`Meu perfil (${usuario.nome})`}
                className="btn-tactil flex min-h-[44px] items-center gap-2 rounded-full border border-borda bg-superficie py-0.5 pl-1.5 pr-3.5 text-[0.84rem] font-semibold text-forte no-underline"
              >
                <Avatar pessoa={usuario} tamanho="pequeno" />
                <span aria-hidden="true" className="max-w-[96px] truncate">{usuario.nome}</span>
              </Link>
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
        {!trocaDeSenhaObrigatoria && itensAdmin.length > 0 && (
          <nav
            aria-label="Navegação administrativa"
            className="mx-auto mt-2 flex max-w-[520px] items-center gap-2 border-t border-borda pt-2"
          >
            <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Gestão</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {itensAdmin.map(i => (
                <Link
                  key={i.id}
                  to={i.to}
                  aria-current={abaAtiva === i.id ? 'page' : undefined}
                  className={`btn-tactil flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-[0.84rem] no-underline transition-colors ${
                    abaAtiva === i.id
                      ? 'border-marca bg-marca-tint font-bold text-marca-texto'
                      : 'border-borda bg-superficie font-semibold text-forte'
                  }`}
                >
                  <span aria-hidden="true">{i.icone}</span>
                  <span>{i.rotulo}</span>
                </Link>
              ))}
            </div>
          </nav>
        )}
      </header>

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

function itensAdministrativos(usuario: ReturnType<typeof useSessao>['usuario']) {
  if (!usuario) return [];
  const lista: { to: string; id: 'admin' | 'escola'; rotulo: string; icone: ReactNode }[] = [];
  if (usuario.papel === 'admin') {
    lista.push({ to: '/admin', id: 'admin', rotulo: 'Administração', icone: <Shield className="h-5 w-5" /> });
  }
  if (usuario.ehGestorEscola) {
    lista.push({ to: '/escola', id: 'escola', rotulo: 'Painel da escola', icone: <Building2 className="h-5 w-5" /> });
  }
  return lista;
}

type ContagensBarra = { avisos: number; ensaios: number; conversas: number };

// Barra lateral do desktop (a partir de 1024 px); abaixo disso a navegação é a de abas no rodapé.
function BarraLateral({ abaAtiva, contagens }: { abaAtiva: string | null; contagens: ContagensBarra }) {
  const { usuario } = useSessao();
  const ehMenor = usuario?.faixaEtaria === 'menor';
  const itensAdmin = itensAdministrativos(usuario);
  const itens: { to: string; id: string; rotulo: string; icone: ReactNode; badge?: number; logado?: boolean; soAdulto?: boolean }[] = [
    { to: '/', id: 'inicio', rotulo: 'Início', icone: <Home className="h-5 w-5" />, logado: true },
    { to: '/ensaios', id: 'ensaios', rotulo: 'Ensaios', icone: <CalendarDays className="h-5 w-5" />, badge: contagens.ensaios, logado: true },
    { to: '/mural', id: 'mural', rotulo: 'Mural', icone: <Compass className="h-5 w-5" />, soAdulto: true },
    { to: '/conversas', id: 'conversas', rotulo: 'Conversas', icone: <MessageSquare className="h-5 w-5" />, badge: contagens.conversas, logado: true, soAdulto: true },
    { to: '/meus-anuncios', id: 'bandas', rotulo: 'Minha banda', icone: <Music2 className="h-5 w-5" />, logado: true },
    { to: '/avisos', id: 'avisos', rotulo: 'Avisos', icone: <Bell className="h-5 w-5" />, badge: contagens.avisos, logado: true }
  ];
  return (
    <aside className="fixed bottom-0 left-0 top-0 z-20 hidden w-[var(--lateral)] flex-col gap-1 border-r border-borda bg-nav px-3 py-4 lg:flex">
      <Link to="/" className="mb-4 flex min-h-[44px] items-center gap-2 px-2 text-forte no-underline">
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
      {itensAdmin.length > 0 && (
        <div className="mt-3 border-t border-borda pt-3">
          <p className="mb-1.5 px-3 text-[0.75rem] font-bold uppercase tracking-wider text-suave">
            Gestão
          </p>
          <nav aria-label="Navegação administrativa" className="grid gap-1">
            {itensAdmin.map(i => (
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
              </Link>
            ))}
          </nav>
        </div>
      )}
      <div className="mt-auto grid gap-2">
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
