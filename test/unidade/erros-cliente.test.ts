import { describe, expect, it } from 'vitest';
import { criarRelatorCliente, deveIgnorarErroCliente } from '../../web/src/lib/erros-cliente.js';

describe('erros-cliente: filtro de ruído de rede e teto por sessão', () => {
  it('ignora falhas normais de rede/offline/abort e aceita erros reais', () => {
    expect(deveIgnorarErroCliente('')).toBe(true);
    expect(deveIgnorarErroCliente('TypeError: Failed to fetch')).toBe(true);
    expect(deveIgnorarErroCliente('NetworkError when attempting to fetch resource.')).toBe(true);
    expect(deveIgnorarErroCliente('AbortError: The user aborted a request.')).toBe(true);
    expect(deveIgnorarErroCliente('The operation was aborted.', 'AbortError')).toBe(true);
    expect(deveIgnorarErroCliente('Sem conexão. Verifique a internet e tente de novo.')).toBe(true);

    expect(deveIgnorarErroCliente('TypeError: Cannot read properties of undefined')).toBe(false);
  });

  it('respeita o teto de relatos por sessão e trunca campos', () => {
    const enviados: { mensagem: string; pilha: string; rota: string }[] = [];
    const relatar = criarRelatorCliente(c => enviados.push(c), 2);

    expect(relatar({ mensagem: 'Failed to fetch' })).toBe(false);
    expect(relatar({ mensagem: 'Erro 1', rota: '/mural' })).toBe(true);
    expect(relatar({ mensagem: 'Erro 2', pilha: 'x'.repeat(5000) })).toBe(true);
    expect(relatar({ mensagem: 'Erro 3' })).toBe(false);

    expect(enviados.length).toBe(2);
    expect(enviados[1].pilha.length).toBe(4000);
  });
});
