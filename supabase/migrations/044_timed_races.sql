-- 044: timed races. A race can be timed (minutes) instead of laps, and each result can hold the distance the driver covered.
-- Safe to run more than once.
alter table public.race_templates add column if not exists duration_minutes integer;
alter table public.race_templates drop constraint if exists race_templates_duration_minutes_check;
alter table public.race_templates add constraint race_templates_duration_minutes_check check (duration_minutes is null or duration_minutes > 0);
alter table public.results add column if not exists distance_km numeric;
alter table public.results drop constraint if exists results_distance_km_check;
alter table public.results add constraint results_distance_km_check check (distance_km is null or distance_km >= 0);

-- The public championship page also carries each result's distance, for the stats.
CREATE OR REPLACE FUNCTION public.public_championship(cid uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select jsonb_build_object(
    'championship_id', c.id,
    'league_id', l.id,
    'league_published', l.page_published,
    'is_public', c.page_published,
    'can_edit', public.can_admin_league(l.id),
    'league', l.name,
    'palette', l.palette,
    'championship', c.name,
    'track_places', c.track_places,
    'completed', c.completed_at is not null,
    'completed_at', c.completed_at,
    'description', c.description,
    'rules', c.rules,
    'divisions', coalesce((
      select jsonb_agg(jsonb_build_object('id', dv.id, 'name', dv.name, 'pi_limit', dv.pi_limit, 'min_weight_lb', dv.min_weight_lb,
               'other_rules', dv.other_rules, 'parts', dv.parts,
               'cars', coalesce((select jsonb_agg(k.year || ' ' || k.make || ' ' || k.model order by k.make, k.model, k.year)
                                 from public.division_cars dc join public.cars k on k.id = dc.car_id where dc.division_id = dv.id), '[]'::jsonb))
               order by dv.name)
      from public.divisions dv
      where dv.league_id = l.id
        and exists (select 1 from public.championship_cars cc where cc.championship_id = c.id and cc.division_id = dv.id)
    ), '[]'::jsonb),
    'builds', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'car',
               case when k.id is null then null else k.year || ' ' || k.make || ' ' || k.model end,
               'class', b.class_letter, 'pi', b.pi) order by b.name)
      from public.build_sheets b
      left join public.cars k on k.id = b.car_id
      where b.published and b.status = 'completed' and b.league_id = l.id and (
        exists (select 1 from public.championship_cars cc where cc.championship_id = c.id and cc.build_id = b.id)
        or exists (select 1 from public.championship_cars cc where cc.championship_id = c.id and cc.car_id = b.car_id))
    ), '[]'::jsonb),
    'seasons', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'starts_on', s.starts_on,
        'rounds', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', e.id, 'round', e.round_number, 'name', e.name, 'status', e.status,
            'starts_at', e.starts_at, 'lobby_opens_at', e.lobby_opens_at, 'notes', e.notes,
            'track', case when t.id is null then null else jsonb_build_object('venue', v.name, 'layout', t.name, 'length_km', t.length_km) end,
            'races', coalesce((
              select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'type', r.session_type, 'laps', r.laps,
                       'distance_km', r.target_distance_km, 'minutes', r.duration_minutes,
                       'results', coalesce((
                         select jsonb_agg(jsonb_build_object('driver', d.display_name, 'position', x.position, 'status', x.status,
                                  'points', x.points_awarded, 'fastest_lap', x.fastest_lap, 'best_lap_ms', x.best_lap_ms, 'places_gained', x.places_gained, 'distance_km', x.distance_km)
                                  order by x.position nulls last, d.display_name)
                         from public.results x join public.drivers d on d.id = x.driver_id where x.race_id = r.id), '[]'::jsonb)
                     ) order by r.sort_order)
              from public.races r where r.event_id = e.id), '[]'::jsonb)
          ) order by e.starts_at nulls last, e.round_number nulls last)
          from public.events e
          left join public.track_layouts t on t.id = e.track_layout_id
          left join public.track_venues v on v.id = t.venue_id
          where e.season_id = s.id), '[]'::jsonb)
      ) order by s.starts_on nulls last, s.created_at)
      from public.seasons s where s.championship_id = c.id), '[]'::jsonb))
  from public.championships c
  join public.leagues l on l.id = c.league_id
  where c.id = cid and (c.page_published or public.can_admin_league(l.id))
$$;

REVOKE ALL ON FUNCTION public.public_championship(cid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.public_championship(cid uuid) TO anon;
GRANT ALL ON FUNCTION public.public_championship(cid uuid) TO authenticated;
