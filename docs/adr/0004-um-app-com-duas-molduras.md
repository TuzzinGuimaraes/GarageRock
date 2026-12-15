# Um app web só, com duas molduras, e painéis de gestão à parte

O APK Android é uma TWA e o iPhone usa a PWA: os dois abrem o próprio site. Por isso o app do músico é um único código web responsivo: abaixo de 1024 px, abas no rodapé; a partir daí, barra lateral com lista e detalhe lado a lado, com a seleção guiada pela URL para que o mesmo endereço seja página no celular e painel no desktop.

O painel da Escola parceira (`/escola`) e o do Admin (`/admin`) são áreas próprias no mesmo repositório, pensadas para desktop e carregadas sob demanda. Para músicos comuns, não aparecem na navegação; para quem tem permissão, ficam num bloco **Gestão** separado das abas normais (no desktop, acima do perfil — sendo um submenu expansível `Administração` com `Visão geral`, `Escolas`, `Painel das escolas`, `Contas` e `Saúde` para o `Admin`, e link direto `Painel da escola` para o `Gestor`; no celular, um botão compacto no header que abre uma folha acessível). Em `/admin` (largura desktop de `1200 px`), `Visão geral` é a aba padrão e as cinco seções (`Visão geral`, `Escolas`, `Contas`, `Saúde` e `Moderação`) são controladas por `?aba=`; em `/escola`, o `Admin` atua como supergestor com filtro multi-escola (1..N escolas), enquanto cada `Gestor` permanece isolado às suas próprias escolas. Se crescerem a ponto de pesar no mesmo build, viram uma segunda entrada de build no mesmo repositório, com `shared/`, a API e a sessão em comum.

## Considered Options

- **Web separado, como no medialist:** lá se justifica porque o app é nativo (Expo) e não pode ser o mesmo código. Aqui duplicaria sessão, cliente da API, componentes e testes E2E do app do músico, sem ganho.
