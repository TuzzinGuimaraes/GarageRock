import { describe, expect, it } from 'vitest';
import { FUSO_BRASILIA } from '../../shared/tempo.js';
import type { Ensaio } from '../../shared/tipos.js';
import { gerarIcsEnsaio, resumoEnsaioParaCompartilhar, urlGoogleAgenda, urlWhatsApp } from '../../web/src/lib/agenda.js';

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

describe('adicionar Ensaio à agenda (Google Agenda e .ics)', () => {
  const AGORA_MS = Date.UTC(2026, 11, 11, 15, 30, 0);

  it('monta URL do Google Agenda com datas UTC, título, local, detalhes sem Pós-ensaio e sem RRULE em ensaio avulso', () => {
    const href = urlGoogleAgenda(criarEnsaio({ duracaoMin: 90 }), 'https://garage-rock.vercel.app/');
    const u = new URL(href);

    expect(u.origin + u.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(u.searchParams.get('action')).toBe('TEMPLATE');
    expect(u.searchParams.get('text')).toBe('Os Ruídos — Ensaio de sábado');
    expect(u.searchParams.get('dates')).toBe('20261219T220000Z/20261219T233000Z');
    expect(u.searchParams.get('location')).toBe('Estúdio 404, Asa Norte');
    expect(u.searchParams.get('recur')).toBeNull();

    const details = u.searchParams.get('details') ?? '';
    expect(details).toContain('Passar música nova');
    expect(details).toContain('https://garage-rock.vercel.app/ensaios?ensaio=77');
    expect(details).not.toContain('SEGREDO POS ENSAIO PRIVADO');
    expect(details).not.toContain('Afinar caixa');
  });

  it('inclui recur=RRULE:FREQ=WEEKLY no Google Agenda quando repete é true e omite location quando vazio', () => {
    const href = urlGoogleAgenda(criarEnsaio({ repete: true, localTexto: '' }), 'https://garage-rock.vercel.app');
    const u = new URL(href);

    expect(u.searchParams.get('recur')).toBe('RRULE:FREQ=WEEKLY');
    expect(u.searchParams.get('location')).toBeNull();
  });

  it('gera arquivo .ics RFC 5545 válido com CRLF, UTC, UID estável e escape de caracteres especiais', () => {
    const ensaioEspecial = criarEnsaio({
      id: 91,
      titulo: 'Ensaio; som, teste\\final',
      localTexto: 'Sala 2, Bloco B; Asa Sul\nSubsolo',
      notas: [
        { id: 1, autorId: 1, autorNome: 'Ana', momento: 'pauta', texto: 'Música A, B; parte\\1', concluido: false, criadoEm: INICIO_MS },
        { id: 2, autorId: 1, autorNome: 'Ana', momento: 'pos_ensaio', texto: 'Nota privada', concluido: false, criadoEm: INICIO_MS }
      ]
    });

    const ics = gerarIcsEnsaio(ensaioEspecial, 'https://garage-rock.vercel.app', AGORA_MS);

    expect(ics.endsWith('\r\n')).toBe(true);
    // Nenhuma quebra de linha solta sem CR antes.
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');

    const linhas = ics.replace(/\r\n /g, '').split('\r\n');
    expect(linhas).toContain('BEGIN:VCALENDAR');
    expect(linhas).toContain('VERSION:2.0');
    expect(linhas).toContain('BEGIN:VEVENT');
    expect(linhas).toContain('UID:ensaio-91@garage-rock');
    expect(linhas).toContain('DTSTAMP:20261211T153000Z');
    expect(linhas).toContain('DTSTART:20261219T220000Z');
    expect(linhas).toContain('DTEND:20261220T000000Z');
    expect(linhas).toContain('SUMMARY:Os Ruídos — Ensaio\\; som\\, teste\\\\final');
    expect(linhas).toContain('LOCATION:Sala 2\\, Bloco B\\; Asa Sul\\nSubsolo');
    expect(linhas).toContain('URL:https://garage-rock.vercel.app/ensaios?ensaio=91');
    expect(linhas).toContain('END:VEVENT');
    expect(linhas).toContain('END:VCALENDAR');
    expect(linhas.some(l => l.startsWith('RRULE:'))).toBe(false);

    const linhaDesc = linhas.find(l => l.startsWith('DESCRIPTION:')) ?? '';
    expect(linhaDesc).toContain('Música A\\, B\\; parte\\\\1');
    expect(linhaDesc).toContain('https://garage-rock.vercel.app/ensaios?ensaio=91');
    expect(linhaDesc).not.toContain('Nota privada');
  });

  it('inclui RRULE:FREQ=WEEKLY no .ics somente quando repete é true', () => {
    const ics = gerarIcsEnsaio(criarEnsaio({ repete: true, localTexto: '' }), 'https://garage-rock.vercel.app', AGORA_MS);
    const linhas = ics.replace(/\r\n /g, '').split('\r\n');

    expect(linhas).toContain('RRULE:FREQ=WEEKLY');
    expect(linhas.some(l => l.startsWith('LOCATION:'))).toBe(false);
  });

  it('aplica line folding RFC 5545 em linhas acima de 75 octetos UTF-8 sem corromper acentos', () => {
    const tituloLongo = 'Ensaio geral de preparação para o festival de garagem em Brasília — edição especial';
    const itemLongo = 'Passar arranjo completo da música nova com atenção à virada de bateria e dinâmica de refrão';
    const ics = gerarIcsEnsaio(
      criarEnsaio({
        titulo: tituloLongo,
        notas: [
          { id: 1, autorId: 1, autorNome: 'Ana', momento: 'pauta', texto: itemLongo, concluido: false, criadoEm: INICIO_MS }
        ]
      }),
      'https://garage-rock.vercel.app',
      AGORA_MS
    );

    const linhasFisicas = ics.split('\r\n');
    expect(linhasFisicas.some(l => l.startsWith(' '))).toBe(true);
    for (const linha of linhasFisicas) {
      expect(Buffer.byteLength(linha, 'utf8'), `linha > 75 octetos: "${linha}"`).toBeLessThanOrEqual(75);
    }

    // Ao desdobrar (RFC 5545: remover CRLF seguido de espaço), o conteúdo volta intacto.
    const desdobrado = ics.replace(/\r\n /g, '');
    expect(desdobrado).toContain(`SUMMARY:Os Ruídos — ${tituloLongo}`);
    expect(desdobrado).toContain(itemLongo);
  });
});
