import { describe, expect, it } from 'vitest';
import { escolherProximoPasso } from '../../web/src/lib/proximoPasso.ts';
import type { ConversaResumo, Ensaio, MeuAnuncio } from '../../shared/tipos.ts';

const AGORA = Date.UTC(2026, 11, 10, 15);
const HORA = 3_600_000;

const ensaio = (extra: Partial<Ensaio> = {}): Ensaio => ({
  id: 1, banda: { id: 10, titulo: 'Os Ruídos' }, criadorId: 1, titulo: 'Ensaio', dataInicio: AGORA + 24 * HORA, duracaoMin: 120,
  localTexto: '', observacoes: '', criadoEm: AGORA, meuTipo: 'integrante', meuStatus: 'pendente', podeGerir: true, podeCancelar: true,
  repete: false, serieId: null, participantes: [], notas: [], pendencias: null, ...extra
});

const conversa = (extra: Partial<ConversaResumo> = {}): ConversaResumo => ({
  id: 5, anuncio: { id: 10, titulo: 'Os Ruídos', formacaoAberta: false }, souAutor: false, outro: { id: 2, nome: 'Rui', instrumentos: [], temFoto: false, fotoVersao: 0 },
  ativos: [], instrumentosOferecidos: [], decisao: 'pendente', estadoCandidatura: 'pendente', ultima: null, naoLidos: 0, encerrado: false, em: AGORA, origem: 'candidatura', ...extra
});

const banda = (extra: Partial<MeuAnuncio> = {}) => ({ id: 10, titulo: 'Os Ruídos', removido: false, meuPapel: 'lider', ...extra } as MeuAnuncio);

const passo = (entrada: Partial<Parameters<typeof escolherProximoPasso>[0]> = {}) =>
  escolherProximoPasso({ ensaios: [], conversas: [], bandas: [], agora: AGORA, ...entrada });

describe('próximo passo do Início', () => {
  it('sem banda, sem ensaio e sem candidatura convida a começar', () => {
    expect(passo().principal.tipo).toBe('comecar');
  });

  it('Ensaio que ainda espera resposta vem antes de tudo', () => {
    const r = passo({
      ensaios: [ensaio()],
      conversas: [conversa({ souAutor: true })],
      bandas: [banda()]
    });
    expect(r.principal.tipo).toBe('responder-presenca');
    expect(r.outros.map(o => o.tipo)).toEqual(['triar']);
  });

  it('Candidato aprovado vê em qual Banda foi aprovado, mesmo sem Ensaio', () => {
    const r = passo({ conversas: [conversa({ decisao: 'aprovado', estadoCandidatura: 'aprovado' })] });
    expect(r.principal).toMatchObject({ tipo: 'aprovado', conversa: { id: 5 } });
  });

  it('Candidato já efetivado (Integrante) não vê mais "aprovado"', () => {
    const r = passo({
      conversas: [conversa({ decisao: 'aprovado', estadoCandidatura: 'aprovado' })],
      bandas: [banda({ meuPapel: 'integrante' })]
    });
    expect(r.principal.tipo).not.toBe('aprovado');
  });

  it('Candidatura encerrada ou recusada não vira passo', () => {
    expect(passo({ conversas: [conversa({ decisao: 'aprovado', encerrado: true })] }).principal.tipo).toBe('comecar');
    expect(passo({ conversas: [conversa({ decisao: 'recusado', estadoCandidatura: 'recusado' })] }).principal.tipo).toBe('comecar');
  });

  it('Líder com Candidaturas pendentes conta quantas e aponta a Banda', () => {
    const r = passo({
      bandas: [banda()],
      conversas: [conversa({ souAutor: true }), conversa({ id: 6, souAutor: true })]
    });
    expect(r.principal).toMatchObject({ tipo: 'triar', quantidade: 2, anuncioId: 10 });
  });

  it('com Candidaturas em Bandas diferentes, não aponta uma só', () => {
    const r = passo({
      bandas: [banda(), banda({ id: 11 })],
      conversas: [conversa({ souAutor: true }), conversa({ id: 6, souAutor: true, anuncio: { id: 11, titulo: 'Outra', formacaoAberta: false } })]
    });
    expect(r.principal).toMatchObject({ tipo: 'triar', quantidade: 2, anuncioId: null });
  });

  it('Ensaio confirmado vira o próximo ensaio; sem Ensaio, o Líder é convidado a marcar um', () => {
    const confirmado = passo({ ensaios: [ensaio({ meuStatus: 'confirmado' })], bandas: [banda()] });
    expect(confirmado.principal.tipo).toBe('proximo-ensaio');
    expect(passo({ bandas: [banda()] }).principal).toMatchObject({ tipo: 'marcar-ensaio', banda: { id: 10 } });
  });

  it('Ensaio que já terminou ou que eu recusei não conta como próximo', () => {
    const passado = ensaio({ dataInicio: AGORA - 5 * HORA });
    const recusado = ensaio({ id: 2, meuStatus: 'recusado', podeGerir: false });
    expect(passo({ ensaios: [passado, recusado], bandas: [banda()] }).principal.tipo).toBe('marcar-ensaio');
  });

  it('Candidato com Candidatura pendente vê de qual Banda espera a resposta, não "Comece"', () => {
    const r = passo({ conversas: [conversa(), conversa({ id: 6, anuncio: { id: 11, titulo: 'Jazz de Ceilândia', formacaoAberta: false } })] });
    expect(r.principal).toMatchObject({ tipo: 'aguardando', conversa: { id: 5, anuncio: { titulo: 'Os Ruídos' } }, quantidade: 2 });
  });

  it('esperar resposta vem depois do que a pessoa pode fazer agora', () => {
    expect(passo({ conversas: [conversa()], bandas: [banda({ id: 20 })] }).principal.tipo).toBe('marcar-ensaio');
    expect(passo({ conversas: [conversa()], ensaios: [ensaio()] }).principal.tipo).toBe('responder-presenca');
  });

  it('Candidatura retirada, com a Vaga fechada ou encerrada não espera resposta', () => {
    for (const fim of [{ estadoCandidatura: 'retirado' }, { estadoCandidatura: 'vaga-fechada' }, { encerrado: true }] as const) {
      expect(passo({ conversas: [conversa(fim)] }).principal.tipo).toBe('comecar');
    }
  });

  it('Banda removida não pede Ensaio', () => {
    expect(passo({ bandas: [banda({ removido: true })] }).principal.tipo).toBe('comecar');
  });
});
