// Formulário de denúncia (perfil, anúncio ou mensagem). Uma denúncia isolada não pune: vai para análise manual.
import { h, folha, avisar, erroDe } from './dom.js';
import { api, obterCatalogo } from './api.js';

export async function denunciar({ alvoTipo, alvoId, rotulo, mensagensDeContexto = [] }) {
  const { motivos } = await obterCatalogo();
  const erro = h('p', { class: 'erro-campo', role: 'alert' });
  const detalhe = h('textarea', { name: 'detalhe', maxlength: 1000, rows: 3 });
  const contexto = mensagensDeContexto.length ? h('fieldset', {},
    h('legend', {}, 'Anexar outras mensagens como contexto (opcional)'),
    h('p', { class: 'dica' }, 'A moderação vê só a mensagem denunciada e o que você marcar aqui.'),
    h('div', { class: 'pilha' }, mensagensDeContexto.map(m => h('label', { class: 'opcao' },
      h('input', { type: 'checkbox', name: 'contexto', value: String(m.id) }), h('span', { class: 'texto-livre' }, `${m.autor}: ${m.texto}`))))) : null;
  let fechar;
  const form = h('form', { class: 'pilha', onsubmit: async e => {
    e.preventDefault();
    const dados = new FormData(form);
    try {
      await api.post('/api/denuncias', { alvoTipo, alvoId, motivo: dados.get('motivo'), detalhe: dados.get('detalhe'),
        contexto: dados.getAll('contexto').map(Number) });
      fechar();
      avisar('Denúncia enviada. A moderação vai analisar manualmente.');
    } catch (ex) { erro.textContent = erroDe(ex); }
  } },
    h('p', { class: 'dica' }, rotulo),
    h('fieldset', {}, h('legend', {}, 'Motivo'), h('div', { class: 'pilha' },
      Object.entries(motivos).map(([k, t]) => h('label', { class: 'opcao' }, h('input', { type: 'radio', name: 'motivo', value: k, required: true }), h('span', {}, t))))),
    h('label', { class: 'campo' }, h('span', { class: 'rotulo' }, 'Detalhes (opcional)'), detalhe),
    contexto, erro,
    h('button', { type: 'submit', class: 'primario' }, 'Enviar denúncia'),
    h('button', { type: 'button', class: 'secundario', onclick: () => fechar() }, 'Cancelar'));
  fechar = folha('Denunciar', form);
}
