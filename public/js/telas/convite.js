// Convite por link para aparecer na formação de um anúncio.
import { h, cabecalho, avisar, erroDe } from '../dom.js';
import { api } from '../api.js';

export async function telaConvite({ params, ir }) {
  const c = await api.get('/api/convites/' + encodeURIComponent(params.token));
  if (c.souAutor) return [cabecalho('Convite'), h('p', {}, 'Este é um convite do seu próprio anúncio. Envie o link para o integrante.')];
  const aparecer = h('input', { type: 'checkbox', checked: true });
  return [
    cabecalho('Convite para a formação'),
    h('p', {}, `${c.autor} indicou você como `, h('strong', {}, `${c.nome} (${c.instrumento})`), ` no anúncio “${c.anuncio.titulo}”, de ${c.anuncio.cidade}.`),
    h('label', { class: 'opcao espaco' }, aparecer, h('span', {}, 'Mostrar meu perfil para quem tem conta e vê o anúncio')),
    h('p', { class: 'dica' }, 'O vínculo só vale depois que quem publicou confirmar. Você pode retirá-lo quando quiser em Meus anúncios.'),
    h('div', { class: 'pilha espaco' },
      h('button', { type: 'button', class: 'primario', onclick: async () => {
        try {
          const { anuncioId } = await api.post(`/api/convites/${encodeURIComponent(params.token)}/aceitar`, { aparecer: aparecer.checked });
          avisar('Convite aceito. Falta a confirmação de quem publicou.');
          ir(`/anuncio/${anuncioId}`, { substituir: true });
        } catch (e) { avisar(erroDe(e), true); }
      } }, 'Aceitar convite'),
      h('a', { href: '/', 'data-link': '', class: 'secundario' }, 'Agora não'))
  ];
}
