# Observabilidade e limite de tentativas no próprio Postgres

No piloto, o Garage Rock roda na Vercel Hobby (funções serverless com logs efêmeros e sem serviço de log persistente) com Postgres no Neon em produção e PGlite em desenvolvimento e testes (ADR 0009), mantendo CSP estrita (`connect-src 'self'`). Precisamos conter abuso nas rotas públicas e autenticadas e saber quando algo falha em produção — inclusive no navegador do músico — sem introduzir serviços pagos nem dependências pesadas no pacote serverless.

Escolhemos manter os dois mecanismos no próprio Postgres:

- **Limite de tentativas:** usa a tabela `tentativas` com expiração explícita (`expira_em`) e upsert atômico por janela, aplicando chaves por conta (`usuarioId`) em rotas autenticadas — para não bloquear uma turma inteira atrás do mesmo Wi-Fi de escola — e por IP em rotas públicas. Limpeza oportunista e na rotina horária removem apenas entradas expiradas.
- **Observabilidade:** toda requisição recebe um `X-Request-Id` e gera log JSON estruturado em caso de erro. Erros de servidor, tarefas em segundo plano, Web Push, Prévia, rotina e cliente (via endpoint próprio `/api/erros-cliente`, mantendo a CSP fechada) são agrupados por assinatura na tabela `erros_app`, sem dados pessoais sensíveis nem segredos, com retenção de 30 dias limpa na rotina horária e consulta via `npm run admin -- erros`. Alertas em tempo real saem opcionalmente por webhook (`ALERTA_WEBHOOK_URL`, compatível com Discord e ntfy.sh) com cooldown atômico de 15 minutos por assinatura no banco.

A alternativa descartada agora foi adotar Sentry (ou equivalente) e Redis/Upstash para rate limit: adicionariam contas, segredos, SDK pesado no cold start da função serverless e abertura na CSP, sem ganho proporcional para o volume do piloto.

## Consequences

- Tudo funciona sem configuração extra em desenvolvimento, PGlite e CI; em produção, alertas ativos dependem apenas de uma variável opcional (`ALERTA_WEBHOOK_URL`).
- O banco absorve um pequeno volume extra de escritas de `tentativas` e `erros_app`, mitigado pelo agrupamento por assinatura, limpeza automática e aplicação do limite na Prévia apenas em misses de renderização.
- Se o próprio Postgres ficar indisponível, o fallback de observabilidade é o log JSON estruturado e o erro `503` em `/api/ping`.
- Se o volume pós-piloto exigir traces distribuídos, source maps remotos ou rate limit na borda antes da função serverless, esta decisão deve ser revista em um novo ADR.
