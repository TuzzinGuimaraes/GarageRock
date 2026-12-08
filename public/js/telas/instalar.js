// Site do projeto: o mesmo link funciona sem instalar; APK oficial para Android e PWA no iPhone.
import { h, cabecalho, ehAppInstalado } from '../dom.js';

export async function telaInstalar() {
  if (ehAppInstalado()) {
    return [
      cabecalho('Aplicativo instalado'),
      h('p', {}, 'Você já está usando o Garage Rock instalado neste celular.'),
      h('a', { href: '/', 'data-link': '', class: 'secundario espaco' }, 'Voltar ao mural')
    ];
  }
  // O APK é um arquivo estático: existe se o servidor (ou a CDN) responder a ele.
  const apk = await fetch('/downloads/garage-rock.apk', { method: 'HEAD' }).then(r => r.ok && !(r.headers.get('content-type') || '').includes('text/html')).catch(() => false);
  return [
    cabecalho('Instalar no celular'),
    h('p', {}, 'Não precisa instalar nada: este mesmo link funciona no navegador do Android e do iPhone. Instalar deixa o app na tela de início e permite notificações.'),
    h('h2', { class: 'secao' }, 'Android'),
    apk ? h('div', { class: 'pilha' },
      h('a', { href: '/downloads/garage-rock.apk', download: 'garage-rock.apk', class: 'primario largo' }, 'Baixar o APK oficial'),
      h('ol', { class: 'passos' },
        h('li', {}, 'Toque em Baixar e abra o arquivo quando terminar.'),
        h('li', {}, 'Se o Android pedir, permita instalar apps desta fonte (só para este arquivo).'),
        h('li', {}, 'Abra o Garage Rock pela tela de início e entre na sua conta.')),
      h('p', { class: 'dica' }, 'O app não está nas lojas. Baixe o APK só por este site.'))
      : h('p', { class: 'dica' }, 'O APK ainda não está disponível neste servidor. No Chrome, use o menu ⋮ › Instalar app.'),
    h('h2', { class: 'secao' }, 'iPhone'),
    h('ol', { class: 'passos' },
      h('li', {}, 'Abra este site no Safari.'),
      h('li', {}, 'Toque em Compartilhar (quadrado com seta para cima).'),
      h('li', {}, 'Escolha Adicionar à Tela de Início e confirme.'),
      h('li', {}, 'Abra o Garage Rock pelo ícone. As notificações funcionam a partir do iOS 16.4, depois de instalar.'))
  ];
}
