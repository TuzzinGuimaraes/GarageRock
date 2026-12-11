// Barreira global de erro React: evita tela branca, oferece recuperação no visual Disco & Capa e relata o erro à API.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';
import { relatarErroCliente } from '../lib/erros-cliente.ts';

interface Props {
  children: ReactNode;
}

interface Estado {
  falhou: boolean;
}

export class BarreiraDeErro extends Component<Props, Estado> {
  state: Estado = { falhou: false };

  static getDerivedStateFromError(): Estado {
    return { falhou: true };
  }

  componentDidCatch(erro: Error, info: ErrorInfo): void {
    const pilha = [erro.stack, info.componentStack].filter(Boolean).join('\n');
    relatarErroCliente({
      mensagem: erro.message || erro.name || 'Erro de renderização',
      pilha,
      rota: typeof window !== 'undefined' ? window.location.pathname : ''
    });
  }

  render(): ReactNode {
    if (!this.state.falhou) return this.props.children;
    return (
      <main className="grid min-h-dvh place-items-center bg-fundo px-4 py-8 text-texto">
        <section
          role="alert"
          className="grid w-full max-w-[420px] justify-items-center gap-4 rounded-2xl border-2 border-erro/40 bg-superficie px-6 py-8 text-center shadow-sm"
        >
          <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-full bg-erro-tint text-erro">
            <AlertTriangle className="h-6 w-6" strokeWidth={2} />
          </span>
          <div className="grid gap-1.5">
            <h1 className="font-display text-[1.35rem] font-bold text-forte">Algo deu errado nesta tela</h1>
            <p className="text-[0.92rem] text-suave">
              O problema já foi registrado para a equipe. Recarregue a página ou volte ao início.
            </p>
          </div>
          <div className="flex w-full flex-col gap-2 pt-1 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-marca px-5 text-[0.92rem] font-bold text-sobre-marca"
            >
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              <span>Recarregar</span>
            </button>
            <a
              href="/"
              className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border-2 border-borda bg-superficie px-5 text-[0.92rem] font-bold text-forte no-underline"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Voltar ao início</span>
            </a>
          </div>
        </section>
      </main>
    );
  }
}
