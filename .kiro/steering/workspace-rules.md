# Regras do workspace Garage Rock

## Commits e PRs (exceção à regra global, autorizada pelo usuário em 2026-12-07)

Neste repositório (`TuzzinGuimaraes/GarageRock`) o agente (e seus subagentes) pode `git commit` e `git push`, **somente** em branches `artur/...`: a de integração (ex. `artur/piloto-v1`) e as de ticket derivadas (ex. `artur/piloto-v1-01`).

- Nunca commitar nem fazer push direto na `main`. Nunca force push.
- Fluxo preferido: trabalho entregue por PR para a `main`, com corpo escrito pela skill `/pr`. O agente pode abrir o PR (`gh pr create --base main`); o merge na `main` é do usuário.
- Commit direto (sem PR) só quando não houver como entregar por PR, e ainda assim em `artur/...`.
- Antes de qualquer commit, confira que nada de `.scratch/`, `.env*` (exceto `.env.example`), `android/chave/`, `public/downloads/` ou `.vercel/` entrou no índice.
