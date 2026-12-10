// Região e Nível no perfil; cada escolha vale na hora.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { Nivel, Regiao } from '@shared/catalogo';
import { erroDe } from '../lib/api.ts';
import { salvarLocalizacao } from '../lib/localizacao.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { SeletorNivel } from './SeletorNivel.tsx';
import { SeletorRegiao } from './SeletorRegiao.tsx';

export function SeletorLocalizacao() {
  const { usuario } = useSessao();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [salvando, setSalvando] = useState(false);
  const { hash } = useLocation();

  // O convite do Início aponta para `#regiao-e-nivel`; o roteador não rola até a âncora sozinho.
  useEffect(() => {
    if (hash !== '#regiao-e-nivel') return;
    const quadro = requestAnimationFrame(() => document.getElementById('regiao-e-nivel')?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(quadro);
  }, [hash]);

  const salvar = async (mudancas: { regiao?: Regiao | null; nivel?: Nivel | null }) => {
    setSalvando(true);
    try {
      await salvarLocalizacao(qc, mudancas);
      avisar('Pronto, anotei.');
    } catch (ex) {
      avisar(erroDe(ex), true);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <section id="regiao-e-nivel" aria-label="Região e Nível" className="grid gap-3.5 rounded-xl border border-borda bg-superficie p-3.5">
      <div>
        <h2 className="text-[0.88rem] font-bold text-forte">Onde você toca e quanto toca</h2>
        <p className="text-[0.82rem] text-suave">O Mural mostra primeiro as bandas da sua Região. Nenhuma banda some.</p>
      </div>
      <SeletorRegiao
        valor={usuario?.regiao ?? ''}
        vazio="Sem preferência"
        desabilitado={salvando}
        aoMudar={r => { void salvar({ regiao: r || null }); }}
      />
      <SeletorNivel
        valor={usuario?.nivel ?? ''}
        vazio="Sem preferência"
        desabilitado={salvando}
        aoMudar={n => { void salvar({ nivel: (n || null) as Nivel | null }); }}
      />
    </section>
  );
}
