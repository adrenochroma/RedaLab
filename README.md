# Redação para Todos

Hub gratuito de correção de redações do ENEM. Site estático (HTML, CSS e JavaScript puros) com banco, login e arquivos no Supabase. Não há etapa de build.

## Estrutura

```
public/                  tudo o que vai para a hospedagem
  index.html
  css/styles.css         visual
  js/config.js           URL e chave anon do Supabase (você preenche)
  js/supabaseClient.js   cria o cliente Supabase
  js/api.js              ÚNICO arquivo que fala com o banco
  js/views.js            telas (só desenham HTML)
  js/app.js              rotas, eventos e inicialização
  js/grading.js          regras de cálculo das notas por competência
  js/util.js             utilitários e menus por papel
supabase/schema.sql      tabelas, gatilhos, funções e políticas de segurança (RLS)
supabase/seed.sql        tema inicial e instrução do primeiro administrador
tests/grading.test.mjs   testes das regras de nota (node tests/grading.test.mjs)
```

## Como colocar no ar

1. Crie um projeto em supabase.com (plano gratuito).
2. No **SQL Editor**, rode `supabase/schema.sql` inteiro e depois `supabase/seed.sql`.
3. **Authentication > Providers > Google**: ative e informe o Client ID e Secret criados no Google Cloud Console (tipo "Aplicativo da Web"). Use como URI de redirecionamento autorizado o endereço de callback que o Supabase mostra nessa tela.
4. **Authentication > URL Configuration**: em *Site URL* e *Redirect URLs*, coloque o endereço onde o site ficará (e `http://localhost:8000` para testes).
5. Preencha `public/js/config.js` com a *Project URL* e a chave *anon* (Project Settings > API).
6. Teste localmente: `python3 -m http.server 8000 -d public` e abra `http://localhost:8000`.
7. Publique a pasta `public/` em Netlify, Vercel ou GitHub Pages (arrastar a pasta já basta).
8. **Primeiro administrador:** entre uma vez no site e rode no SQL Editor o `update` comentado em `seed.sql`, com o seu e-mail.

## Como o acesso funciona

- Quem entra sem convite é **aluno**. O papel nunca é escolhido na tela.
- O administrador convida corretores pelo e-mail (aba Convites). Quando a pessoa entrar com esse e-mail, vira corretor. Suspender o convite devolve a pessoa ao papel de aluno.
- Redação e correção só aparecem para o aluno dono e o corretor designado. O corretor pega redações da fila (máximo de 10 abertas) e não vê as demais.
- Fotos ficam em um bucket privado e são abertas por link temporário de 1 hora.

## Manutenção: onde mexer

| Quero mudar | Arquivo |
|---|---|
| Regras de nota e tetos por competência | `js/grading.js` (e rode os testes) |
| Aparência | `css/styles.css` |
| Textos e campos das telas | `js/views.js` |
| Consultas e gravações no banco | `js/api.js` |
| Limites (1 redação por semana, 10 abertas, prazo de 7 dias) | `schema.sql` (funções e gatilhos) |
| Publicar tema, aprovar postagem | Painel do Supabase (Table Editor): `temas.publicado` e `postagens.publicada` |

Redações paradas há mais de 7 dias voltam à fila ao chamar `select reatribuir_paradas();` (agende com pg_cron no Supabase).

## Segurança

- A chave anon é pública por desenho. A proteção real são as políticas RLS do `schema.sql`. **Nunca** coloque a chave `service_role` no front-end.
- A criptografia em trânsito (HTTPS) e em repouso é do próprio Supabase. Para senhas não há o que guardar: o login é por Google ou link no e-mail.
- Antes de abrir ao público, teste com 3 contas (aluno, corretor, admin) e confirme que um aluno não lê redação de outro.
- O site coleta dados de menores de idade: revise política de privacidade e termo de consentimento (LGPD) com apoio jurídico.

## O que ainda falta (não faz parte desta versão)

- Os tetos de nota (tangência, monobloco, proposta condicional) são calculados no navegador do corretor. O banco só valida pontos permitidos e a regra de nota zero. Para blindar, replique `grading.js` em uma função SQL.
- Telas de administração de temas e moderação de postagens (hoje, pelo painel do Supabase).
- Segunda correção por amostragem, lembretes por e-mail das aulas, perfil seguível, PWA offline.
- Esta versão **não foi testada contra um projeto Supabase real**. Siga o passo a passo e verifique os fluxos de aluno, corretor e admin antes de lançar.
