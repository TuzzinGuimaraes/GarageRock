// Centro operacional /admin (chunk lazy-loaded): Visão geral, Escolas, Contas, Saúde e Moderação.
import { Link, useSearchParams } from 'react-router-dom';
import { lerSecaoAdmin, SECOES_ADMIN } from '../lib/admin-nav.ts';
import { useSessao } from '../lib/sessao.ts';
import { AbaVisaoGeral } from '../admin/AbaVisaoGeral.tsx';
import { AbaEscolasAdmin } from '../admin/AbaEscolasAdmin.tsx';
import { AbaContasAdmin } from '../admin/AbaContasAdmin.tsx';
import { AbaSaudeAdmin } from '../admin/AbaSaudeAdmin.tsx';
import { AbaModeracaoAdmin } from '../admin/AbaModeracaoAdmin.tsx';

export function AdminPage() {
  const { usuario } = useSessao();
  const [params] = useSearchParams();
  const aba = lerSecaoAdmin(params.get('aba'));

  if (usuario?.papel !== 'admin') {
    return (
      <div className="grid gap-3 pt-6">
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold text-forte">Administração</h1>
        <p className="text-suave">Área restrita. Apenas a equipe do Garage Rock pode acessar este painel.</p>
        <Link
          to="/"
          className="btn-tactil inline-flex min-h-[44px] w-fit items-center rounded-xl border border-borda bg-superficie px-4 text-[0.88rem] font-bold text-forte no-underline hover:bg-alta"
        >
          Voltar para o início
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-4 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold text-forte">Administração</h1>
        <nav aria-label="Seções da administração" className="flex flex-wrap gap-1.5 rounded-xl bg-alta p-1">
          {SECOES_ADMIN.map(s => (
            <Link
              key={s.id}
              to={s.to}
              aria-current={aba === s.id ? 'page' : undefined}
              className={`flex min-h-[44px] items-center justify-center rounded-lg px-3.5 text-[0.84rem] font-bold no-underline transition-colors ${
                aba === s.id ? 'bg-superficie text-forte shadow-sm' : 'text-suave hover:text-forte'
              }`}
            >
              {s.rotulo}
            </Link>
          ))}
        </nav>
      </div>

      {aba === 'visao' && <AbaVisaoGeral />}
      {aba === 'escolas' && <AbaEscolasAdmin />}
      {aba === 'contas' && <AbaContasAdmin />}
      {aba === 'saude' && <AbaSaudeAdmin />}
      {aba === 'moderacao' && <AbaModeracaoAdmin />}
    </div>
  );
}
