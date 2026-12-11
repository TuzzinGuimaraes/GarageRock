import { describe, expect, it } from 'vitest';
import {
  calcularAssinatura,
  formatarListaErros,
  montarEnvioAlerta,
  normalizarRota,
  sanitizarTexto
} from '../../server/dominio/observabilidade.js';

describe('observabilidade: sanitização, normalização e formatação', () => {
  it('remove e-mails, Bearer tokens e credenciais do texto e trunca no limite', () => {
    const bruto = 'Falha para lia@exemplo.com com Authorization: Bearer segredo123456 e senha=minhasenha {"token": "tok-json"} cookie=abc';
    const limpo = sanitizarTexto(bruto, 500);
    expect(limpo).not.toContain('lia@exemplo.com');
    expect(limpo).not.toContain('segredo123456');
    expect(limpo).not.toContain('minhasenha');
    expect(limpo).not.toContain('tok-json');
    expect(limpo).toContain('[email]');
    expect(limpo).toContain('[redigido]');

    expect(sanitizarTexto('a'.repeat(600), 500).length).toBeLessThanOrEqual(500);
  });

  it('normaliza IDs numéricos, query strings e tokens de convite na rota', () => {
    expect(normalizarRota('/api/anuncios/42/vagas/7?foo=bar')).toBe('/api/anuncios/:id/vagas/:id');
    expect(normalizarRota('/api/convite-banda/abcXYZ123')).toBe('/api/convite-banda/:token');
    expect(normalizarRota('/convite/segredo-formacao')).toBe('/convite/:token');
    expect(normalizarRota('/entrar-banda/tok-secreto?ref=wa')).toBe('/entrar-banda/:token');
  });

  it('gera assinatura igual para o mesmo erro em rotas com IDs diferentes', () => {
    const a1 = calcularAssinatura({ origem: 'servidor', rota: '/api/ensaios/10', mensagem: 'Falha no banco' });
    const a2 = calcularAssinatura({ origem: 'servidor', rota: '/api/ensaios/99', mensagem: 'Falha no banco' });
    const a3 = calcularAssinatura({ origem: 'push', rota: '/api/ensaios/10', mensagem: 'Falha no banco' });
    expect(a1).toBe(a2);
    expect(a1).not.toBe(a3);
  });

  it('formata lista de erros em horário de Brasília (TZ=UTC)', () => {
    const texto = formatarListaErros([
      {
        id: 1,
        assinatura: 'abc123',
        origem: 'servidor',
        requestId: 'req-1',
        rota: '/api/ensaios/:id',
        metodo: 'POST',
        status: 500,
        mensagem: 'Conexão perdida',
        pilha: 'Error: Conexão perdida\n  at linha 1',
        usuarioId: 7,
        ocorrencias: 3,
        primeiroEm: Date.UTC(2026, 11, 10, 22, 0), // 19:00 em Brasília
        ultimoEm: Date.UTC(2026, 11, 10, 22, 30), // 19:30 em Brasília
        ultimoAlertaEm: null
      }
    ]);
    expect(texto).toContain('10/12 às 19:30');
    expect(texto).toContain('[servidor]');
    expect(texto).toContain('3x');
    expect(texto).toContain('Conexão perdida');
    expect(formatarListaErros([])).toContain('Nenhum erro');
  });

  it('monta payload de alerta nos formatos Discord, ntfy e webhook genérico', () => {
    const reg = {
      id: 1,
      assinatura: 'abc123456789',
      origem: 'servidor',
      requestId: 'req-42',
      rota: '/api/ensaios/:id',
      metodo: 'POST',
      status: 500,
      mensagem: 'Banco fora',
      pilha: '',
      usuarioId: null,
      ocorrencias: 4,
      primeiroEm: Date.UTC(2026, 11, 10, 22, 0),
      ultimoEm: Date.UTC(2026, 11, 10, 22, 30),
      ultimoAlertaEm: null
    };

    const discord = montarEnvioAlerta('https://discord.com/api/webhooks/1/tok', reg);
    expect(discord.headers['content-type']).toBe('application/json');
    expect(JSON.parse(discord.corpo).content).toContain('Banco fora');

    const ntfy = montarEnvioAlerta('https://ntfy.sh/garagerock-alertas', reg);
    expect(ntfy.headers['content-type']).toContain('text/plain');
    expect(ntfy.headers.Title).toContain('servidor');
    expect(ntfy.corpo).toContain('Banco fora');

    const generico = montarEnvioAlerta('https://hooks.exemplo.com/erros', reg);
    expect(generico.headers['content-type']).toBe('application/json');
    expect(JSON.parse(generico.corpo)).toMatchObject({ app: 'garage-rock', origem: 'servidor', ocorrencias: 4 });
  });
});
