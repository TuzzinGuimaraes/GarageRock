// Roteador React Router + TanStack QueryClient + Tema identidade Disco & Capa + Provider de Toast/Push.
import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TemaProvider } from './lib/tema.tsx';
import { AppUiProvider } from './lib/toast.tsx';
import { Layout, RequireAuth } from './components/Layout.tsx';
import { BarreiraDeErro } from './components/BarreiraDeErro.tsx';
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
import { EditarPerfilPage, MeuPerfilPage, PreferenciasBuscaPage, VerPerfilPage } from './pages/PerfilPages.tsx';
import { CadastroPage, ContaPage, EntrarPage, NovaSenhaPage } from './pages/ContaPages.tsx';
import { IntencaoPage } from './pages/IntencaoPage.tsx';
import { EstouDisponivelPage } from './pages/EstouDisponivelPage.tsx';
import { ConvitePage } from './pages/ConvitePage.tsx';
import { InstalarPage } from './pages/InstalarPage.tsx';
import { SkeletonPagina } from './components/Skeleton.tsx';

// O painel de Admin e o Painel da Escola são carregados à parte e não pesam no carregamento inicial do app (ADR 0004).
const AdminPage = lazy(() => import('./pages/AdminPage.tsx').then(m => ({ default: m.AdminPage })));
const EscolaPage = lazy(() => import('./escola/EscolaPage.tsx').then(m => ({ default: m.EscolaPage })));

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
        <BarreiraDeErro>
          <AppUiProvider>
            <BrowserRouter>
              <Routes>
                <Route
                  path="/escola"
                  element={<RequireAuth><Suspense fallback={<SkeletonPagina />}><EscolaPage /></Suspense></RequireAuth>}
                />
                <Route element={<Layout />}>
                <Route path="/" element={<InicioPage />} />
                <Route path="/mural" element={<MuralPage />} />
                <Route path="/ensaios" element={<RequireAuth><EnsaiosPage /></RequireAuth>} />
                <Route path="/entrar-banda/:token" element={<EntrarBandaPage />} />
                <Route path="/anuncio/:id" element={<AnuncioPage />} />
                <Route path="/anuncio/:id/editar" element={<RequireAuth><EditarAnuncioPage /></RequireAuth>} />
                <Route path="/publicar" element={<RequireAuth><PublicarPage /></RequireAuth>} />
                <Route path="/meus-anuncios" element={<RequireAuth><MeusAnunciosPage /></RequireAuth>} />
                <Route path="/meus-anuncios/:id" element={<RequireAuth><GerirAnuncioPage /></RequireAuth>} />
                <Route path="/avisos" element={<RequireAuth><AvisosPage /></RequireAuth>} />
                <Route path="/conversas" element={<RequireAuth><ConversasPage /></RequireAuth>} />
                <Route path="/conversa/:id" element={<RequireAuth><ConversaPage /></RequireAuth>} />
                <Route path="/perfil" element={<RequireAuth><MeuPerfilPage /></RequireAuth>} />
                <Route path="/perfil/preferencias" element={<RequireAuth><PreferenciasBuscaPage /></RequireAuth>} />
                <Route path="/perfil/editar" element={<RequireAuth><EditarPerfilPage /></RequireAuth>} />
                <Route path="/perfil/:id" element={<RequireAuth><VerPerfilPage /></RequireAuth>} />
                <Route path="/conta" element={<RequireAuth><ContaPage /></RequireAuth>} />
                <Route path="/estou-disponivel" element={<RequireAuth><EstouDisponivelPage /></RequireAuth>} />
                <Route path="/entrar" element={<EntrarPage />} />
                <Route path="/nova-senha" element={<RequireAuth><NovaSenhaPage /></RequireAuth>} />
                <Route path="/cadastro" element={<CadastroPage />} />
                <Route path="/bem-vindo" element={<IntencaoPage />} />
                <Route path="/convite/:token" element={<RequireAuth><ConvitePage /></RequireAuth>} />
                <Route path="/instalar" element={<InstalarPage />} />
                <Route path="/admin" element={<RequireAuth><Suspense fallback={<SkeletonPagina />}><AdminPage /></Suspense></RequireAuth>} />
                <Route path="*" element={<NaoEncontrada />} />
              </Route>
              </Routes>
            </BrowserRouter>
          </AppUiProvider>
        </BarreiraDeErro>
      </TemaProvider>
    </QueryClientProvider>
  );
}
