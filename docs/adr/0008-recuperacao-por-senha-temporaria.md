# Recuperação de acesso por Senha temporária gerada pelo Admin ou Gestor da escola

O app não envia e-mail e não dá código de recuperação no cadastro. Quem perde a senha pede ajuda, e o Admin — ou, para Alunos vinculados, um Gestor da própria Escola parceira no painel `/escola` — gera uma Senha temporária: vale uma única vez, encerra as outras sessões e só permite definir uma senha nova. Para **recuperação de conta existente**, a validade é de **30 minutos**; para **primeiro acesso de aluno recém-cadastrado pela escola** (individual ou em lote CSV, sem senha anterior), a validade é de **7 dias**, para que a secretaria consiga entregar os códigos ao longo da semana sem que expirem antes da aula.

Para evitar abuso, o Gestor da escola só consegue gerar Senha temporária para contas vinculadas como aluno à própria escola (nunca para contas de Admin nem para contas externas) e fica sujeito a limite de tentativas (`20` por hora por gestor). Confirmar que quem pede é o dono da conta fica com quem atende o pedido; a secretaria conhece os alunos presencialmente.

## Considered Options

- **Redefinição por e-mail:** exige um provedor de e-mail e confirmar o e-mail no cadastro, que o piloto não tem.
- **Código de recuperação no cadastro (spec do piloto):** prova a posse da conta, mas acrescenta fricção ao cadastro de quem está começando.
- **Restringir geração apenas ao Admin global:** cria gargalo operacional quando uma escola parceira cadastra dezenas de alunos e atende pedidos de recuperação no balcão.

## Consequences

- A segurança depende de quem atende o pedido (Admin ou secretaria da Escola parceira).
- O servidor aplica isolamento estrito por escola, bloqueio a contas de Admin (`403`) e limite de tentativas (`429`) no endpoint da escola. Se o app abrir para fora das escolas em larga escala, revisar para adicionar recuperação por e-mail.
