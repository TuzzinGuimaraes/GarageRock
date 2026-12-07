# Tracker: Markdown local

Cada funcionalidade tem uma pasta `.scratch/<feature>/`, ignorada pelo Git. Quando uma skill pedir para publicar ou buscar, escreva ou leia o arquivo local.

- Spec: `spec.md`. Tickets: um arquivo `issues/NN-<slug>.md` por ticket, numerado a partir de `01`.
- Triagem: linha `Status:` com o papel definido em `triage-labels.md`. Conversas ficam sob `## Comments`.
- Ao encerrar um ticket, registre `Status: done` e `## Resolution` com a entrega e sua verificação. Não exige commit ou PR.
- Para `/wayfinder`, o mapa é `map.md`. Cada decisão tem um ticket com `Type:`, `Status:` e `Blocked by:`. Escolha o primeiro ticket aberto sem bloqueios, marque `claimed`; ao resolver, anote em `## Answer`, marque `resolved` e vincule a resposta no mapa.
