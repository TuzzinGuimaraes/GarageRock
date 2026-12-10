// Contexto leve de toast e prompt contextual de Web Push.
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Folha } from '../components/Folha.tsx';
import { ativarPush, chavePerguntado, pushAtivoNesteAparelho, suportePush } from './push.ts';

interface ToastState {
  texto: string;
  erro: boolean;
}

interface AppUiContextValue {
  avisar: (texto: string, erro?: boolean) => void;
  perguntarPush: (motivo: string, usuarioId?: number) => void;
}

const AppUiContext = createContext<AppUiContextValue | null>(null);

export function AppUiProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const [pushMotivo, setPushMotivo] = useState<string | null>(null);
  const [ativando, setAtivando] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const avisar = useCallback((texto: string, erro = false) => {
    setToast({ texto, erro });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  const perguntarPush = useCallback((motivo: string, usuarioId?: number) => {
    if (!suportePush().ok) return;
    if (Notification.permission === 'granted') {
      pushAtivoNesteAparelho().then(ativo => {
        if (!ativo) ativarPush().catch(() => {});
      }).catch(() => {});
      return;
    }
    const chave = chavePerguntado(usuarioId);
    if (localStorage.getItem(chave) || Notification.permission !== 'default') return;
    localStorage.setItem(chave, '1');
    setPushMotivo(motivo);
  }, []);

  return (
    <AppUiContext.Provider value={{ avisar, perguntarPush }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className={`fixed bottom-[calc(var(--abas)+12px+env(safe-area-inset-bottom))] left-3 right-3 z-30 mx-auto max-w-[496px] rounded-xl px-4 py-3 text-[0.9rem] font-semibold shadow-lg transition-opacity ${
          toast ? 'opacity-100' : 'pointer-events-none opacity-0'
        } ${toast?.erro ? 'bg-erro text-white' : 'bg-forte text-fundo'}`}
      >
        {toast?.texto}
      </div>

      {pushMotivo && (
        <Folha titulo="Quer ser avisado no celular?" compacta aoFechar={() => setPushMotivo(null)}>
          <div className="grid gap-3">
            <p className="text-forte">{pushMotivo}</p>
            <p className="text-[0.88rem] text-suave">
              Se preferir não, os avisos continuam aparecendo dentro do app. Dá para mudar depois em Conta.
            </p>
            <div className="grid gap-2">
              <button
                type="button"
                disabled={ativando}
                className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50"
                onClick={async () => {
                  setAtivando(true);
                  try {
                    await ativarPush();
                    avisar('Notificações ativadas neste aparelho.');
                  } catch (e) {
                    avisar(e instanceof Error ? e.message : 'Não foi possível ativar notificações.');
                  } finally {
                    setAtivando(false);
                    setPushMotivo(null);
                  }
                }}
              >
                Permitir notificações
              </button>
              <button
                type="button"
                className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte"
                onClick={() => setPushMotivo(null)}
              >
                Agora não
              </button>
            </div>
          </div>
        </Folha>
      )}
    </AppUiContext.Provider>
  );
}

export function useAppUi() {
  const ctx = useContext(AppUiContext);
  if (!ctx) throw new Error('useAppUi deve ser usado dentro de AppUiProvider');
  return ctx;
}
