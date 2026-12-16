---
status: accepted (transitório)
---

# No piloto, o Anúncio é a Banda e o Líder é o titular de `autor_id`

A Fase 1 construiu a Banda sobre a tabela de anúncios: cada linha de `anuncios` é ao mesmo tempo a Banda e o seu Anúncio no Mural, e o Líder é o titular em `autor_id` (originalmente quem publicou, podendo ser transferido para outro Integrante vinculado conforme ADR 0002). Uma tabela própria de bandas obrigaria a migrar as referências de ensaios, avisos e candidaturas antes de saber se as bandas usam o app. Fica assim no piloto, com a regra de quem pode o quê concentrada num lugar só (ADR 0002), para que trocar a tabela depois seja uma mudança interna.

Revisar quando a primeira Escola parceira entrar no app ou quando uma Banda precisar de mais de um Anúncio.

## Consequences

- Uma Banda tem um único Anúncio. Republicar vagas é editar o mesmo Anúncio.
- A moderação que remove um Anúncio tira a Banda inteira, com seus Ensaios, da vista de todos.
- `integrantes.papel` existe, mas o Líder vem de `autor_id`. Na transferência de liderança, `autor_id` passa para o novo Líder e o antigo Líder permanece em `integrantes` como `vinculado`.
