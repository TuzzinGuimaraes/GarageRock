# Quem pode o quê na Banda

Integrante é o Líder mais quem tem vínculo confirmado (`vinculado`). Quem aceitou um Convite de formação e espera a confirmação do Líder (`aceito`) ainda não é Integrante: vê o Anúncio, mas não participa dos Ensaios. Com isso, um link aceito sozinho não dá acesso à agenda e às anotações da Banda.

| Ação | Quem pode |
|---|---|
| Vagas, Candidaturas (decidir), Efetivar, Convites, Link da banda | Líder |
| Ver quem está com Estou disponível numa Vaga e convidar | Líder |
| Marcar e editar Ensaio, escrever na Pauta e no Pós-ensaio | Qualquer Integrante |
| Cancelar Ensaio | Quem marcou ou o Líder |
| Remover anotação de outra pessoa | Líder |
| Responder Presença | Quem foi chamado e ainda é Integrante, inclusive quem entrou depois de o Ensaio ser marcado; o Candidato chamado para um Tryout |
| Abrir Enquete de ensaio | Qualquer Integrante |
| Confirmar ou cancelar Enquete de ensaio | Quem abriu ou o Líder |
| Votar em Enquete de ensaio | Integrantes da Banda (inclusive quem entrou depois de aberta) e Candidatos chamados |
| Aceitar sugestão de horário de Reserva de sala | Qualquer Integrante |
| Repertório (listar, adicionar, editar e mudar status) | Qualquer Integrante |
| Remover música do Repertório | Quem adicionou ou o Líder |
| Transferir liderança da Banda | Líder (no app) ou Gestor da Escola (no `/escola`, para bandas da escola) |

Não há segundo Líder (co-liderança) no piloto; cada Banda tem sempre exatamente um Líder, transferível de forma imediata para qualquer Integrante vinculado elegível.

## Consequences

- A tabela vive em `server/dominio/banda.ts` (`pode`, `exigir`); Anúncios, Candidaturas e Ensaios perguntam a esse módulo. A regra de cancelar só por quem marcou ou pelo Líder, decidida em 09/12/2026, está no código: o servidor devolve `podeCancelar` em cada Ensaio e a tela só mostra "Cancelar" para quem pode. Cada linha da tabela tem teste em `test/api/papeis-na-banda.test.ts`; a do Estou disponível, em `test/api/estou-disponivel.test.ts`.
- Quem sai da Banda deixa de ver os Ensaios dela e não responde mais Presença.
- Ensaio que se repete (ticket 16): cancelar "Este e os próximos" segue a linha de cancelar, com quem marcou a série ou o Líder. Editar, com "Só este" ou "Este e os próximos", e trazer uma Pendência para a Pauta seguem a linha de marcar e editar. Os casos ficam em `test/api/ensaio-que-se-repete.test.ts`.
- Enquete de ensaio: abrir exige ser Integrante; confirmar ou cancelar segue a regra de `criadorId` ou Líder em `server/dominio/banda.ts` (o servidor devolve `podeEncerrar` e a tela oculta os botões para os demais); votar exige ser Integrante atual da Banda ou Candidato chamado. Os casos ficam em `test/api/enquetes.test.ts`.
- Reserva de sala (Painel da Escola): aceitar uma sugestão de horário enviada pela escola usa a permissão `ensaiar` em `server/dominio/banda.ts` (qualquer Integrante pode aceitar em 1 toque). Os casos positivo e negativo ficam em `test/api/escola-reservas.test.ts`.
- Repertório leve da Banda: listar, adicionar, editar e mudar status exigem ser Integrante (`repertorio` em `server/dominio/banda.ts`, 403 para Candidatos de Tryout e estranhos); remover música exige quem adicionou (`autorId`) ou o Líder (`remover-musica` em `server/dominio/banda.ts`; o servidor devolve `podeRemover` e a tela oculta "Remover música" para os demais). Candidatos de Tryout veem apenas os links das músicas já incluídas na Pauta do Tryout. Os casos ficam em `test/api/repertorio.test.ts`.
- Transferência de liderança: imediata e atômica em `server/dominio/banda.ts` (`transferirLideranca`). No app, exige papel `gerir` (Líder atual); em `/escola`, exige Gestor ativo da escola (ou Admin) com banda e novo líder vinculados à escola. O novo Líder deve ser Integrante `vinculado` ativo; se for conta juvenil (`-18`, ADR 0011), a Banda precisa estar fechada (sem vagas abertas nem candidaturas, senão `403 conta-juvenil-restrita`). O antigo Líder continua na Banda como Integrante `vinculado`; o novo Líder herda candidaturas/conversas abertas (saneando eventual auto-contato antigo) e toda a Banda recebe Aviso + Push (`lideranca-transferida`). Os casos ficam em `test/api/transferir-lideranca.test.ts`.
