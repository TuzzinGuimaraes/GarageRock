// Moldura principal: cabeçalho fixo, Outlet com scroll imediato e 4 abas inferiores com badges reativos.
import { useEffect, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, FileEdit, LayoutGrid, MessageSquare } from 'lucide-react';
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

  // Navegação quando o usuário clica numa notificação push (postMessage do Service Worker).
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

  // Volta ao topo ao mudar de tela (exceto dentro de conversa, que controla sua própria rolagem).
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
      <header className="sticky top-0 z-10 bg-tinta pb-1.5 pl-4 pr-3 pt-[max(6px,env(safe-area-inset-top))] text-papel">
        <div className="mx-auto flex max-w-[520px] items-center justify-between gap-2">
          <Link to="/" className="font-condensada flex min-h-11 items-center text-[1.45rem] font-black tracking-[-0.01em] text-papel no-underline">
            Garage Rock
          </Link>
          {usuario ? (
            <Link
              to="/perfil"
              aria-label={`Meu perfil (${usuario.nome})`}
              className="btn-tactil flex min-h-11 items-center gap-2 rounded-full border border-white/40 py-0.5 pl-[3px] pr-3.5 font-bold text-papel no-underline"
            >
              <Avatar pessoa={usuario} />
              <span aria-hidden="true">Meu perfil</span>
            </Link>
          ) : (
            <Link
              to="/entrar"
              className="btn-tactil flex min-h-11 items-center rounded-full border border-white/40 px-4 font-bold text-papel no-underline"
            >
              Entrar
            </Link>
          )}
        </div>
      </header>

      <main
        id="conteudo"
        tabIndex={-1}
        className="mx-auto max-w-[520px] px-4 pb-[calc(var(--abas)+24px+env(safe-area-inset-bottom))]"
      >
        <Outlet />
      </main>

      <nav
        aria-label="Navegação principal"
        className="fixed bottom-0 left-0 right-0 z-10 bg-tinta pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-[520px] grid-cols-4">
          <Aba to="/" ativa={abaAtiva === 'mural'} icone={<LayoutGrid className="h-[19px] w-[19px]" />} rotulo="Mural" />
          <Aba to="/avisos" ativa={abaAtiva === 'avisos'} icone={<Bell className="h-[19px] w-[19px]" />} rotulo="Avisos" badge={contagens?.naoLidos || 0} />
          <Aba to="/conversas" ativa={abaAtiva === 'conversas'} icone={<MessageSquare className="h-[19px] w-[19px]" />} rotulo="Conversas" badge={contagens?.conversasNaoLidas || 0} />
          <Aba to="/meus-anuncios" ativa={abaAtiva === 'meus'} icone={<FileEdit className="h-[19px] w-[19px]" />} rotulo="Meus anúncios" />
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
      className={`relative flex min-h-[var(--abas)] flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[0.74rem] no-underline ${
        ativa ? 'font-extrabold text-white shadow-[inset_0_4px_0_var(--color-fita)]' : 'text-[#d9d6cf]'
      }`}
    >
      <span aria-hidden="true">{icone}</span>
      <span className="whitespace-nowrap">{rotulo}</span>
      {badge > 0 && (
        <span className="absolute left-[calc(50%+6px)] top-1 min-w-5 rounded-full bg-fita px-1.5 text-center text-[0.72rem] font-black text-tinta">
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
