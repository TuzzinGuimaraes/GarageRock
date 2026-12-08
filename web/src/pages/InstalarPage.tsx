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
      <div className="grid gap-3 pt-4">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Aplicativo instalado</h1>
        <p>Você já está usando o Garage Rock instalado neste celular.</p>
        <Link to="/" className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
          Voltar ao mural
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-3 pt-4">
      <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Instalar no celular</h1>
      <p>Não precisa instalar nada: este mesmo link funciona no navegador do Android e do iPhone. Instalar deixa o app na tela de início e permite notificações.</p>

      <h2 className="mt-2 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Android</h2>
      {apk ? (
        <div className="grid gap-2.5">
          <a href="/downloads/garage-rock.apk" download="garage-rock.apk" className="btn-tactil flex min-h-12 w-full items-center justify-center rounded-[10px] bg-acento px-4 font-extrabold text-white no-underline">
            Baixar o APK oficial
          </a>
          <ol className="grid list-decimal gap-1.5 pl-5">
            <li>Toque em Baixar e abra o arquivo quando terminar.</li>
            <li>Se o Android pedir, permita instalar apps desta fonte (só para este arquivo).</li>
            <li>Abra o Garage Rock pela tela de início e entre na sua conta.</li>
          </ol>
          <p className="text-[0.92rem] text-suave">O app não está nas lojas. Baixe o APK só por este site.</p>
        </div>
      ) : (
        <p className="text-[0.92rem] text-suave">O APK ainda não está disponível neste servidor. No Chrome, use o menu ⋮ › Instalar app.</p>
      )}

      <h2 className="mt-2 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">iPhone</h2>
      <ol className="grid list-decimal gap-1.5 pl-5">
        <li>Abra este site no Safari.</li>
        <li>Toque em Compartilhar (quadrado com seta para cima).</li>
        <li>Escolha Adicionar à Tela de Início e confirme.</li>
        <li>Abra o Garage Rock pelo ícone. As notificações funcionam a partir do iOS 16.4, depois de instalar.</li>
      </ol>
    </div>
  );
}
