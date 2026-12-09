# Postgres com dois motores e migrações em SQL escritas à mão

Produção usa Neon (Postgres); desenvolvimento e testes usam PGlite, um Postgres embutido que roda sem `.env` nem Docker. As migrações são SQL escrito à mão numa lista ordenada: cada mudança entra como uma nova entrada no fim da lista, e uma entrada já aplicada nunca é editada. O schema do Drizzle espelha essas tabelas para as consultas tipadas.

A troca é rapidez e zero configuração em troca de dois riscos: o PGlite pode se comportar diferente do Postgres de produção, e nada confere sozinho que o schema do Drizzle bate com as migrações. Por isso o CI passa a rodar também contra um Postgres de verdade, com teste de migração sobre dados existentes.

## Consequences

- O deploy aplica as migrações antes de publicar o código novo, então toda migração precisa funcionar com o código antigo ainda no ar (mudanças aditivas, expandir antes de contrair).
