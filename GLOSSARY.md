# Garage Rock

Glossário do domínio: os termos que o código, a interface e as conversas sobre o projeto usam. O Garage Rock ajuda bandas a se organizarem (ensaios, presença, anotações) e ajuda músicos de qualquer nível, sobretudo quem está começando, a achar ou formar banda para tocar presencialmente. O idioma do domínio é o português. Para o porquê das decisões, leia `docs/adr/`.

## Banda

**Banda**:
Grupo de músicos que toca junto presencialmente, com nome, estilos, Líder e Integrantes. Pode ter um Anúncio no Mural ou ser Banda fechada.
_Avoid_: projeto, grupo; e "anúncio" para falar da Banda em si.

**Banda fechada**:
Banda sem Vaga aberta, que não aparece no Mural e usa o app só para se organizar.
_Avoid_: banda privada, banda oculta

**Líder**:
Quem lidera a Banda — originalmente quem a criou, podendo transferir a liderança para outro Integrante vinculado. Há um só por Banda.
_Avoid_: autor, dono, admin da banda

**Integrante**:
Pessoa com conta que faz parte da Banda com vínculo confirmado. O Líder também é Integrante. Quem aceitou um Convite de formação e ainda espera a confirmação do Líder não é Integrante.
_Avoid_: membro, participante

**Formação**:
Quem toca o quê na Banda, como aparece para os outros. Inclui pessoas sem conta no app.
_Avoid_: line-up, elenco

**Convite de formação**:
Link para uma pessoa específica ocupar um lugar da Formação. Ela vira Integrante quando aceita e o Líder confirma.

**Link da banda**:
Link que o Líder compartilha para qualquer pessoa entrar na Banda como Integrante, escolhendo o instrumento. Abre também sem conta: mostra a Banda e leva a entrar ou criar conta, voltando ao convite depois.
_Avoid_: convite da banda

**Prévia**:
O cartão que o WhatsApp mostra quando alguém compartilha o Anúncio ou o Link da banda: nome, estilos, Região, Vagas abertas e uma imagem com a capa da Banda. Banda removida ou de Líder suspenso, e Anúncio fora do Mural, mostram só o Garage Rock.
_Avoid_: preview, card

## Procura

**Mural**:
Lista pública dos Anúncios com Vaga aberta, que qualquer pessoa vê sem conta.
_Avoid_: feed, vitrine

**Anúncio**:
O que a Banda publica no Mural para atrair músicos: estilos, objetivo, frequência e Vagas.
_Avoid_: post, cartaz

**Vaga**:
Instrumento que a Banda procura num Anúncio. Fica aberta ou fechada.

**Formação em aberto**:
Anúncio que aceita qualquer instrumento, para quem está começando a Banda do zero.

**Candidatura**:
Gesto de um músico de se oferecer para uma ou mais Vagas de um Anúncio, sem precisar escrever. O Líder decide: pendente, aprovada ou recusada. Também nasce quando o Líder convida um músico com Estou disponível para uma Vaga: aí já vem aprovada pela Banda, com a Conversa aberta.
_Avoid_: interesse, contato, match

**Candidato**:
Quem fez uma Candidatura.
_Avoid_: interessado

**Efetivar**:
Tornar um Candidato aprovado Integrante da Banda.
_Avoid_: contratar

**Conversa**:
Troca de mensagens privada entre a Banda e um Candidato. Há uma por Candidatura.
_Avoid_: chat, contato

**Estou disponível**:
Oferta de um músico, uma por pessoa, com até 3 instrumentos, Nível, Região e uma frase, para que Bandas o convidem. Só o Líder de uma Banda com Vaga aberta num desses instrumentos a vê. Sai do ar quando pausada ou depois de 30 dias sem confirmação. Não é um diretório de pessoas.
_Avoid_: procuro banda, perfil público

**Intenção**:
O que a pessoa veio fazer no app, escolhido logo depois do cadastro: achar banda, completar a minha ou organizar a minha. Decide o primeiro caminho (Mural, Banda com Vagas ou Banda fechada) e muda no perfil. Contas antigas ficam sem Intenção até responderem.
_Avoid_: objetivo, perfil de uso

**Região**:
Onde o músico mora ou a Banda ensaia, escolhida numa lista fechada: as Regiões Administrativas do DF, o Entorno (GO) ou Fora do DF.
_Avoid_: bairro, cidade

**Nível**:
Quanto o músico já toca: Iniciante, Intermediário ou Experiente. Uma Vaga também pode aceitar Qualquer nível.
_Avoid_: experiência (o texto livre do perfil é outra coisa), habilidade

**Disponibilidade**:
Turnos em que o músico costuma poder ensaiar ou a Banda costuma tocar (`Semana (manhã/tarde)`, `Semana à noite`, `Sábado`, `Domingo`). É opcional e destaca turnos em comum no Mural e no Estou disponível, sem esconder resultados.
_Avoid_: agenda fixa, grade horária

## Ensaio

**Ensaio**:
Encontro marcado da Banda, com data, hora, duração e local.
_Avoid_: evento, sessão

**Tryout**:
Ensaio para o qual a Banda chama um ou mais Candidatos aprovados para testar instrumentos.
_Avoid_: teste, audição

**Presença**:
Resposta de cada pessoa chamada para um Ensaio: Vou, Não vou ou ainda sem resposta.

**Pauta**:
Lista de itens a passar num Ensaio, que se marcam como feitos. Candidatos chamados para um Tryout também a veem.

**Ensaio que se repete**:
Ensaio marcado toda semana, no mesmo dia e na mesma hora de Brasília. Cada semana é uma ocorrência: um Ensaio com Presença e Pauta próprias. O app mantém sempre as próximas 8 semanas marcadas. Editar ou cancelar uma ocorrência vale "Só este" ou "Este e os próximos". Tryout não se repete. No código, a regra é a série (`ensaio_series`).
_Avoid_: evento recorrente, agenda fixa

**Pendência**:
Item da Pauta do último Ensaio da Banda que não foi concluído. Aparece na Pauta do próximo Ensaio até alguém tocar em "Trazer para esta Pauta", que copia o item.
_Avoid_: tarefa, to-do

**Pós-ensaio**:
Anotação dos Integrantes sobre como foi um Ensaio. Só Integrantes a veem.
_Avoid_: feedback, ata

**Repertório**:
Lista leve de músicas que a Banda está preparando, cada uma com status (`Para tirar`, `Ensaiando` ou `Pronta`), tom/observação opcional e até 2 links externos (YouTube, Cifra Club, Spotify). Líder e Integrantes gerenciam o Repertório e levam músicas direto para a Pauta de um Ensaio com links clicáveis.
_Avoid_: setlist pesado, biblioteca de cifras

**Lembrete**:
Aviso e push que a rotina de hora em hora manda nas 24 horas antes de um Ensaio, uma vez por Ensaio, aos Integrantes e aos Candidatos chamados, menos a quem respondeu Não vou. Leva ao Ensaio, onde dá para responder a Presença. Se a data do Ensaio muda, sai de novo para a data nova.
_Avoid_: notificação, alarme

**Enquete de ensaio**:
Votação aberta por qualquer Integrante com 2 a 4 opções de data e hora para combinar um Ensaio ou Tryout. Integrantes da Banda e Candidatos chamados marcam Posso ou Não posso; quem abriu ou o Líder confirma uma opção para criar o Ensaio oficial (com quem votou Posso já confirmado na Presença) ou cancela a enquete.
_Avoid_: poll, agendamento coletivo

## Conta e confiança

**Aviso**:
Notícia dentro do app sobre algo que aconteceu (Candidatura, decisão, Convite aceito, transferência de liderança, Ensaio, Lembrete, Vaga nova). Pode também chegar por push. Mensagens de Conversa não viram Aviso.
_Avoid_: notificação

**Alerta de vaga**:
Aviso de Vaga nova para quem ligou "Avise-me de vagas" no perfil: chega quando abre uma Vaga no instrumento da pessoa, na Região dela e que aceita o Nível dela (ou Qualquer nível). Sai um Aviso por Vaga, que não se repete para a mesma pessoa em 24 horas (fechar e reabrir a Vaga); o push de vagas sai no máximo uma vez a cada 24 horas.
_Avoid_: match, recomendação

**Admin**:
Pessoa da equipe do Garage Rock que cadastra Escolas parceiras, atua como supergestor multi-escola em `/escola`, modera Denúncias e gera Senhas temporárias.
_Avoid_: moderador

**Denúncia**:
Relato de um perfil, Anúncio ou mensagem para o Admin analisar. Sozinha, não pune ninguém.

**Bloqueio**:
Impede que outra conta entre em contato com quem bloqueou, em qualquer Anúncio.

**Senha temporária**:
Senha que o Admin ou um Gestor da escola (apenas para Alunos vinculados à sua escola) gera para primeiro acesso ou recuperação. Vale uma vez, encerra as outras sessões e obriga a definir uma senha nova: 7 dias no primeiro acesso cadastrado pela escola e 30 minutos na recuperação de conta existente.

**Escola parceira**:
Escola de música parceira do Garage Rock, cadastrada pelo Admin, com equipe própria de Gestores, Alunos vinculados, Salas de ensaio e painel web dedicado (`/escola`).
_Avoid_: cliente, organização

**Gestor da escola**:
Pessoa da secretaria ou coordenação pedagógica vinculada a uma Escola parceira com permissão de gestão no painel `/escola`: cadastra (individual ou em lote CSV) e desvincula Alunos vinculados, gera Senha temporária para alunos da própria escola, monta Bandas fechadas com alunos, configura Salas de ensaio e Bloqueios de sala, aprova ou recusa Reservas de sala, registra Comparecimento nas reservas aprovadas e acompanha/exporta métricas mensais.

**Aluno vinculado**:
Músico adulto (18+) ou Conta juvenil (-18) vinculado a uma Escola parceira. Enxerga e pode solicitar Reserva de sala nas Salas de ensaio ativas da escola.

**Conta juvenil (-18)**:
Conta de músico menor de 18 anos criada exclusivamente por um Gestor da escola com nome, contato e registro de autorização do responsável legal (LGPD Art. 14). Fica isolada no servidor: não acessa o Mural público adulto, `Estou disponível`, Candidaturas nem Conversas externas — usa o app apenas em Bandas fechadas e Salas de ensaio da escola. Ao perder o último vínculo escolar, tem o acesso pausado automaticamente.

**Sala de ensaio**:
Espaço físico cadastrado por uma Escola parceira (com nome, capacidade opcional, equipamentos/regras e expediente semanal no horário de Brasília), visível e reservável apenas para Alunos vinculados àquela escola.

**Bloqueio de sala**:
Intervalo reservado pela secretaria numa Sala de ensaio — recorrente semanal (ex.: aula fixa) ou pontual (ex.: manutenção) — que impede novas Reservas de sala no mesmo horário.

**Reserva de sala**:
Pedido de uso de uma Sala de ensaio associado a um Ensaio avulso da Banda. Nasce `Aguardando aprovação` (`pendente`) e é decidida pelo Gestor da escola como `Aprovada` ou `Recusada` (com justificativa obrigatória e 0 a 3 sugestões de horários alternativos aceitáveis em 1 toque pela Banda). Em reservas aprovadas, o Gestor pode registrar o Comparecimento da Banda.

**Comparecimento**:
Registro interno feito pelo Gestor da escola numa Reserva de sala aprovada indicando se a Banda `Compareceu` ou `Não compareceu` (com observação opcional e correção permitida). Não gera penalidade automática nem Aviso à Banda; alimenta a taxa de comparecimento, as horas efetivas de uso das salas e o histórico recente (90 dias) visível na secretaria.
_Avoid_: presença da sala (Presença é a resposta individual do músico no app), falta punitiva

**Banda ativa na semana**:
Banda com dois ou mais Integrantes que teve pelo menos um Ensaio ou uma anotação na semana. É o número que mede se o produto funciona.
