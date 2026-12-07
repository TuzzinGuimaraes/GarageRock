// Publicar e editar anúncio (Procuro músico ou Procuro banda).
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

async function formulario({ anuncio, aoEnviar, ir }) {
  const [catalogo, cidades] = await Promise.all([obterCatalogo(), api.get('/api/cidades')]);
  const novo = !anuncio;
  const a = anuncio || {};
  const erro = h('p', { class: 'erro-campo', role: 'alert' });
  let tipo = a.tipo || 'musico';

  const tipoGrupo = novo ? h('fieldset', {}, h('legend', {}, 'O que você procura?'), h('div', { class: 'pilha' },
    [['musico', 'Procuro músico', 'Para começar uma banda ou completar a sua.'], ['banda', 'Procuro banda', 'Você oferece seu instrumento para tocar com alguém.']]
      .map(([v, t, d]) => h('label', { class: 'opcao' }, h('input', { type: 'radio', name: 'tipo', value: v, checked: tipo === v, onchange: () => { tipo = v; mostrarTipo(); } }),
        h('span', {}, h('strong', {}, t), h('br'), h('span', { class: 'pequeno suave' }, d)))))) : null;

  const listaCidades = h('datalist', { id: 'cidades-sugeridas' }, cidades.map(c => h('option', { value: c })));
  const aberta = h('input', { type: 'checkbox', name: 'formacaoAberta', onchange: () => { vagas.no.hidden = aberta.checked; } });
  const vagas = repetivel('+ Adicionar vaga', v => opcoesSelect(catalogo.instrumentos, v, 'Escolha o instrumento'), [''], 10);
  const integrantes = repetivel('+ Adicionar integrante', (i = {}) => h('div', { class: 'duas' },
    opcoesSelect(catalogo.instrumentos, i.instrumento, 'Instrumento'), h('input', { type: 'text', placeholder: 'Nome', value: i.nome || '', maxlength: 40, 'aria-label': 'Nome do integrante' })), [], 15);
  const blocoMusico = novo ? h('div', { class: 'pilha' },
    h('fieldset', { class: 'pilha' }, h('legend', {}, 'Vagas'),
      h('label', { class: 'opcao' }, aberta, h('span', {}, 'Formação em aberto (qualquer instrumento serve)')), vagas.no),
    h('fieldset', { class: 'pilha' }, h('legend', {}, 'Quem já está (opcional)'),
      h('p', { class: 'dica' }, 'Inclua você e os outros integrantes. Ninguém precisa ter conta; depois dá para convidar por link.'), integrantes.no)) : null;
  const oferece = marcadores('oferece', catalogo.instrumentos, a.oferece || [], 5);
  const blocoBanda = h('fieldset', {}, h('legend', {}, 'Instrumentos que você oferece neste anúncio'),
    h('p', { class: 'dica' }, 'Só o que quer tocar aqui; não precisa anunciar tudo o que sabe.'), oferece);
  const referenciasRep = repetivel('+ Adicionar link', linhaReferencia, a.referencias || [], 5);

  function mostrarTipo() {
    if (blocoMusico) blocoMusico.hidden = tipo !== 'musico';
    blocoBanda.hidden = tipo !== 'banda';
  }

  const form = h('form', { class: 'formulario', novalidate: true, onsubmit: async e => {
    e.preventDefault();
    const d = new FormData(form);
    const corpo = {
      tipo, titulo: d.get('titulo'), cidade: d.get('cidade'), bairro: d.get('bairro'), estilos: d.getAll('estilos'),
      descricao: d.get('descricao'), objetivo: d.get('objetivo'), frequencia: d.get('frequencia'), horarios: d.get('horarios'),
      referencias: lerReferencias(referenciasRep.linhas())
    };
    if (tipo === 'banda') corpo.oferece = d.getAll('oferece');
    if (novo && tipo === 'musico') {
      corpo.formacaoAberta = aberta.checked;
      corpo.vagas = aberta.checked ? [] : vagas.linhas().map(li => li.querySelector('select').value).filter(Boolean);
      corpo.formacao = integrantes.linhas().map(li => ({ instrumento: li.querySelector('select').value, nome: li.querySelector('input').value }))
        .filter(i => i.instrumento || i.nome.trim());
    }
    enviar.disabled = true;
    try { await aoEnviar(corpo); } catch (ex) { erro.textContent = erroDe(ex); erro.focus?.(); enviar.disabled = false; }
  } },
    tipoGrupo,
    campo('Título', entrada('titulo', a.titulo, { maxlength: 80, required: true, placeholder: 'Ex.: Trio de garagem procura voz' })),
    h('div', { class: 'duas' },
      campo('Cidade de referência', entrada('cidade', a.cidade, { maxlength: 60, required: true, list: 'cidades-sugeridas', autocomplete: 'address-level2' })),
      campo('Bairro ou região', entrada('bairro', a.bairro, { maxlength: 60, placeholder: 'Opcional' }))),
    listaCidades,
    h('p', { class: 'dica' }, 'A cidade é só uma referência; não é o endereço do ensaio.'),
    blocoMusico, blocoBanda,
    h('fieldset', {}, h('legend', {}, 'Estilos (até 5)'), marcadores('estilos', catalogo.estilos, a.estilos || [], 5)),
    campo(tipo === 'banda' ? 'O que você quer tocar' : 'O que querem tocar', h('textarea', { name: 'descricao', maxlength: 1000, required: true, rows: 4 }, a.descricao || ''),
      'Descreva o som com suas palavras: influências, clima, o que já fazem.'),
    h('fieldset', {}, h('legend', {}, 'Links (opcional)'), h('p', { class: 'dica' }, 'Identifique se é referência musical ou gravação própria.'), referenciasRep.no),
    campo('Objetivo', entrada('objetivo', a.objetivo, { maxlength: 120, required: true, placeholder: 'Ex.: repertório autoral e shows em bares' })),
    h('div', { class: 'duas' },
      campo('Frequência pretendida', entrada('frequencia', a.frequencia, { maxlength: 60, required: true, list: 'frequencias' })),
      campo('Horários', entrada('horarios', a.horarios === 'A combinar' ? '' : a.horarios, { maxlength: 120, placeholder: 'A combinar' }))),
    h('datalist', { id: 'frequencias' }, ['Semanal', 'Quinzenal', 'Mensal', 'Duas vezes por semana'].map(f => h('option', { value: f }))),
    erro);
  const enviar = h('button', { type: 'submit', class: 'primario' }, novo ? 'Publicar anúncio' : 'Salvar alterações');
  form.append(enviar, h('a', { href: novo ? '/meus-anuncios' : `/meus-anuncios/${a.id}`, 'data-link': '', class: 'secundario' }, 'Cancelar'));
  mostrarTipo();
  return form;
}

export async function telaPublicar({ ir }) {
  return [voltar('/meus-anuncios', 'Meus anúncios'), cabecalho('Novo anúncio'), await formulario({ ir, aoEnviar: async corpo => {
    const { id } = await api.post('/api/anuncios', corpo);
    avisar('Anúncio publicado no mural.');
    await ir(`/meus-anuncios/${id}`, { substituir: true });
    perguntarEmContexto('Quando alguém demonstrar interesse ou escrever, o celular avisa você.');
  } })];
}

export async function telaEditar({ params, ir }) {
  const a = await api.get('/api/anuncios/' + encodeURIComponent(params.id));
  if (!a.souAutor) throw new Error('Só quem publicou pode editar este anúncio.');
  return [voltar(`/meus-anuncios/${a.id}`, 'Meu anúncio'), cabecalho('Editar anúncio'),
    h('p', { class: 'dica' }, 'Vagas e formação são ajustadas na tela do anúncio. Salvar conta como atualização.'),
    await formulario({ anuncio: a, ir, aoEnviar: async corpo => {
      await api.put('/api/anuncios/' + a.id, corpo);
      avisar('Alterações salvas.');
      await ir(`/meus-anuncios/${a.id}`, { substituir: true });
    } })];
}
