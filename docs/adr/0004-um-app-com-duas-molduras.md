# Um app web só, com duas molduras, e painéis de gestão à parte

O APK Android é uma TWA e o iPhone usa a PWA: os dois abrem o próprio site. Por isso o app do músico é um único código web responsivo: abaixo de 1024 px, abas no rodapé; a partir daí, barra lateral com lista e detalhe lado a lado, com a seleção guiada pela URL para que o mesmo endereço seja página no celular e painel no desktop.

O painel da Escola parceira (`/escola`) e o do Admin (`/admin`) são áreas próprias no mesmo repositório, pensadas para desktop e carregadas sob demanda. Para músicos comuns, não aparecem na navegação; para quem tem permissão (`Admin` ou `Gestor da escola`), aparecem numa seção administrativa separada na barra de navegação do app (na barra lateral no desktop e na faixa superior no celular), nunca misturadas às telas normais do músico nem dentro do perfil. Se crescerem a ponto de pesar no mesmo build, viram uma segunda entrada de build no mesmo repositório, com `shared/`, a API e a sessão em comum.

## Considered Options

- **Web separado, como no medialist:** lá se justifica porque o app é nativo (Expo) e não pode ser o mesmo código. Aqui duplicaria sessão, cliente da API, componentes e testes E2E do app do músico, sem ganho.
