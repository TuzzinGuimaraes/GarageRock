# Regras do workspace Garage Rock

## Commits e PRs (exceção à regra global, autorizada pelo usuário em 2026-12-07)

Neste repositório (`TuzzinGuimaraes/GarageRock`) o agente (e seus subagentes) pode `git commit` e `git push`, **somente** em branches `artur/...`: a de integração (ex. `artur/piloto-v1`) e as de ticket derivadas (ex. `artur/piloto-v1-01`).

- Nunca commitar nem fazer push direto na `main`. Nunca force push.
- Fluxo preferido: trabalho entregue por PR para a `main`, com corpo escrito pela skill `/pr`. O agente pode abrir o PR (`gh pr create --base main`); o merge na `main` é do usuário.
- Commit direto (sem PR) só quando não houver como entregar por PR, e ainda assim em `artur/...`.
- Antes de qualquer commit, confira que nada de `.scratch/`, `.env*` (exceto `.env.example`), `android/chave/`, `public/downloads/` ou `.vercel/` entrou no índice.

## Fluxo de uma feature

Adotado do medialist em 09/12/2026 (decisão Q11 da revisão), depois que a Fase 1 entrou sem spec, protótipo nem revisão de UX.

1. Grill (`grill-with-docs`), atualizando `GLOSSARY.md` e `docs/adr/` assim que um termo ou decisão se resolve.
2. Spec em `.scratch/<feature>/spec.md` e tickets em `.scratch/<feature>/issues/NN-*.md` (`to-spec`, `to-tickets`).
3. Tela nova ou muito alterada: protótipo descartável (`prototype`) e `ux-review` antes de implementar. A implementação começa só depois da escolha do usuário.
4. Implementação test-first (`tdd`, `implement-spec`), com integração em `artur/<feature>` e tickets em `artur/<feature>-NN`.
5. `code-review` e PR com a skill `/pr`.

## Comandos locais

- E2E no WSL sem `libasound`: rodar com `LD_LIBRARY_PATH=/tmp/pwlibs/root/usr/lib/x86_64-linux-gnu`. Se a pasta sumir, recriar com `apt-get download libasound2t64` e `dpkg-deb -x` nesse caminho.
