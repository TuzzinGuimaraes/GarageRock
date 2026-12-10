# Sem match e sem diretório de pessoas

O Garage Rock aproxima pessoas a partir do que cada Banda procura: Anúncio, Candidatura e Conversa. Não faz match, swipe nem percentual de compatibilidade, e não tem uma lista pública de pessoas para navegar. A spec do piloto deixou isso fora do escopo, e o grill de 09/12/2026 manteve a decisão ao trazer de volta o "Procuro banda" numa versão mínima.

O "Estou disponível" respeita esse limite: a oferta do músico aparece para Bandas que procuram aquele instrumento, sem busca por nome e sem ranking.


## Consequences

- A oferta só aparece na tela da Vaga, em Minha banda, para o Líder de uma Banda com aquela Vaga aberta (`GET /api/anuncios/:id/vagas/:vaga/disponiveis`). A ordem é a mesma Região da Banda primeiro e depois quem confirmou por último; não há outra rota que liste pessoas.
- Oferta pausada, sem confirmação há 30 dias, de conta suspensa ou com Bloqueio em qualquer sentido não aparece. O Líder só abre o perfil de quem aparece numa Vaga sua.
- Convidar cria uma Candidatura já aprovada, com a Conversa aberta e a origem `convite`; o músico responde ou encerra com "Não tenho interesse", e a Banda não convida de novo naquele Anúncio.
- O Alerta de vaga vai no sentido contrário, da Vaga para o músico, com regra exata (instrumento, mesma Região e Nível igual ou Qualquer nível), sem ranking nem compatibilidade parcial. Só avisa quem ligou "Avise-me de vagas" (`server/dominio/alerta-de-vagas.ts`).
