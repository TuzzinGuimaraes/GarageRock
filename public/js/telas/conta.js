// Entrar, criar conta, Perdi o acesso, nova senha após recuperação e configurações da conta.
import { h, cabecalho, voltar, avisar, erroDe } from '../dom.js';
import { api, sessao, obterCatalogo, atualizarSessao } from '../api.js';
import { atualizarAcesso } from '../app.js';
import * as notificacoes from '../notificacoes.js';

const campo = (rotulo, controle, dica) => h('label', { class: 'campo' }, h('span', { class: 'rotulo' }, rotulo), controle, dica ? h('span', { class: 'dica' }, dica) : null);
const destinoSeguro = q => { const v = q.get('volta') || '/'; return v.startsWith('/') && !v.startsWith('//') ? v : '/'; };

function mostrarCodigo(codigo, { titulo, texto, continuar }) {
  const ok = h('input', { type: 'checkbox' });
  const botao = h('button', { type: 'button', class: 'primario', disabled: true, onclick: continuar }, 'Continuar');
  ok.addEventListener('change', () => { botao.disabled = !ok.checked; });
  return [
    cabecalho(titulo),
    h('p', {}, texto),
    h('p', { class: 'codigo', 'aria-label': 'Código de recuperação' }, codigo),
    h('p', { class: 'dica' }, 'Anote ou salve num lugar seguro, fora deste celular. Ele aparece só agora. Sem a senha e sem este código, não há como recuperar a conta.'),
    h('button', { type: 'button', class: 'secundario', onclick: async () => {
      try { await navigator.clipboard.writeText(codigo); avisar('Código copiado.'); } catch { avisar('Selecione o código e copie.'); }
    } }, 'Copiar código'),
    h('label', { class: 'opcao espaco' }, ok, h('span', {}, 'Guardei meu código de recuperação')),
    botao
  ];
}

export async function telaEntrar({ query, ir }) {
  if (sessao.usuario) return ir(destinoSeguro(query), { substituir: true });
  const erro = h('p', { class: 'erro-campo', role: 'alert' });
  const form = h('form', { class: 'formulario', onsubmit: async e => {
    e.preventDefault();
    const d = new FormData(form);
    try {
      const r = await api.post('/api/entrar', { email: d.get('email'), senha: d.get('senha') });
      await atualizarSessao(); atualizarAcesso();
      ir(r.restrita ? '/nova-senha' : destinoSeguro(query), { substituir: true });
    } catch (ex) { erro.textContent = erroDe(ex); }
  } },
    campo('E-mail', h('input', { type: 'email', name: 'email', autocomplete: 'email', required: true, inputmode: 'email' })),
    campo('Senha', h('input', { type: 'password', name: 'senha', autocomplete: 'current-password', required: true })),
    erro,
    h('button', { type: 'submit', class: 'primario' }, 'Entrar'),
    h('a', { href: '/cadastro' + (query.get('volta') ? '?volta=' + encodeURIComponent(query.get('volta')) : ''), 'data-link': '', class: 'secundario' }, 'Criar conta'),
    h('a', { href: '/perdi-acesso', 'data-link': '' }, 'Perdi o acesso'));
  return [cabecalho('Entrar'), h('p', { class: 'dica' }, 'O mural é aberto a todos. A conta serve para publicar, demonstrar interesse e conversar.'), form];
}

export async function telaCadastro({ query, ir }) {
  if (sessao.usuario) return ir('/', { substituir: true });
  const catalogo = await obterCatalogo();
  const erro = h('p', { class: 'erro-campo', role: 'alert' });
  const raiz = h('div');
  const form = h('form', { class: 'formulario', onsubmit: async e => {
    e.preventDefault();
    const d = new FormData(form);
    if (d.get('email') !== d.get('email2')) { erro.textContent = 'Os dois e-mails precisam ser iguais.'; return; }
    try {
      const r = await api.post('/api/cadastro', { email: d.get('email'), email2: d.get('email2'), senha: d.get('senha'), nome: d.get('nome'),
        instrumentos: d.getAll('instrumentos'), maiorIdade: d.get('maiorIdade') === 'sim' });
      await atualizarSessao(); atualizarAcesso();
      raiz.replaceChildren(...mostrarCodigo(r.codigoRecuperacao, { titulo: 'Guarde seu código', texto: 'Conta criada. Este é seu código de recuperação. Ele é a única forma de recuperar o acesso se você esquecer a senha.',
        continuar: () => ir(destinoSeguro(query), { substituir: true }) }));
      raiz.querySelector('[data-foco]')?.focus();
    } catch (ex) { erro.textContent = erroDe(ex); }
  } },
    campo('E-mail', h('input', { type: 'email', name: 'email', autocomplete: 'email', required: true, inputmode: 'email' })),
    campo('Confirme o e-mail', h('input', { type: 'email', name: 'email2', autocomplete: 'off', required: true, inputmode: 'email' }), 'Digite de novo para evitar erro de digitação. Não enviamos e-mails de confirmação.'),
    campo('Senha', h('input', { type: 'password', name: 'senha', autocomplete: 'new-password', minlength: 8, required: true }), 'Pelo menos 8 caracteres.'),
    campo('Nome de exibição', h('input', { type: 'text', name: 'nome', autocomplete: 'nickname', maxlength: 40, required: true })),
    h('fieldset', {}, h('legend', {}, 'O que você toca (inclusive voz)'),
      h('div', { class: 'marcadores' }, catalogo.instrumentos.map(i => h('label', { class: 'marcador' }, h('input', { type: 'checkbox', name: 'instrumentos', value: i }), h('span', {}, i))))),
    h('p', { class: 'dica' }, 'Não pedimos telefone. Foto, descrição e gravações são opcionais e ficam para depois.'),
    h('label', { class: 'opcao' }, h('input', { type: 'checkbox', name: 'maiorIdade', value: 'sim' }), h('span', {}, 'Declaro que tenho 18 anos ou mais.')),
    erro,
    h('button', { type: 'submit', class: 'primario' }, 'Criar conta'),
    h('a', { href: '/entrar', 'data-link': '' }, 'Já tenho conta'));
  raiz.append(cabecalho('Criar conta'), form);
  return raiz;
}

export async function telaPerdiAcesso() {
  const { suporte } = await api.get('/api/distribuicao');
  return [
    voltar('/entrar', 'Entrar'),
    cabecalho('Perdi o acesso'),
    h('p', {}, 'Neste piloto, a recuperação é feita manualmente pelo responsável pelo projeto.'),
    h('ol', { class: 'passos' },
      h('li', {}, 'Escreva para o suporte informando o e-mail da conta e o seu código de recuperação.'),
      h('li', {}, 'O responsável confere os dois e envia uma senha temporária, que vale uma vez e por 30 minutos.'),
      h('li', {}, 'Entre com ela e defina uma nova senha. Você recebe um novo código de recuperação.')),
    h('div', { class: 'cartao destaque pilha espaco' }, h('p', { class: 'rotulo' }, 'Suporte'),
      suporte ? h('a', { href: `mailto:${suporte}?subject=${encodeURIComponent('Perdi o acesso')}` }, suporte) : h('p', {}, 'Canal de suporte ainda não configurado.')),
    h('p', { class: 'alerta espaco' }, 'Sem a senha e sem o código de recuperação, não é possível redefinir o acesso. Nunca informe sua senha ao suporte.')
  ];
}

export async function telaNovaSenha({ ir }) {
  if (!sessao.restrita) return ir(sessao.usuario ? '/conta' : '/entrar', { substituir: true });
  const erro = h('p', { class: 'erro-campo', role: 'alert' });
  const raiz = h('div');
  const form = h('form', { class: 'formulario', onsubmit: async e => {
    e.preventDefault();
    const d = new FormData(form);
    if (d.get('senha') !== d.get('senha2')) { erro.textContent = 'As senhas precisam ser iguais.'; return; }
    try {
      const { codigoRecuperacao } = await api.post('/api/senha/nova', { senha: d.get('senha') });
      await atualizarSessao(); atualizarAcesso();
      raiz.replaceChildren(...mostrarCodigo(codigoRecuperacao, { titulo: 'Seu novo código', texto: 'Senha definida. O código antigo deixou de valer; guarde este novo.',
        continuar: () => ir('/', { substituir: true }) }));
      raiz.querySelector('[data-foco]')?.focus();
    } catch (ex) { erro.textContent = erroDe(ex); }
  } },
    campo('Nova senha', h('input', { type: 'password', name: 'senha', autocomplete: 'new-password', minlength: 8, required: true })),
    campo('Repita a nova senha', h('input', { type: 'password', name: 'senha2', autocomplete: 'new-password', required: true })),
    erro, h('button', { type: 'submit', class: 'primario' }, 'Definir nova senha'));
  raiz.append(cabecalho('Defina uma nova senha'), h('p', { class: 'dica' }, 'Você entrou com uma senha temporária. Antes de continuar, defina sua nova senha.'), form);
  return raiz;
}

export async function telaConta({ ir }) {
  const bloqueados = await api.get('/api/bloqueios');
  const s = notificacoes.suporte();
  const ativo = s.ok && await notificacoes.ativoNesteAparelho().catch(() => false);
  const interruptor = h('input', { type: 'checkbox', checked: ativo, disabled: !s.ok, onchange: async () => {
    interruptor.disabled = true;
    try {
      if (interruptor.checked) { await notificacoes.ativar(); avisar('Notificações ativadas neste aparelho.'); }
      else { await notificacoes.desativar(); avisar('Notificações desativadas. Os avisos continuam no app.'); }
    } catch (e) { interruptor.checked = !interruptor.checked; avisar(erroDe(e), true); }
    interruptor.disabled = false;
  } });

  const formSenha = h('form', { class: 'pilha', onsubmit: async e => {
    e.preventDefault();
    const d = new FormData(formSenha);
    try { await api.post('/api/conta/senha', { senhaAtual: d.get('atual'), novaSenha: d.get('nova') }); formSenha.reset(); avisar('Senha trocada. Outros aparelhos foram desconectados.'); }
    catch (ex) { avisar(erroDe(ex), true); }
  } }, campo('Senha atual', h('input', { type: 'password', name: 'atual', autocomplete: 'current-password', required: true })),
    campo('Nova senha', h('input', { type: 'password', name: 'nova', autocomplete: 'new-password', minlength: 8, required: true })),
    h('button', { type: 'submit', class: 'secundario' }, 'Trocar senha'));

  const raiz = h('div');
  const formCodigo = h('form', { class: 'pilha', onsubmit: async e => {
    e.preventDefault();
    try {
      const { codigoRecuperacao } = await api.post('/api/conta/codigo', { senhaAtual: new FormData(formCodigo).get('atual') });
      raiz.replaceChildren(...mostrarCodigo(codigoRecuperacao, { titulo: 'Novo código de recuperação', texto: 'O código anterior deixou de valer.', continuar: () => ir('/conta', { substituir: true }) }));
      raiz.querySelector('[data-foco]')?.focus();
    } catch (ex) { avisar(erroDe(ex), true); }
  } }, h('p', { class: 'dica' }, 'Perdeu o código? Gere outro. O anterior deixa de valer.'),
    campo('Senha atual', h('input', { type: 'password', name: 'atual', autocomplete: 'current-password', required: true })),
    h('button', { type: 'submit', class: 'secundario' }, 'Gerar novo código'));

  raiz.append(
    voltar('/perfil', 'Meu perfil'),
    cabecalho('Conta'),
    h('h2', { class: 'secao' }, 'Notificações'),
    h('label', { class: 'opcao' }, interruptor, h('span', {}, 'Receber notificações neste aparelho')),
    h('p', { class: 'dica' }, s.ok ? 'Interesse e mensagens chegam como notificação. Negar não afeta os avisos dentro do app.' : s.motivo),
    h('h2', { class: 'secao' }, 'Senha'), formSenha,
    h('h2', { class: 'secao' }, 'Código de recuperação'), formCodigo,
    h('h2', { class: 'secao' }, 'Contas bloqueadas'),
    bloqueados.length ? h('ul', { class: 'pilha' }, bloqueados.map(b => h('li', { class: 'linha cartao' }, h('span', { class: 'cresce' }, b.nome),
      h('button', { type: 'button', class: 'secundario', onclick: async () => { await api.del('/api/bloqueios/' + b.id); avisar('Desbloqueado.'); ir('/conta', { substituir: true }); } }, 'Desbloquear'))))
      : h('p', { class: 'dica' }, 'Nenhuma.'),
    h('h2', { class: 'secao' }, 'Aplicativo'),
    h('a', { href: '/instalar', 'data-link': '', class: 'secundario largo' }, 'Instalar no celular'),
    h('button', { type: 'button', class: 'perigo largo espaco', onclick: async () => {
      await notificacoes.desativar().catch(() => {});
      await api.post('/api/sair');
      await atualizarSessao(); atualizarAcesso();
      ir('/', { substituir: true });
    } }, 'Sair da conta'));
  return raiz;
}
