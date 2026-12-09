// Roteador React Router + TanStack QueryClient + Tema Violeta Palco + Provider de Toast/Push.
import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TemaProvider } from './lib/tema.tsx';
import { AppUiProvider } from './lib/toast.tsx';
import { Layout, RequireAuth } from './components/Layout.tsx';
import { InicioPage } from './pages/InicioPage.tsx';
import { EnsaiosPage } from './pages/EnsaiosPage.tsx';
import { EntrarBandaPage } from './pages/EntrarBandaPage.tsx';
import { MuralPage } from './pages/MuralPage.tsx';
import { AnuncioPage } from './pages/AnuncioPage.tsx';
import { EditarAnuncioPage, PublicarPage } from './pages/PublicarPage.tsx';
import { MeusAnunciosPage } from './pages/MeusAnunciosPage.tsx';
import { GerirAnuncioPage } from './pages/GerirAnuncioPage.tsx';
import { AvisosPage } from './pages/AvisosPage.tsx';
import { ConversasPage } from './pages/ConversasPage.tsx';
import { ConversaPage } from './pages/ConversaPage.tsx';
import { EditarPerfilPage, MeuPerfilPage, VerPerfilPage } from './pages/PerfilPages.tsx';
import { CadastroPage, ContaPage, EntrarPage } from './pages/ContaPages.tsx';
import { ConvitePage } from './pages/ConvitePage.tsx';
import { AdminPage } from './pages/AdminPage.tsx';
import { InstalarPage } from './pages/InstalarPage.tsx';

// Protótipo descartável (ticket 07): só existe em desenvolvimento e fora da navegação do app.
const PrototipoPage = import.meta.env.DEV ? lazy(() => import('./prototipo/PrototipoPage.tsx').then(m => ({ default: m.PrototipoPage }))) : null;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: true
    }
  }
});

function NaoEncontrada() {
  return (
    <div className="grid gap-3 pt-6">
      <h1 tabIndex={-1} data-foco="" className="text-2xl font-bold text-forte">Página não encontrada</h1>
      <Link to="/" className="font-semibold text-marca-texto underline">Voltar ao mural</Link>
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TemaProvider>
        <AppUiProvider>
          <BrowserRouter>
            <Routes>
              {PrototipoPage ? <Route path="/prototipo" element={<Suspense fallback={null}><PrototipoPage /></Suspense>} /> : null}
              <Route element={<Layout />}>
                <Route path="/" element={<InicioPage />} />
                <Route path="/mural" element={<MuralPage />} />
                <Route path="/ensaios" element={<RequireAuth><EnsaiosPage /></RequireAuth>} />
                <Route path="/entrar-banda/:token" element={<RequireAuth><EntrarBandaPage /></RequireAuth>} />
                <Route path="/anuncio/:id" element={<AnuncioPage />} />
                <Route path="/anuncio/:id/editar" element={<RequireAuth><EditarAnuncioPage /></RequireAuth>} />
                <Route path="/publicar" element={<RequireAuth><PublicarPage /></RequireAuth>} />
                <Route path="/meus-anuncios" element={<RequireAuth><MeusAnunciosPage /></RequireAuth>} />
                <Route path="/meus-anuncios/:id" element={<RequireAuth><GerirAnuncioPage /></RequireAuth>} />
                <Route path="/avisos" element={<RequireAuth><AvisosPage /></RequireAuth>} />
                <Route path="/conversas" element={<RequireAuth><ConversasPage /></RequireAuth>} />
                <Route path="/conversa/:id" element={<RequireAuth><ConversaPage /></RequireAuth>} />
                <Route path="/perfil" element={<RequireAuth><MeuPerfilPage /></RequireAuth>} />
                <Route path="/perfil/editar" element={<RequireAuth><EditarPerfilPage /></RequireAuth>} />
                <Route path="/perfil/:id" element={<RequireAuth><VerPerfilPage /></RequireAuth>} />
                <Route path="/conta" element={<RequireAuth><ContaPage /></RequireAuth>} />
                <Route path="/entrar" element={<EntrarPage />} />
                <Route path="/cadastro" element={<CadastroPage />} />
                <Route path="/convite/:token" element={<RequireAuth><ConvitePage /></RequireAuth>} />
                <Route path="/instalar" element={<InstalarPage />} />
                <Route path="/admin" element={<RequireAuth><AdminPage /></RequireAuth>} />
                <Route path="*" element={<NaoEncontrada />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </AppUiProvider>
      </TemaProvider>
    </QueryClientProvider>
  );
}
