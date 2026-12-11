import { describe, expect, it } from 'vitest';
import { FUSO_BRASILIA } from '../../shared/tempo.ts';
import type { Ensaio } from '../../shared/tipos.ts';
import { resumoEnsaioParaCompartilhar, urlWhatsApp } from '../../web/src/lib/agenda.ts';

// 2026-12-19 19:00 em Brasília (UTC-3) = 2026-12-19T22:00:00Z (Sáb, 19 dez)
const INICIO_MS = Date.UTC(2026, 11, 19, 22, 0, 0);

function criarEnsaio(extra: Partial<Ensaio> = {}): Ensaio {
  return {
    id: 77,
    banda: { id: 10, titulo: 'Os Ruídos' },
    criadorId: 1,
    titulo: 'Ensaio de sábado',
    dataInicio: INICIO_MS,
    duracaoMin: 120,
    localTexto: 'Estúdio 404, Asa Norte',
    observacoes: '',
    criadoEm: INICIO_MS - 86_400_000,
    meuTipo: 'integrante',
    meuStatus: 'confirmado',
    podeGerir: true,
    podeCancelar: true,
    repete: false,
    serieId: null,
    participantes: [],
    notas: [
      { id: 1, autorId: 1, autorNome: 'Ana', momento: 'pauta', texto: 'Passar música nova', concluido: false, criadoEm: INICIO_MS },
      { id: 2, autorId: 1, autorNome: 'Ana', momento: 'pauta', texto: 'Afinar caixa', concluido: true, criadoEm: INICIO_MS },
      { id: 3, autorId: 1, autorNome: 'Ana', momento: 'pauta', texto: 'Definir setlist', concluido: false, criadoEm: INICIO_MS },
      { id: 4, autorId: 1, autorNome: 'Ana', momento: 'pos_ensaio', texto: 'SEGREDO POS ENSAIO PRIVADO', concluido: false, criadoEm: INICIO_MS }
    ],
    pendencias: null,
    ...extra
  };
}

describe('compartilhar Ensaio no WhatsApp', () => {
  it('monta resumo com Banda, título, data/hora, duração, local, itens pendentes da Pauta e link, sem Pós-ensaio nem concluídos', () => {
    const resumo = resumoEnsaioParaCompartilhar(
      criarEnsaio(),
      'https://garage-rock.vercel.app/',
      { fuso: FUSO_BRASILIA }
    );

    expect(resumo).toContain('Os Ruídos');
    expect(resumo).toContain('Ensaio de sábado');
    expect(resumo).toContain('Sáb, 19 dez · 19:00');
    expect(resumo).toContain('2h');
    expect(resumo).toContain('Estúdio 404, Asa Norte');
    expect(resumo).toContain('Passar música nova');
    expect(resumo).toContain('Definir setlist');
    expect(resumo).toContain('https://garage-rock.vercel.app/ensaios?ensaio=77');

    // Nunca inclui notas privadas de Pós-ensaio nem itens já concluídos da Pauta.
    expect(resumo).not.toContain('SEGREDO POS ENSAIO PRIVADO');
    expect(resumo).not.toContain('Afinar caixa');
  });

  it('omite linha de local e seção de Pauta quando não existem', () => {
    const resumo = resumoEnsaioParaCompartilhar(
      criarEnsaio({ localTexto: '   ', notas: [] }),
      'https://garage-rock.vercel.app',
      { fuso: FUSO_BRASILIA }
    );

    expect(resumo).not.toContain('Local:');
    expect(resumo).not.toContain('Pauta:');
    expect(resumo).toContain('https://garage-rock.vercel.app/ensaios?ensaio=77');
  });

  it('usa o fuso atual (UTC no runner) quando nenhum fuso é passado', () => {
    const resumo = resumoEnsaioParaCompartilhar(criarEnsaio(), 'https://garage-rock.vercel.app');
    expect(resumo).toContain('Sáb, 19 dez · 22:00');
  });

  it('gera URL do WhatsApp com texto escapado', () => {
    const link = urlWhatsApp('Ensaio: Os Ruídos\nSáb, 19 dez & Rock');
    expect(link).toBe('https://wa.me/?text=Ensaio%3A%20Os%20Ru%C3%ADdos%0AS%C3%A1b%2C%2019%20dez%20%26%20Rock');
  });
});
