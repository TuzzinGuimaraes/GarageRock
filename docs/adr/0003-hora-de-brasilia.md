# Instantes em milissegundos e textos do servidor na hora de Brasília

Datas ficam no banco como instante em milissegundos desde 1970 (`BIGINT`, sem fuso), não como `timestamptz`. A interface formata no fuso do aparelho. Todo texto de data montado no servidor, como o resumo de um Aviso e o corpo de um push, usa `America/Sao_Paulo`: as funções da Vercel rodam em UTC, e o resumo do Aviso fica gravado, então um erro de fuso vira dado errado. Antes desta regra, um Ensaio às 19:00 saía como "22:00".

Guardar o fuso de cada pessoa foi descartado porque o piloto é só em Brasília (ADR 0005).

## Consequences

- Quem estiver em outro fuso vê no push e no Aviso a hora de Brasília, e no resto do app a hora do aparelho.
- Testes que conferem texto de data rodam com `TZ=UTC`, como na Vercel.
