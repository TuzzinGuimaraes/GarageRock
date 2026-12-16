// Testes unitários do parser e gerador de CSV da escola (delimitadores, acentos, fórmulas e relatórios).
import { describe, expect, it } from 'vitest';
import {
  escaparCelulaCsv,
  gerarCsv,
  gerarCsvCredenciaisLote,
  MODELO_CSV_ALUNOS,
  normalizarInstrumentoCsv,
  parsearCsvAlunos
} from '../../shared/escola-csv.js';

describe('escola-csv', () => {
  it('normaliza instrumentos tolerando caixa e acentos', () => {
    expect(normalizarInstrumentoCsv('violao')).toBe('Violão');
    expect(normalizarInstrumentoCsv('BATERIA')).toBe('Bateria');
    expect(normalizarInstrumentoCsv('contrabaixo acustico')).toBe('Contrabaixo acústico');
    expect(normalizarInstrumentoCsv('instrumento-inexistente')).toBeNull();
  });

  it('escapa fórmulas contra CSV injection e gera UTF-8 BOM', () => {
    expect(escaparCelulaCsv('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escaparCelulaCsv('+123')).toBe("'+123");
    expect(escaparCelulaCsv('-10')).toBe("'-10");
    expect(escaparCelulaCsv('@cmd')).toBe("'@cmd");
    expect(escaparCelulaCsv('Nome, com "aspas"')).toBe('"Nome, com ""aspas"""');
    const csv = gerarCsv(['A', 'B'], [['x', '=1+1']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("x,'=1+1");
  });

  it('parseia o modelo padrão (vírgula) e CSV exportado do Excel BR (ponto e vírgula)', () => {
    const r1 = parsearCsvAlunos(MODELO_CSV_ALUNOS);
    expect(r1.erroCabecalho).toBeUndefined();
    expect(r1.linhas).toHaveLength(2);
    expect(r1.linhas[0]).toMatchObject({
      linha: 2,
      nome: 'Lia Souza',
      email: 'lia.aluna@exemplo.com',
      instrumentos: ['Guitarra', 'Voz'],
      faixaEtaria: 'adulto'
    });
    expect(r1.linhas[1]).toMatchObject({
      linha: 3,
      nome: 'Enzo Silva',
      faixaEtaria: 'menor',
      responsavelNome: 'Cláudia Silva',
      consentimentoResponsavel: true
    });

    const excelBr = [
      'Nome;E-mail;Instrumentos;Faixa;Responsavel_Nome;Responsavel_Contato;Autorizacao_LGPD',
      'Ana;ana@escola.com;"violao, voz";adulto;;;',
      'Leo;leo@escola.com;bateria;-18;Maria;(61) 99999-1111;SIM'
    ].join('\r\n');
    const r2 = parsearCsvAlunos(excelBr);
    expect(r2.erroCabecalho).toBeUndefined();
    expect(r2.linhas).toHaveLength(2);
    expect(r2.linhas[0].instrumentos).toEqual(['Violão', 'Voz']);
    expect(r2.linhas[1].faixaEtaria).toBe('menor');
    expect(r2.linhas[1].consentimentoResponsavel).toBe(true);
  });

  it('recusa cabeçalho sem colunas obrigatórias, preserva DJ / eletrônicos e não silencia faixa inválida', () => {
    expect(parsearCsvAlunos('nome,telefone\nAna,123').erroCabecalho).toMatch(/Cabeçalho inválido/);
    const dj = parsearCsvAlunos('nome,email,instrumentos,faixa\nLeo,leo@e.com,"DJ / eletrônicos;Voz",menro');
    expect(dj.linhas[0].instrumentos).toEqual(['DJ / eletrônicos', 'Voz']);
    expect(dj.linhas[0].faixaEtaria).toBe('menro');

    const cred = gerarCsvCredenciaisLote([
      { linha: 2, nome: 'Lia', email: 'lia@e.com', faixaEtaria: 'adulto', status: 'criado', senhaTemporaria: 'ABCD-2345-EFGH' },
      { linha: 3, nome: 'Rui', email: 'rui@e.com', faixaEtaria: 'adulto', status: 'vinculado' },
      { linha: 4, nome: 'Bad', email: 'bad', faixaEtaria: 'adulto', status: 'erro', motivo: 'E-mail inválido' }
    ]);
    expect(cred).toContain('ABCD-2345-EFGH');
    expect(cred).not.toContain('rui@e.com');
    expect(cred).not.toContain('Bad');
  });
});
