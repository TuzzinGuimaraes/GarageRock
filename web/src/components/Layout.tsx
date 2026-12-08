// Moldura principal Violeta Palco: cabeçalho limpo com monograma GR e 4 abas inferiores com badges reativos.
import { useEffect, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, Home, MessageSquare, Music2 } from 'lucide-react';
import { api, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { Avatar } from './Avatar.tsx';
import { SkeletonPagina } from './Skeleton.tsx';
import type { Contagens } from '@shared/tipos';

export function Layout() {
  const { usuario } = useSessao();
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
    if (p === '/' || (p.startsWith('/anuncio/') && !p.endsWith('/editar'))) return 'mural';
    if (p.startsWith('/avisos')) return 'avisos';
    if (p.startsWith('/conversa')) return 'conversas';
    if (p.startsWith('/meus-anuncios') || p === '/publicar' || p.endsWith('/editar')) return 'meus';
    return null;
  })();

  return (
    <>
      <a href="#conteudo" className="sr-only focus:not-sr-only">Ir para o conteúdo</a>

      <header className="sticky top-0 z-20 border-b border-borda bg-nav/95 pb-2 pl-4 pr-3 pt-[max(8px,env(safe-area-inset-top))] backdrop-blur">
        <div className="mx-auto flex max-w-[520px] items-center justify-between gap-2">
          <Link to="/" className="flex min-h-10 items-center gap-2 text-forte no-underline">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-marca text-[0.78rem] font-extrabold tracking-tight text-sobre-marca">
              GR
            </span>
            <span className="text-[1.08rem] font-bold tracking-tight">Garage Rock</span>
          </Link>

          {usuario ? (
            <Link
              to="/perfil"
              aria-label={`Meu perfil (${usuario.nome})`}
              className="btn-tactil flex min-h-10 items-center gap-2 rounded-full border border-borda bg-superficie py-0.5 pl-1 pr-3 text-[0.86rem] font-semibold text-forte no-underline"
            >
              <Avatar pessoa={usuario} tamanho="pequeno" />
              <span aria-hidden="true" className="max-w-[110px] truncate">{usuario.nome}</span>
            </Link>
          ) : (
            <Link
              to="/entrar"
              className="btn-tactil flex min-h-9 items-center rounded-lg bg-marca px-3.5 text-[0.86rem] font-bold text-sobre-marca no-underline"
            >
              Entrar
            </Link>
          )}
        </div>
      </header>

      <main
        id="conteudo"
        tabIndex={-1}
        className="mx-auto max-w-[520px] px-4 pb-[calc(var(--abas)+36px+env(safe-area-inset-bottom))]"
      >
        <Outlet />
      </main>

      <nav
        aria-label="Navegação principal"
        className="fixed bottom-0 left-0 right-0 z-20 border-t border-borda bg-nav pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-[520px] grid-cols-4">
          <Aba to="/" ativa={abaAtiva === 'mural'} icone={<Home className="h-[20px] w-[20px]" />} rotulo="Mural" />
          <Aba to="/avisos" ativa={abaAtiva === 'avisos'} icone={<Bell className="h-[20px] w-[20px]" />} rotulo="Avisos" badge={contagens?.naoLidos || 0} />
          <Aba to="/conversas" ativa={abaAtiva === 'conversas'} icone={<MessageSquare className="h-[20px] w-[20px]" />} rotulo="Conversas" badge={contagens?.conversasNaoLidas || 0} />
          <Aba to="/meus-anuncios" ativa={abaAtiva === 'meus'} icone={<Music2 className="h-[20px] w-[20px]" />} rotulo="Minha banda" />
        </div>
      </nav>
    </>
  );
}

function Aba({ to, ativa, icone, rotulo, badge = 0 }: { to: string; ativa: boolean; icone: ReactNode; rotulo: string; badge?: number }) {
  return (
    <Link
      to={to}
      aria-current={ativa ? 'page' : undefined}
      className={`relative flex min-h-[var(--abas)] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[0.72rem] no-underline transition-colors ${
        ativa ? 'font-bold text-marca-texto' : 'font-medium text-suave hover:text-forte'
      }`}
    >
      <span aria-hidden="true">{icone}</span>
      <span className="whitespace-nowrap">{rotulo}</span>
      {badge > 0 && (
        <span className="absolute left-[calc(50%+6px)] top-1.5 min-w-[18px] rounded-full bg-marca px-1.5 text-center text-[0.68rem] font-bold leading-[18px] text-sobre-marca">
          {badge > 99 ? '99+' : badge}
          <span className="sr-only"> não lidos</span>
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
