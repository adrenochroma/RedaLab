-- Dados iniciais. Rode depois do schema.sql.
insert into temas (titulo, motivadores, publicado)
values ('Desafios para valorizar o trabalho informal no Brasil', '(cadastre aqui os textos motivadores)', true);

-- Primeiro administrador: faça login uma vez no site e então rode (troque o e-mail):
-- update perfis set papel = 'admin' where id = (select id from auth.users where email = 'SEU-EMAIL@exemplo.com');
