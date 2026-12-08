// Publicar e editar anúncio de banda/projeto (1 integrante ou mais).
import { h, cabecalho, voltar, avisar, erroDe } from '../dom.js';
import { api, obterCatalogo } from '../api.js';
import { perguntarEmContexto } from '../notificacoes.js';

const campo = (rotulo, controle, dica) => h('label', { class: 'campo' }, h('span', { class: 'rotulo' }, rotulo), controle, dica ? h('span', { class: 'dica' }, dica) : null);
const entrada = (nome, valor = '', extra = {}) => h('input', { type: 'text', name: nome, value: valor, ...extra });
const opcoesSelect = (lista, valor, vazio) => {
  const s = h('select', {}, vazio ? h('option', { value: '' }, vazio) : null, lista.map(x => h('option', { value: x }, x)));
  if (valor) s.value = valor;
  return s;
};

function marcadores(nome, lista, marcados, max) {
  const grupo = h('div', { class: 'marcadores' }, lista.map(x => h('label', { class: 'marcador' },
    h('input', { type: 'checkbox', name: nome, value: x, checked: marcados.includes(x), onchange: e => {
      if (max && grupo.querySelectorAll('input:checked').length > max) { e.target.checked = false; avisar(`Escolha no máximo ${max}.`); }
    } }), h('span', {}, x))));
  return grupo;
}

// Lista de linhas repetíveis com botão de remover.
function repetivel(rotuloAdicionar, criarLinha, iniciais = [], max = 10) {
  const ul = h('ul', { class: 'pilha lista-editavel' });
  const adicionar = h('button', { type: 'button', class: 'secundario', onclick: () => { inserir(); ul.lastElementChild?.querySelector('input,select')?.focus(); } }, rotuloAdicionar);
  function inserir(valor) {
    if (ul.children.length >= max) return avisar(`No máximo ${max}.`);
    const li = h('li', {}, criarLinha(valor), h('button', { type: 'button', class: 'link', 'aria-label': 'Remover', onclick: () => { li.remove(); adicionar.hidden = false; } }, 'Remover'));
    ul.append(li);
    adicionar.hidden = ul.children.length >= max;
  }
  iniciais.forEach(inserir);
  return { no: h('div', { class: 'pilha' }, ul, adicionar), linhas: () => [...ul.children] };
}

function linhaReferencia(r = {}) {
  const tipo = opcoesSelect([], '', null);
  tipo.append(h('option', { value: 'referencia' }, 'Referência musical'), h('option', { value: 'gravacao' }, 'Gravação própria'));
  tipo.value = r.tipo || 'referencia';
  tipo.setAttribute('aria-label', 'Tipo do link');
  return h('div', { class: 'pilha', 'data-ref': '' }, tipo,
    h('input', { type: 'url', placeholder: 'https://…', value: r.url || '', 'aria-label': 'Link', inputmode: 'url' }),
    h('input', { type: 'text', placeholder: 'Descrição (opcional)', value: r.titulo || '', maxlength: 80, 'aria-label': 'Descrição do link' }));
}
const lerReferencias = linhas => linhas.map(li => {
  const [tipo, url, titulo] = li.querySelectorAll('select, input');
  return { tipo: tipo.value, url: url.value.trim(), titulo: titulo.value.trim() };
}).filter(r => r.url);

async function formulario({ anuncio, aoEnviar }) {
  const catalogo = await obterCatalogo();
  const novo = !anuncio;
  const a = anuncio || {};
  const erro = h('p', { class: 'erro-campo', role: 'alert', tabindex: -1 });

  const aberta = h('input', { type: 'checkbox', name: 'formacaoAberta', onchange: () => { vagas.no.hidden = aberta.checked; } });
  const vagas = repetivel('+ Adicionar vaga', v => opcoesSelect(catalogo.instrumentos, v, 'Escolha o instrumento'), [''], 10);
  const integrantes = repetivel('+ Adicionar integrante', (i = {}) => h('div', { class: 'duas' },
    opcoesSelect(catalogo.instrumentos, i.instrumento, 'Instrumento'), h('input', { type: 'text', placeholder: 'Nome', value: i.nome || '', maxlength: 40, 'aria-label': 'Nome do integrante' })), [], 15);
  const blocoVagas = novo ? h('div', { class: 'pilha' },
    h('fieldset', { class: 'pilha' }, h('legend', {}, 'Vagas que você procura'),
      h('label', { class: 'opcao' }, aberta, h('span', {}, 'Formação em aberto (qualquer instrumento serve)')), vagas.no),
    h('fieldset', { class: 'pilha' }, h('legend', {}, 'Quem já está (opcional)'),
      h('p', { class: 'dica' }, 'Começando sozinho? Inclua você aqui (e outros integrantes, se já houver). Ninguém precisa ter conta.'), integrantes.no)) : null;
  const referenciasRep = repetivel('+ Adicionar link', linhaReferencia, a.referencias || [], 5);

  const form = h('form', { class: 'formulario', novalidate: true, onsubmit: async e => {
    e.preventDefault();
    const d = new FormData(form);
    const corpo = {
      titulo: d.get('titulo'), estilos: d.getAll('estilos'),
      descricao: d.get('descricao'), objetivo: d.get('objetivo'), frequencia: d.get('frequencia'), horarios: d.get('horarios'),
      referencias: lerReferencias(referenciasRep.linhas())
    };
    if (novo) {
      corpo.formacaoAberta = aberta.checked;
      corpo.vagas = aberta.checked ? [] : vagas.linhas().map(li => li.querySelector('select').value).filter(Boolean);
      corpo.formacao = integrantes.linhas().map(li => ({ instrumento: li.querySelector('select').value, nome: li.querySelector('input').value }))
        .filter(i => i.instrumento || i.nome.trim());
    }
    enviar.disabled = true;
    try { await aoEnviar(corpo); } catch (ex) { erro.textContent = erroDe(ex); erro.focus(); enviar.disabled = false; }
  } },
    campo('Nome da banda ou título', entrada('titulo', a.titulo, { maxlength: 80, required: true, placeholder: 'Ex.: Trio de garagem' })),
    blocoVagas,
    h('fieldset', {}, h('legend', {}, 'Estilos (até 5)'), marcadores('estilos', catalogo.estilos, a.estilos || [], 5)),
    campo('O que querem tocar', h('textarea', { name: 'descricao', maxlength: 1000, required: true, rows: 4 }, a.descricao || ''),
      'Descreva o som com suas palavras: influências, clima, o que já fazem ou querem montar.'),
    h('fieldset', {}, h('legend', {}, 'Links (opcional)'), h('p', { class: 'dica' }, 'Identifique se é referência musical ou gravação própria.'), referenciasRep.no),
    campo('Objetivo', entrada('objetivo', a.objetivo, { maxlength: 120, required: true, placeholder: 'Ex.: repertório autoral e shows em bares' })),
    h('div', { class: 'duas' },
      campo('Frequência pretendida', entrada('frequencia', a.frequencia, { maxlength: 60, required: true, list: 'frequencias' })),
      campo('Horários', entrada('horarios', a.horarios === 'A combinar' ? '' : a.horarios, { maxlength: 120, placeholder: 'A combinar' }))),
    h('datalist', { id: 'frequencias' }, ['Semanal', 'Quinzenal', 'Mensal', 'Duas vezes por semana'].map(f => h('option', { value: f }))),
    erro);
  const enviar = h('button', { type: 'submit', class: 'primario' }, novo ? 'Publicar anúncio' : 'Salvar alterações');
  form.append(enviar, h('a', { href: novo ? '/meus-anuncios' : `/meus-anuncios/${a.id}`, 'data-link': '', class: 'secundario' }, 'Cancelar'));
  return form;
}

export async function telaPublicar({ ir }) {
  return [
    voltar('/meus-anuncios', 'Meus anúncios'),
    cabecalho('Novo anúncio'),
    h('p', { class: 'dica' }, 'Começando do zero ou completando sua banda? Conte o som que procura e quais vagas estão abertas.'),
    await formulario({ aoEnviar: async corpo => {
      const { id } = await api.post('/api/anuncios', corpo);
      avisar('Anúncio publicado no mural.');
      await ir(`/meus-anuncios/${id}`, { substituir: true });
      perguntarEmContexto('Quando alguém se candidatar ou escrever, o celular avisa você.');
    } })
  ];
}

export async function telaEditar({ params, ir }) {
  const a = await api.get('/api/anuncios/' + encodeURIComponent(params.id));
  if (!a.souAutor) throw new Error('Só quem publicou pode editar este anúncio.');
  return [voltar(`/meus-anuncios/${a.id}`, 'Meu anúncio'), cabecalho('Editar anúncio'),
    h('p', { class: 'dica' }, 'Vagas e formação são ajustadas na tela do anúncio. Salvar conta como atualização.'),
    await formulario({ anuncio: a, aoEnviar: async corpo => {
      await api.put('/api/anuncios/' + a.id, corpo);
      avisar('Alterações salvas.');
      await ir(`/meus-anuncios/${a.id}`, { substituir: true });
    } })];
}
