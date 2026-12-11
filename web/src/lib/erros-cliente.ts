// Captura best-effort de erros no navegador e envio para POST /api/erros-cliente (mantém connect-src 'self').

export const LIMITE_RELATOS_SESSAO = 5;

const PADROES_IGNORADOS = [
  /failed to fetch/i,
  /networkerror/i,
  /load failed/i,
  /aborterror/i,
  /resizeobserver loop/i,
  /sem conexão\./i
];

export function deveIgnorarErroCliente(mensagem: string): boolean {
  const limpa = mensagem.trim();
  if (!limpa) return true;
  return PADROES_IGNORADOS.some(p => p.test(limpa));
}

export interface RelatoErroCliente {
  mensagem: string;
  pilha?: string;
  rota?: string;
}

export function criarRelatorCliente(
  enviar: (corpo: { mensagem: string; pilha: string; rota: string }) => void,
  limite = LIMITE_RELATOS_SESSAO
) {
  let enviados = 0;
  return (relato: RelatoErroCliente): boolean => {
    if (enviados >= limite) return false;
    if (deveIgnorarErroCliente(relato.mensagem)) return false;
    enviados++;
    try {
      enviar({
        mensagem: relato.mensagem.trim().slice(0, 500),
        pilha: (relato.pilha ?? '').slice(0, 4000),
        rota: (relato.rota ?? '').slice(0, 200)
      });
    } catch {
      // Melhor esforço: falha ao relatar nunca derruba a interface.
    }
    return true;
  };
}

function enviarParaApi(corpo: { mensagem: string; pilha: string; rota: string }): void {
  void fetch('/api/erros-cliente', {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo)
  }).catch(() => {});
}

export const relatarErroCliente = criarRelatorCliente(enviarParaApi);

let instalado = false;

export function instalarCapturaGlobalDeErros(): void {
  if (instalado || typeof window === 'undefined') return;
  instalado = true;

  window.addEventListener('error', ev => {
    const err = ev.error as Error | undefined;
    relatarErroCliente({
      mensagem: err?.message || ev.message || 'Erro no navegador',
      pilha: err?.stack || (ev.filename ? `${ev.filename}:${ev.lineno}:${ev.colno}` : ''),
      rota: window.location.pathname
    });
  });

  window.addEventListener('unhandledrejection', ev => {
    const r = ev.reason;
    const mensagem = r instanceof Error ? r.message : typeof r === 'string' ? r : 'Promessa rejeitada sem tratamento';
    const pilha = r instanceof Error ? (r.stack ?? '') : '';
    relatarErroCliente({ mensagem, pilha, rota: window.location.pathname });
  });
}
