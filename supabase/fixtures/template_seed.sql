-- Fixture (NOT a migration) — seeds the "Standard PDP Decision Framework"
-- template so local dev/CI has a real template to build/test sessions
-- against. Previously lived at supabase/migrations-legacy/0002_seed_template.sql;
-- moved here per Stage A migration reconciliation, since operational/test
-- data does not belong in the schema migration path (see
-- docs/migration-runbook.md and supabase/migrations-legacy/README.md).
--
-- Run this AFTER the schema migrations have been applied AND after a real
-- profile row exists (e.g. via scripts/testing/supabase-test-stack.mjs,
-- which creates a bootstrap user through the Auth Admin API before running
-- fixtures like this one). Safe to re-run: it deletes any previous seed with
-- the same title before inserting.

do $$
declare
  v_owner_id uuid;
  v_session_id uuid;
  v_sda_id uuid;
  v_mda_id uuid;
  v_zone_id uuid;
  v_installation_zone_id uuid;
begin
  select id into v_owner_id from public.profiles order by created_at limit 1;
  if v_owner_id is null then
    raise exception 'No profiles yet — create a user first (see scripts/testing/supabase-test-stack.mjs), then re-run this fixture.';
  end if;

  delete from public.sessions
  where is_template = true and title = 'Standard PDP Decision Framework';

  insert into public.sessions (owner_id, title, is_template, project_id, above_fold_cap)
  values (v_owner_id, 'Standard PDP Decision Framework', true, null, 2)
  returning id into v_session_id;

  insert into public.variations (session_id, name, sort_order) values (v_session_id, 'SDA', 0)
    returning id into v_sda_id;
  insert into public.variations (session_id, name, sort_order) values (v_session_id, 'MDA', 1)
    returning id into v_mda_id;

  -- Zone 1 equivalent: fixed, not draggable, not taggable.
  insert into public.zones (session_id, key, title, description, zone_type, sort_order, template_sort_order, is_core, allowed_tags, example_content)
  values (
    v_session_id, 'core', 'Core content',
    'Fixed as Zone 1 by the layout - always present, not a placement decision. Only the sub-decisions below are open.',
    'builtin', 0, 0, true, '{}',
    '[
      {"type":"text","variant":"lg","content":"Product name"},
      {"type":"text","variant":"md","content":"Short model descriptor"},
      {"type":"text","variant":"price","content":"$X,XXX"},
      {"type":"text","variant":"sm","content":"Colour / finish variant"},
      {"type":"badge","content":"2 days left"},
      {"type":"badge","content":"In stock"},
      {"type":"badge","content":"4 payments of $XX"},
      {"type":"ship-meta-row","label":"Delivery","value":"Free · 3-5 business days"},
      {"type":"ship-meta-row","label":"Returns","value":"30-day free returns"}
    ]'::jsonb
  );

  insert into public.zones (session_id, key, title, description, zone_type, sort_order, template_sort_order, allowed_tags, example_content)
  values (
    v_session_id, 'details', 'Details',
    'Product description and feature summary. Independent zone now, not locked to a Zone 1 accordion - could sit above fold, fold into Comparison, or drop lower.',
    'builtin', 1, 1, array['above','lower','cut'],
    '[{"type":"line","width":"90%"},{"type":"line","width":"75%"},{"type":"line","width":"60%"}]'::jsonb
  );

  insert into public.zones (session_id, key, title, description, zone_type, sort_order, template_sort_order, allowed_tags, example_content)
  values (
    v_session_id, 'inclusions', 'What''s in the box',
    'Itemised inclusions with images. From the KitchenAid reference - reduces "why didn''t it come with X" support load post-purchase.',
    'builtin', 2, 2, array['above','lower','cut'],
    '[{"type":"badge","content":"Milk pitcher"},{"type":"badge","content":"Tamper"},{"type":"badge","content":"Cleaning brush"},{"type":"badge","content":"Water filter"}]'::jsonb
  );

  insert into public.zones (session_id, key, title, description, zone_type, sort_order, template_sort_order, allowed_tags, example_content)
  values (
    v_session_id, 'comparison', 'Comparison & differentiation',
    '"What it doesn''t have" framing from the coffee quiz session, not just a feature list.',
    'builtin', 3, 3, array['above','lower','dupe','cut'],
    '[{"type":"cross-item","label":"Touchscreen","included":false},{"type":"cross-item","label":"Milk frother","included":true},{"type":"cross-item","label":"Cold brew","included":false},{"type":"cross-item","label":"Auto clean","included":true}]'::jsonb
  );

  insert into public.zones (session_id, key, title, description, zone_type, sort_order, template_sort_order, allowed_tags, example_content)
  values (
    v_session_id, 'personalisation', 'Personalisation / complete the setup',
    'Barista pack pattern from the quiz result screen, replicated on the standalone PDP.',
    'builtin', 4, 4, array['above','lower','dupe','cut'],
    '[{"type":"checkbox-row","label":"Add-on item 1"},{"type":"checkbox-row","label":"Add-on item 2"}]'::jsonb
  );

  insert into public.zones (session_id, key, title, description, zone_type, sort_order, template_sort_order, allowed_tags, example_content)
  values (
    v_session_id, 'trust', 'Trust signals',
    'Two distinct levers, not one badge row. Reviews are earned social proof; awards/certification are SMEG''s own design credentials, worth deciding separately. Cutting this zone entirely locks both sub-decisions to Cut.',
    'builtin', 5, 5, array['above','lower','cut'],
    '[{"type":"badge","content":"★★★★☆ 4.3 (212)"},{"type":"badge","content":"2yr warranty"},{"type":"badge","content":"Made in Italy"},{"type":"badge","content":"Design award"},{"type":"badge","content":"Quiet-mark style cert"}]'::jsonb
  );

  insert into public.zones (session_id, key, title, description, zone_type, sort_order, template_sort_order, allowed_tags, example_content)
  values (
    v_session_id, 'practical', 'Practical info',
    'Delivery, dimensions, downloadable specs - applies to every product. Shipping & Returns detail always lives here in full - Zone 1''s toggle only controls whether a copy is duplicated near the CTA. Postcode check lives in the Installation zone - it''s MDA-specific, not universal.',
    'builtin', 6, 6, array['above','lower','dupe'],
    '[{"type":"ship-meta-row","label":"Delivery","value":"Standard delivery - free"},{"type":"ship-meta-row","label":"Dimensions","value":"W 595 x H 820 x D 600mm"}]'::jsonb
  );

  insert into public.zones (session_id, key, title, description, zone_type, sort_order, template_sort_order, allowed_tags, example_content)
  values (
    v_session_id, 'installation', 'Installation',
    'Only appears on MDA product pages (fridges, dishwashers). Doesn''t exist on SDA - toggle back to SDA above to confirm it disappears entirely, not just visually deprioritised. Postcode checker lives here too, not in Practical info - it''s the same MDA-only constraint.',
    'builtin', 7, 7, array['above','lower','dupe','cut'],
    '[{"type":"ship-meta-row","label":"Postcode","value":"Enter to check delivery & install eligibility"},{"type":"radio-row","label":"Delivery only"},{"type":"radio-row","label":"Delivery + professional installation - $XX"}]'::jsonb
  )
  returning id into v_installation_zone_id;

  insert into public.zones (session_id, key, title, description, zone_type, sort_order, template_sort_order, allowed_tags, example_content)
  values (
    v_session_id, 'brand', 'Brand storytelling',
    'Editorial / design narrative space. Competes directly with Zone 1-2 for attention.',
    'builtin', 8, 8, array['above','lower','cut'],
    '[{"type":"editorial"}]'::jsonb
  );

  -- Installation only exists in the MDA variation.
  insert into public.zone_variation_scope (zone_id, variation_id) values (v_installation_zone_id, v_mda_id);

  -- Zone 1 micro-decisions.
  insert into public.decisions (session_id, key, label, parent_zone_key, options, sort_order) values
    (v_session_id, 'buynow', 'Secondary CTA (Buy Now)', null,
      '[{"value":"include","label":"Include","color_token":"above","is_cut_equivalent":false},{"value":"cut","label":"Cut","color_token":"cut","is_cut_equivalent":true}]'::jsonb, 0),
    (v_session_id, 'shipplace', 'Shipping & returns placement', null,
      '[{"value":"near","label":"Near CTA (Zone 1)","color_token":"above","is_cut_equivalent":false},{"value":"practical","label":"Practical info only","color_token":"lower","is_cut_equivalent":false}]'::jsonb, 1),
    (v_session_id, 'urgency', 'Stock urgency + BNPL', null,
      '[{"value":"include","label":"Include","color_token":"above","is_cut_equivalent":false},{"value":"cut","label":"Cut","color_token":"cut","is_cut_equivalent":true}]'::jsonb, 2),
    (v_session_id, 'reviews', 'Reviews & star rating', 'trust',
      '[{"value":"include","label":"Include","color_token":"above","is_cut_equivalent":false},{"value":"cut","label":"Cut","color_token":"cut","is_cut_equivalent":true}]'::jsonb, 3),
    (v_session_id, 'awards', 'Awards & certification', 'trust',
      '[{"value":"include","label":"Include","color_token":"above","is_cut_equivalent":false},{"value":"cut","label":"Cut","color_token":"cut","is_cut_equivalent":true}]'::jsonb, 4);

  raise notice 'Seeded template session %', v_session_id;
end $$;
