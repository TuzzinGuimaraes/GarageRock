import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ehAppInstalado } from '../lib/formato.ts';

export function InstalarPage() {
  const instalado = ehAppInstalado();
  const { data: apk } = useQuery({
    queryKey: ['apk-disponivel'],
    queryFn: () => fetch('/downloads/garage-rock.apk', { method: 'HEAD' })
      .then(r => r.ok && !(r.headers.get('content-type') || '').includes('text/html'))
      .catch(() => false),
    enabled: !instalado,
    staleTime: 60_000
  });

  if (instalado) {
    return (
      <div className="grid gap-3 pt-6">
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold text-forte">Aplicativo instalado</h1>
        <p className="text-suave">Você já está usando o Garage Rock instalado neste celular.</p>
        <Link to="/" className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-superficie px-4 font-bold text-forte no-underline">
          Voltar ao mural
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-4 pt-5">
      <div>
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold text-forte">Instalar no celular</h1>
        <p className="mt-1 text-[0.88rem] text-suave">
          Instalar deixa o app na tela de início e permite notificações no Android e iPhone.
        </p>
      </div>

      <section className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-4">
        <h2 className="text-[0.82rem] font-bold uppercase tracking-wider text-suave">Android</h2>
        {apk ? (
          <div className="grid gap-2.5">
            <a href="/downloads/garage-rock.apk" download="garage-rock.apk" className="btn-tactil flex min-h-[44px] w-full items-center justify-center rounded-xl bg-marca px-4 font-bold text-sobre-marca no-underline">
              Baixar o APK oficial
            </a>
            <ol className="grid list-decimal gap-1.5 pl-5 text-[0.88rem] text-texto">
              <li>Toque em Baixar e abra o arquivo quando terminar.</li>
              <li>Se o Android pedir, permita instalar apps desta fonte (só para este arquivo).</li>
              <li>Abra o Garage Rock pela tela de início e entre na sua conta.</li>
            </ol>
            <p className="text-[0.8rem] text-suave">O app não está nas lojas. Baixe o APK só por este site.</p>
          </div>
        ) : (
          <p className="text-[0.86rem] text-suave">O APK ainda não está disponível neste servidor. No Chrome, use o menu ⋮ › Instalar app.</p>
        )}
      </section>

      <section className="grid gap-2 rounded-xl border border-borda bg-superficie p-4">
        <h2 className="text-[0.82rem] font-bold uppercase tracking-wider text-suave">iPhone</h2>
        <ol className="grid list-decimal gap-1.5 pl-5 text-[0.88rem] text-texto">
          <li>Abra este site no Safari.</li>
          <li>Toque em Compartilhar (quadrado com seta para cima).</li>
          <li>Escolha Adicionar à Tela de Início e confirme.</li>
          <li>Abra o Garage Rock pelo ícone. As notificações funcionam a partir do iOS 16.4, depois de instalar.</li>
        </ol>
      </section>
    </div>
  );
}
