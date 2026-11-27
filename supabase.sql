-- ============================================================================
-- Ágora v0 — backend Supabase
-- Rode este arquivo inteiro no SQL Editor do seu projeto Supabase.
-- Depois cole Project URL e anon public key em config.js.
--
-- Segurança:
--   * anon key pode ir no site; service_role nunca vai.
--   * O cliente só pode LER o próprio progresso. Quem escreve é a função
--     avaliar_cena(), que recalcula o resultado no servidor com as respostas
--     corretas guardadas aqui — o front envia só a resposta do aluno.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Tabela de progresso (uma linha por usuário)
-- ---------------------------------------------------------------------------
create table if not exists public.progresso (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  estado        jsonb not null,
  perfil        jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

alter table public.progresso enable row level security;

-- O usuário vê só a própria linha. Não há policy de INSERT/UPDATE/DELETE:
-- o PostgREST não deixa o cliente escrever direto na tabela.
drop policy if exists "progresso_proprio_select" on public.progresso;
create policy "progresso_proprio_select"
  on public.progresso for select
  using (auth.uid() = user_id);

revoke all on table public.progresso from anon, authenticated;
grant select on table public.progresso to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Helpers do motor (espelho das funções de motor.js)
-- ---------------------------------------------------------------------------
create or replace function public.estado_inicial()
returns jsonb
language sql immutable
as $$
  select jsonb_build_object(
    'schema', 1,
    'aprendiz', jsonb_build_object(
      'id', 'local',
      'estados', jsonb_build_object(
        'amostragem', jsonb_build_object(
          'competenciaId', 'amostragem', 'nivel', 'não iniciado', 'forca', null,
          'ultimaAtivacao', null, 'proximaAtivacao', null,
          'concepcoesErradas', '[]'::jsonb, 'tiposValidos', '[]'::jsonb
        ),
        'correlacao', jsonb_build_object(
          'competenciaId', 'correlacao', 'nivel', 'não iniciado', 'forca', null,
          'ultimaAtivacao', null, 'proximaAtivacao', null,
          'concepcoesErradas', '[]'::jsonb, 'tiposValidos', '[]'::jsonb
        )
      ),
      'desempenhos', '[]'::jsonb
    )
  );
$$;

create or replace function public.dims_validas(p_tipo text)
returns jsonb
language sql immutable
as $$
  select case p_tipo
    when 'transferência'
      then '{"E":"adequado","I":"adequado","J":"adequado","L":"adequado","C":"adequado","T":"adequado","P":"ausente"}'::jsonb
    when 'contraexemplo'
      then '{"E":"adequado","I":"adequado","J":"adequado","L":"adequado","C":"robusto","T":"ausente","P":"ausente"}'::jsonb
    when 'recuperação'
      then '{"E":"robusto","I":"robusto","J":"robusto","L":"robusto","C":"robusto","T":"adequado","P":"ausente"}'::jsonb
    when 'produção'
      then '{"E":"robusto","I":"adequado","J":"robusto","L":"robusto","C":"robusto","T":"robusto","P":"robusto"}'::jsonb
    else '{"E":"adequado","I":"adequado","J":"adequado","L":"adequado","C":"adequado","T":"ausente","P":"ausente"}'::jsonb
  end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Avaliação no servidor
--    O front envia: cenaId, opção, justificativa, montagem.
--    O servidor guarda as respostas corretas e devolve { desempenho, estado }.
-- ---------------------------------------------------------------------------
create or replace function public.avaliar_cena(
  p_cena_id          text,
  p_opcao            text default null,
  p_justificativa_id text default null,
  p_montagem         text[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chave        jsonb;
  v_estado       jsonb;
  v_desempenhos  jsonb;
  v_comp         text;
  v_tipo         text;
  v_seq          int;
  v_resultado    text;
  v_dims         jsonb;
  v_transferencia boolean;
  v_ce_id        text;
  v_valido       boolean;
  v_d            jsonb;
  v_e            jsonb;
  v_ce_index     int;
  v_nd           int;
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar para avaliar.';
  end if;

  -- Respostas corretas: ficam só no banco. O motor do cliente serve para o
  -- modo local/visitante e para mostrar o conteúdo das Cenas.
  v_chave := case p_cena_id
    when 'A1' then jsonb_build_object('r','nao','j','representacao','m',null,
      'res','intermediário','ce','ce12Representa','tipo','verificação','comp','amostragem','dom','economia')
    when 'A2' then jsonb_build_object('r','nao','j','composicaoTurma','m',null,
      'res','intermediário','ce','ceTurmaEscola','tipo','transferência','comp','amostragem','dom','educacao')
    when 'A3' then jsonb_build_object('r','nao','j','composicaoAntesTamanho','m',null,
      'res','forte','ce','ceGrandeBasta','tipo','contraexemplo','comp','amostragem','dom','saude')
    when 'A4' then jsonb_build_object('r','sim','j','sorteioLista','m',null,
      'res','forte','ce','ceLugarCerto','tipo','recuperação','comp','amostragem','dom','economia')
    when 'A5' then jsonb_build_object('r',null,'j',null,
      'm',jsonb_build_array('alegacaoClubeRobótica','inferenciaClubeParaEscola',
                            'contraexemploForaDoClube','limitacaoInteresseVoluntario'),
      'res','transferido','ce','ceInteresseVoluntario','tipo','produção','comp','amostragem','dom','educacao')
    when 'B1' then jsonb_build_object('r','sim','j','associacaoSemCausa','m',null,
      'res','intermediário','ce','ceCorrelacaoCausa','tipo','verificação','comp','correlacao','dom','economia')
    when 'B2' then jsonb_build_object('r','nao','j','confusaoOcupacao','m',null,
      'res','intermediário','ce','ceDanoCausa','tipo','transferência','comp','correlacao','dom','saude')
    when 'B3' then jsonb_build_object('r','sim','j','intervencaoRefina','m',null,
      'res','forte','ce','ceSetaPrimeiro','tipo','contraexemplo','comp','correlacao','dom','economia')
    when 'B4' then jsonb_build_object('r','nao','j','rendaConfusao','m',null,
      'res','forte','ce','ceIntervirReproduz','tipo','recuperação','comp','correlacao','dom','educacao')
    else null
  end;

  if v_chave is null then
    raise exception 'Cena desconhecida: %', coalesce(p_cena_id, 'null');
  end if;

  v_comp := v_chave->>'comp';
  v_tipo := v_chave->>'tipo';

  select estado into v_estado from public.progresso where user_id = auth.uid();
  if v_estado is null then
    v_estado := public.estado_inicial();
  end if;
  v_desempenhos := coalesce(v_estado->'aprendiz'->'desempenhos', '[]'::jsonb);

  select count(*)::int into v_seq
  from jsonb_array_elements(v_desempenhos) as d(value)
  where value->>'cenaId' = p_cena_id;
  v_seq := v_seq + 1;

  -- ---------- recalcula o Desempenho (mesmas regras de avaliar()) ----------
  v_resultado     := 'fraco';
  v_dims          := '{"E":"ausente","I":"ausente","J":"ausente","L":"ausente","C":"ausente","T":"ausente","P":"ausente"}'::jsonb;
  v_transferencia := false;
  v_ce_id         := null;

  if p_opcao = 'naoSei' then
    v_resultado := 'neutro';

  elsif v_chave->>'m' is not null then
    if p_montagem is not null
       and array_to_json(p_montagem)::jsonb = (v_chave->'m') then
      v_resultado     := v_chave->>'res';
      v_dims          := public.dims_validas(v_tipo);
      v_transferencia := true;
    else
      v_dims := public.dims_validas(v_tipo) || '{"P":"fraco"}'::jsonb;
    end if;

  elsif p_opcao is distinct from (v_chave->>'r') then
    v_dims  := '{"E":"ausente","I":"fraco","J":"fraco","L":"ausente","C":"ausente","T":"ausente","P":"ausente"}'::jsonb;
    v_ce_id := v_chave->>'ce';

  elsif p_justificativa_id is distinct from (v_chave->>'j') then
    v_dims := public.dims_validas(v_tipo) || '{"J":"fraco"}'::jsonb;

  else
    v_resultado     := v_chave->>'res';
    v_dims          := public.dims_validas(v_tipo);
    v_transferencia := (v_tipo = 'transferência');
    if v_tipo = 'contraexemplo' then
      v_ce_id := v_chave->>'ce';
    end if;
  end if;

  v_valido := v_resultado in ('intermediário', 'forte', 'transferido');

  v_d := jsonb_build_object(
    'id', 'D-' || p_cena_id || '-' || v_seq,
    'cenaId', p_cena_id,
    'competenciaId', v_comp,
    'tipo', v_tipo,
    'dominio', v_chave->>'dom',
    'contexto', 'guiado',
    'data', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'resultadoQualitativo', v_resultado,
    'dims', v_dims,
    'transferencia', v_transferencia,
    'concepcaoErradaId', v_ce_id
  );

  -- ---------- aplica a transição (mesmas regras de aplicarTransicao()) ----------
  v_e := coalesce(v_estado->'aprendiz'->'estados'->v_comp, '{}'::jsonb);

  if v_ce_id is not null then
    select (ord - 1)::int into v_ce_index
    from jsonb_array_elements(coalesce(v_e->'concepcoesErradas', '[]'::jsonb)) with ordinality as t(c, ord)
    where t.c->>'id' = v_ce_id
    limit 1;

    if v_ce_index is null then
      v_e := jsonb_set(
        v_e, '{concepcoesErradas}'::text[],
        coalesce(v_e->'concepcoesErradas', '[]'::jsonb)
          || jsonb_build_object('id', v_ce_id, 'corrigida', v_valido)
      );
    elsif v_valido then
      v_e := jsonb_set(
        v_e, ('{concepcoesErradas,' || v_ce_index::text || ',corrigida}')::text[],
        'true'::jsonb
      );
    end if;
  end if;

  if v_valido then
    if not (coalesce(v_e->'tiposValidos', '[]'::jsonb) ? v_tipo) then
      v_e := jsonb_set(
        v_e, '{tiposValidos}'::text[],
        coalesce(v_e->'tiposValidos', '[]'::jsonb) || to_jsonb(v_tipo)
      );
    end if;

    v_e := jsonb_set(v_e, '{ultimaAtivacao}'::text[], to_jsonb(v_d->>'data'));

    if v_resultado = 'intermediário' then
      if v_e->>'nivel' = 'não iniciado' and v_tipo = 'verificação' then
        v_e := v_e || '{"nivel":"em formação","forca":"fraca"}'::jsonb;
      elsif v_e->>'nivel' = 'em formação' and (v_d->>'transferencia')::boolean then
        v_e := v_e || '{"nivel":"em desenvolvimento","forca":"media"}'::jsonb;
      end if;
    end if;

    if v_resultado = 'forte' and v_tipo <> 'contraexemplo' then
      if (v_e->'tiposValidos' ? 'verificação')
         and (v_e->'tiposValidos' ? 'transferência')
         and (v_e->'tiposValidos' ? 'contraexemplo')
         and (v_e->'tiposValidos' ? 'recuperação') then
        select count(distinct value->>'dominio') into v_nd
        from jsonb_array_elements(v_desempenhos || jsonb_build_array(v_d)) as d(value)
        where value->>'competenciaId' = v_comp
          and value->>'resultadoQualitativo' in ('intermediário','forte','transferido');
        if v_nd >= 2 then
          v_e := v_e || '{"nivel":"firme","forca":"forte","proximaAtivacao":"pendente"}'::jsonb;
        end if;
      end if;
    end if;

    if v_resultado = 'transferido'
       and v_e->>'nivel' = 'firme'
       and v_e->>'proximaAtivacao' = 'pendente' then
      v_e := v_e || '{"nivel":"transferido","forca":"forte","proximaAtivacao":null}'::jsonb;
    end if;
  end if;

  v_estado := jsonb_set(
    jsonb_set(v_estado, '{aprendiz,desempenhos}'::text[], v_desempenhos || jsonb_build_array(v_d)),
    ('{aprendiz,estados,' || v_comp || '}')::text[], v_e
  );

  insert into public.progresso (user_id, estado, perfil, atualizado_em)
  values (auth.uid(), v_estado, '{}'::jsonb, now())
  on conflict (user_id) do update
    set estado = excluded.estado,
        atualizado_em = excluded.atualizado_em;

  return jsonb_build_object('desempenho', v_d, 'estado', v_estado);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Preferências (apelido, tamanho do texto, capítulos lidos)
-- ---------------------------------------------------------------------------
create or replace function public.salvar_preferencias(p_perfil jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar para salvar preferências.';
  end if;

  insert into public.progresso (user_id, estado, perfil, atualizado_em)
  values (auth.uid(), public.estado_inicial(), coalesce(p_perfil, '{}'::jsonb), now())
  on conflict (user_id) do update
    set perfil = excluded.perfil,
        atualizado_em = excluded.atualizado_em;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Apagar dados pelo próprio usuário
-- ---------------------------------------------------------------------------
create or replace function public.apagar_dados()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar para apagar dados.';
  end if;
  delete from public.progresso where user_id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Permissões das funções
-- ---------------------------------------------------------------------------
revoke all on function public.avaliar_cena(text, text, text, text[]) from public;
revoke all on function public.salvar_preferencias(jsonb) from public;
revoke all on function public.apagar_dados() from public;
grant execute on function public.avaliar_cena(text, text, text, text[]) to authenticated;
grant execute on function public.salvar_preferencias(jsonb) to authenticated;
grant execute on function public.apagar_dados() to authenticated;
