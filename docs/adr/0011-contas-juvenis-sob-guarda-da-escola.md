# Contas juvenis (-18) isoladas sob guarda da Escola parceira

Evolui o ADR 0007 (`Somente maiores de 18 no piloto`). Grande parte dos alunos das escolas de música parceiras tem menos de 18 anos e quer organizar Bandas e Ensaios nas salas da escola. Em vez de manter dois aplicativos separados ou abrir o Mural público adulto para menores, o Garage Rock passa a suportar **Contas juvenis (`faixa_etaria = 'menor'`)** dentro do mesmo aplicativo, com isolamento estrito garantido no servidor e cadastro exclusivo pela Escola parceira.

## Decision

1. **Cadastro exclusivo pela Escola parceira (LGPD Art. 14):** o autocadastro público (`/api/cadastro`) continua restrito a maiores de 18 anos (`maiorIdade: true`). Contas `-18` só nascem cadastradas por um Gestor da escola no painel `/escola`, informando obrigatoriamente nome completo do responsável legal, telefone ou e-mail do responsável e confirmação expressa de que a escola possui autorização do responsável (armazenando `responsavel_nome`, `responsavel_contato` e `consentimento_responsavel_em` em `usuarios`).
2. **Isolamento no servidor (`403 conta-juvenil-restrita`):** uma conta `'menor'` não acessa o Mural público adulto (`/api/anuncios`), não pode ativar nem consultar `Estou disponível` (`/api/estou-disponivel*`, `/api/anuncios/:id/vagas/:vaga/disponiveis`), não faz nem recebe Candidaturas públicas (`/api/anuncios/:id/interesse*`, `/api/anuncios/:id/interessados`), não acessa Conversas externas (`/api/conversas*`) e não recebe Alerta de vaga.
3. **O que a conta `-18` pode usar:** Bandas fechadas (ao criar Banda, o servidor força `fechada: true` sem publicar no Mural), Convites/Links das suas Bandas fechadas, Repertório das suas Bandas, Ensaios (incluindo Reservas de sala nas salas da sua escola), Enquetes de ensaio, Presença, Pauta, Pós-ensaio e Avisos de ensaio.
4. **Pausa automática ao desvincular:** quando a última Escola parceira desvincula uma conta `'menor'`, o servidor marca `suspenso_em` e revoga imediatamente todas as sessões ativas da conta para que um menor nunca fique solto no ambiente adulto.

## Considered Options

- **Manter bloqueio total a menores (ADR 0007 original):** deixa de fora uma fatia relevante dos alunos das escolas parceiras de Brasília.
- **Criar um segundo aplicativo separado só para `-18`:** dobra o custo de manutenção, build, distribuição (TWA/APK) e evolução sem aumentar a segurança (que precisa viver no servidor de qualquer forma).
- **Apenas esconder abas no front-end:** insuficiente, pois qualquer chamada direta à API permitiria contato entre menores e adultos desconhecidos.

## Consequences

- Um único app e banco suportam alunos adultos e juvenis sem duplicar infraestrutura.
- Toda rota pública de descoberta ou contato entre desconhecidos precisa passar pelo guard central `exigirAdulto` no servidor, com testes negativos dedicados (`403 conta-juvenil-restrita`).
- A interface do app oculta a aba Mural, o cartão `Estou disponível` e opções de vagas públicas para contas `'menor'` como reflexo da regra do servidor.
- Se uma escola pedir no futuro um mural interno restrito aos seus alunos juvenis, isso poderá ser construído como extensão controlada sobre `escola_vinculos` sem quebrar este isolamento.
