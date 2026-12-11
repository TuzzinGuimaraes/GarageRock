// Ações de compartilhamento (WhatsApp/copiar) e agenda no detalhe do Ensaio.
import { useState } from 'react';
import { CalendarPlus, Copy, Download, MessageCircle, Share2 } from 'lucide-react';
import { formatarDataHora, formatarDuracao } from '@shared/tempo';
import type { Ensaio } from '@shared/tipos';
import { baixarIcsEnsaio, resumoEnsaioParaCompartilhar, urlDoEnsaio, urlGoogleAgenda, urlWhatsApp } from '../lib/agenda.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Folha } from './Folha.tsx';

async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch { /* fallback abaixo */ }
  try {
    const area = document.createElement('textarea');
    area.value = texto;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function FolhaCompartilharEnsaio({ ensaio, aoFechar }: { ensaio: Ensaio; aoFechar: () => void }) {
  const { avisar } = useAppUi();
  const resumo = resumoEnsaioParaCompartilhar(ensaio, window.location.origin);

  const copiar = async () => {
    const ok = await copiarTexto(resumo);
    if (ok) {
      avisar('Resumo do ensaio copiado.');
      aoFechar();
    } else {
      avisar('Não foi possível copiar automaticamente.', true);
    }
  };

  return (
    <Folha titulo="Compartilhar ensaio" compacta aoFechar={aoFechar}>
      <p className="whitespace-pre-wrap break-words rounded-xl border border-borda bg-fundo p-3 text-[0.82rem] leading-relaxed text-texto">
        {resumo}
      </p>
      <div className="grid gap-2">
        <a
          href={urlWhatsApp(resumo)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={aoFechar}
          className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca no-underline"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span>Abrir no WhatsApp</span>
        </a>
        <button
          type="button"
          onClick={copiar}
          className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-borda bg-fundo px-4 text-[0.88rem] font-bold text-forte"
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
          <span>Copiar resumo</span>
        </button>
      </div>
    </Folha>
  );
}

export function FolhaAgendaEnsaio({ ensaio, aoFechar }: { ensaio: Ensaio; aoFechar: () => void }) {
  const { avisar } = useAppUi();
  const origem = window.location.origin;

  const baixar = () => {
    baixarIcsEnsaio(ensaio, origem);
    avisar('Arquivo .ics baixado.');
    aoFechar();
  };

  return (
    <Folha titulo="Adicionar à agenda" compacta aoFechar={aoFechar}>
      <div className="grid gap-1 rounded-xl border border-borda bg-fundo px-3.5 py-2.5 text-[0.84rem]">
        <strong className="text-forte">{ensaio.banda.titulo} — {ensaio.titulo}</strong>
        <span className="text-suave">
          {formatarDataHora(ensaio.dataInicio)} ({formatarDuracao(ensaio.duracaoMin)})
          {ensaio.repete ? ' · Repete toda semana' : ''}
        </span>
      </div>
      <div className="grid gap-2">
        <a
          href={urlGoogleAgenda(ensaio, origem)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={aoFechar}
          className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca no-underline"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden="true" />
          <span>Google Agenda</span>
        </a>
        <button
          type="button"
          onClick={baixar}
          className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-borda bg-fundo px-4 text-[0.88rem] font-bold text-forte"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Baixar .ics (Apple/Outlook)</span>
        </button>
      </div>
    </Folha>
  );
}

export function BotoesAcoesEnsaio({ ensaio }: { ensaio: Ensaio }) {
  const [compartilharAberto, setCompartilharAberto] = useState(false);
  const [agendaAberta, setAgendaAberta] = useState(false);

  const compartilhar = async () => {
    const origem = window.location.origin;
    const resumo = resumoEnsaioParaCompartilhar(ensaio, origem);
    const url = urlDoEnsaio(ensaio.id, origem);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${ensaio.banda.titulo} — ${ensaio.titulo}`,
          text: resumo,
          url
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    setCompartilharAberto(true);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-t border-borda pt-2.5">
        <button
          type="button"
          onClick={compartilhar}
          className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-borda bg-fundo px-3 text-[0.8rem] font-bold text-forte"
        >
          <Share2 className="h-4 w-4 text-marca-texto" aria-hidden="true" />
          <span>Compartilhar</span>
        </button>
        <button
          type="button"
          onClick={() => setAgendaAberta(true)}
          className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-borda bg-fundo px-3 text-[0.8rem] font-bold text-forte"
        >
          <CalendarPlus className="h-4 w-4 text-marca-texto" aria-hidden="true" />
          <span>Agenda</span>
        </button>
      </div>

      {compartilharAberto && (
        <FolhaCompartilharEnsaio ensaio={ensaio} aoFechar={() => setCompartilharAberto(false)} />
      )}
      {agendaAberta && (
        <FolhaAgendaEnsaio ensaio={ensaio} aoFechar={() => setAgendaAberta(false)} />
      )}
    </>
  );
}
