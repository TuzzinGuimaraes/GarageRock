# Recuperação de acesso por Senha temporária gerada pelo Admin

O app não envia e-mail e não dá código de recuperação no cadastro. Quem perde a senha pede ajuda, e o Admin gera uma Senha temporária: vale uma vez e por pouco tempo, encerra as outras sessões e só permite definir uma senha nova. Confirmar que quem pede é o dono da conta fica com quem atende o pedido; no piloto, a Escola parceira conhece os alunos.

## Considered Options

- **Redefinição por e-mail:** exige um provedor de e-mail e confirmar o e-mail no cadastro, que o piloto não tem.
- **Código de recuperação no cadastro (spec do piloto):** prova a posse da conta, mas acrescenta fricção ao cadastro de quem está começando.

## Consequences

- A segurança depende de quem atende o pedido. Se o app abrir para fora das escolas, revisar.
