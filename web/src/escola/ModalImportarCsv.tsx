// Modais de importação em lote (CSV) de alunos e entrega única de credenciais temporárias.
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Download, Upload } from 'lucide-react';
import {
  gerarCsvCredenciaisLote,
  MODELO_CSV_ALUNOS,
  parsearCsvAlunos
} from '@shared/escola-csv';
import { MAX_ALUNOS_LOTE } from '@shared/schemas';
import type { EscolaResumo, ResultadoImportacaoLote } from '@shared/tipos';
import { api, erroDe } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { ModalEscola } from './ModalEscola.tsx';
import { SeletorEscolaDestino } from './FiltroMultiEscolas.tsx';

export function baixarArquivoCsv(conteudo: string, nomeArquivo: string): void {
  const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ModalImportarAlunosCsv({
  escolaId,
  escolas,
  aoFechar,
  aoConcluir
}: {
  escolaId: number;
  escolas?: EscolaResumo[];
  aoFechar: () => void;
  aoConcluir: (resultado: ResultadoImportacaoLote) => void;
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const multi = Boolean(escolas && escolas.length > 1);
  const [escolaDestino, setEscolaDestino] = useState<number | ''>(multi ? '' : escolaId);
  const [textoCsv, setTextoCsv] = useState('');
  const [nomeArquivo, setNomeArquivo] = useState('');

  const destinoId = typeof escolaDestino === 'number' ? escolaDestino : escolaId;
  const analisado = textoCsv.trim() ? parsearCsvAlunos(textoCsv) : { linhas: [] };
  const acimaDoLimite = analisado.linhas.length > MAX_ALUNOS_LOTE;

  const importarMut = useMutation({
    mutationFn: () => api.post<ResultadoImportacaoLote>(`/api/escola/${destinoId}/alunos/lote`, {
      linhas: analisado.linhas
    }),
    onSuccess: res => {
      qc.invalidateQueries({ queryKey: ['escola'] });
      aoFechar();
      aoConcluir(res);
    },
    onError: e => avisar(erroDe(e), true)
  });

  const lerArquivo = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    setNomeArquivo(arquivo.name);
    const conteudo = await arquivo.text();
    setTextoCsv(conteudo);
  };

  const podeEnviar = Boolean(
    !importarMut.isPending
    && (!multi || typeof escolaDestino === 'number')
    && !analisado.erroCabecalho
    && analisado.linhas.length > 0
    && !acimaDoLimite
  );

  return (
    <ModalEscola
      titulo="Importar alunos em lote (CSV)"
      aoFechar={aoFechar}
      onSubmit={e => {
        e.preventDefault();
        if (podeEnviar) importarMut.mutate();
      }}
      rodape={
        <>
          <button
            type="button"
            onClick={aoFechar}
            className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte hover:bg-alta"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!podeEnviar}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte disabled:opacity-50"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {importarMut.isPending ? 'Importando...' : `Importar ${analisado.linhas.length > 0 ? `(${analisado.linhas.length})` : ''}`}
          </button>
        </>
      }
    >
      {multi && escolas && (
        <SeletorEscolaDestino escolas={escolas} valor={escolaDestino} aoMudar={setEscolaDestino} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borda bg-alta px-3.5 py-3 text-[0.84rem]">
        <p className="m-0 text-texto">
          Aceita <strong>.csv</strong> (vírgula ou ponto e vírgula), até {MAX_ALUNOS_LOTE} alunos. Contas existentes são vinculadas automaticamente; novos alunos ganham <strong>Senha temporária (7 dias)</strong>.
        </p>
        <button
          type="button"
          onClick={() => baixarArquivoCsv(MODELO_CSV_ALUNOS, 'modelo-alunos-garage-rock.csv')}
          className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-bold text-forte hover:bg-fundo"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Baixar modelo CSV
        </button>
      </div>

      <label className="grid gap-1.5 text-[0.82rem] font-bold text-forte">
        <span>Selecionar arquivo CSV</span>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={e => { void lerArquivo(e.target.files?.[0]); }}
          className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 py-2 text-[0.86rem] font-normal text-forte file:mr-3 file:rounded-md file:border-0 file:bg-alta file:px-3 file:py-1 file:font-bold file:text-forte"
        />
        {nomeArquivo && <span className="text-[0.78rem] font-normal text-suave">Arquivo carregado: {nomeArquivo}</span>}
      </label>

      <label className="grid gap-1.5 text-[0.82rem] font-bold text-forte">
        <span>Ou cole o conteúdo CSV aqui</span>
        <textarea
          rows={6}
          value={textoCsv}
          onChange={e => setTextoCsv(e.target.value)}
          placeholder={'nome,email,instrumentos,faixa,responsavel_nome,responsavel_contato,autorizacao_lgpd\nLia Souza,lia@escola.com,Guitarra;Voz,adulto,,,\nEnzo Silva,enzo@escola.com,Bateria,menor,Cláudia Silva,(61) 99999-0000,sim'}
          className="rounded-lg border border-borda bg-fundo p-3 font-mono text-[0.8rem] font-normal text-forte"
        />
      </label>

      {analisado.erroCabecalho && (
        <div role="alert" className="rounded-lg border border-erro/40 bg-erro-tint px-3.5 py-2.5 text-[0.84rem] font-semibold text-erro">
          {analisado.erroCabecalho}
        </div>
      )}
      {acimaDoLimite && (
        <div role="alert" className="rounded-lg border border-erro/40 bg-erro-tint px-3.5 py-2.5 text-[0.84rem] font-semibold text-erro">
          O arquivo tem {analisado.linhas.length} linhas. Divida em lotes de até {MAX_ALUNOS_LOTE} alunos.
        </div>
      )}
      {!analisado.erroCabecalho && analisado.linhas.length > 0 && !acimaDoLimite && (
        <div className="rounded-lg border border-borda bg-alta px-3.5 py-2.5 text-[0.84rem] text-texto">
          <strong className="text-forte">{analisado.linhas.length} linha(s) pronta(s) para envio</strong> ·{' '}
          {analisado.linhas.filter(l => l.faixaEtaria === 'menor').length} juvenil(-is) (-18) ·{' '}
          {analisado.linhas.filter(l => l.faixaEtaria === 'adulto').length} adulto(s) (18+).
        </div>
      )}
    </ModalEscola>
  );
}

export function ModalResultadoImportacao({
  resultado,
  aoFechar
}: {
  resultado: ResultadoImportacaoLote;
  aoFechar: () => void;
}) {
  const { avisar } = useAppUi();
  const [copiado, setCopiado] = useState(false);
  const { resumo, validadeDias, linhas } = resultado;

  const baixarCredenciais = () => {
    const csv = gerarCsvCredenciaisLote(linhas);
    baixarArquivoCsv(csv, 'credenciais-alunos-garage-rock.csv');
    avisar('CSV de credenciais baixado.');
  };

  const copiarResumo = async () => {
    const texto = linhas.map(l => {
      if (l.status === 'criado') return `${l.nome} (${l.email}) — Senha temporária (${validadeDias} dias): ${l.senhaTemporaria}`;
      if (l.status === 'vinculado') return `${l.nome} (${l.email}) — Conta existente vinculada`;
      return `Linha ${l.linha} (${l.email}) — Erro: ${l.motivo}`;
    }).join('\n');
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      avisar('Resumo copiado.');
    } catch {
      avisar('Não foi possível copiar automaticamente.', true);
    }
  };

  return (
    <ModalEscola
      titulo="Resultado da importação"
      bloquearFecharFora
      aoFechar={aoFechar}
      rodape={
        <>
          {resumo.criados > 0 && (
            <button
              type="button"
              onClick={baixarCredenciais}
              className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Baixar CSV de credenciais
            </button>
          )}
          <button
            type="button"
            onClick={() => void copiarResumo()}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3.5 text-[0.86rem] font-bold text-forte hover:bg-alta"
          >
            {copiado ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copiado ? 'Copiado' : 'Copiar resumo'}
          </button>
          <button
            type="button"
            onClick={aoFechar}
            className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte hover:bg-alta"
          >
            Já salvei, fechar
          </button>
        </>
      }
    >
      <div className="flex flex-wrap gap-2 text-[0.82rem]">
        <span className="rounded-full bg-ok-tint px-3 py-1 font-bold text-ok">{resumo.criados} criado(s)</span>
        <span className="rounded-full bg-azul-tint px-3 py-1 font-bold text-azul">{resumo.vinculados} vinculado(s)</span>
        <span className={`rounded-full px-3 py-1 font-bold ${resumo.erros > 0 ? 'bg-erro-tint text-erro' : 'bg-alta text-suave'}`}>
          {resumo.erros} erro(s)
        </span>
      </div>

      {resumo.criados > 0 && (
        <div className="rounded-lg border border-aviso/40 bg-aviso-tint px-3.5 py-2.5 text-[0.84rem] text-forte">
          As senhas temporárias abaixo valem por <strong>{validadeDias} dias</strong> para o primeiro acesso e são exibidas <strong>uma única vez</strong>. Baixe o CSV ou copie antes de fechar.
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-borda">
        <table className="w-full border-collapse text-left text-[0.82rem]">
          <caption className="sr-only">Linhas processadas na importação em lote</caption>
          <thead>
            <tr className="border-b border-borda bg-alta text-[0.75rem] font-bold uppercase tracking-wider text-suave">
              <th scope="col" className="px-3 py-2">Linha</th>
              <th scope="col" className="px-3 py-2">Aluno</th>
              <th scope="col" className="px-3 py-2">Situação</th>
              <th scope="col" className="px-3 py-2">Senha temporária / Detalhe</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={`${l.linha}-${i}`} className="border-b border-borda/60 last:border-b-0">
                <td className="px-3 py-2 text-suave">{l.linha}</td>
                <td className="px-3 py-2">
                  <strong className="block text-forte">{l.nome}</strong>
                  <span className="text-[0.78rem] text-suave">{l.email}</span>
                </td>
                <td className="px-3 py-2">
                  {l.status === 'criado' && <span className="rounded-full bg-ok-tint px-2 py-0.5 text-[0.75rem] font-bold text-ok">Criado</span>}
                  {l.status === 'vinculado' && <span className="rounded-full bg-azul-tint px-2 py-0.5 text-[0.75rem] font-bold text-azul">Vinculado</span>}
                  {l.status === 'erro' && <span className="rounded-full bg-erro-tint px-2 py-0.5 text-[0.75rem] font-bold text-erro">Erro</span>}
                </td>
                <td className="px-3 py-2">
                  {l.status === 'criado' && l.senhaTemporaria ? (
                    <code data-testid="senha-lote-gerada" className="rounded bg-alta px-2 py-0.5 font-mono font-bold text-forte select-all">
                      {l.senhaTemporaria}
                    </code>
                  ) : l.status === 'vinculado' ? (
                    <span className="text-suave">Conta já existente vinculada (senha mantida)</span>
                  ) : (
                    <span className="font-semibold text-erro">{l.motivo}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ModalEscola>
  );
}
