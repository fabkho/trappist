set lock_timeout = '3s';

-- The jittered point must never be the centre that was sent. Before this, a draw
-- near radius 0 was possible, and profiles_prepare rounds the stored point to six
-- decimals (~11 cm): a draw within ~5 cm stored the exact centre on one axis. The
-- offset is now drawn uniformly from the ring between 100 m and p_radius_km, so
-- rounding can never bring it back onto the centre. Still uniform over the area.
create or replace function public.jitter_point(
  p_lat double precision, p_lng double precision, p_radius_km double precision default 2,
  out lat double precision, out lng double precision)
language plpgsql
volatile
set search_path = public, pg_catalog
as $$
declare
  min_km constant double precision := 0.1;
  r     double precision := sqrt(min_km ^ 2 + (p_radius_km ^ 2 - min_km ^ 2) * random());
  theta double precision := 2 * pi() * random();
begin
  lat := p_lat + (r * cos(theta)) / 111.32;
  lng := p_lng + (r * sin(theta)) / (111.32 * cos(radians(p_lat)));
end;
$$;

comment on function public.jitter_point(double precision, double precision, double precision) is
  'Random point uniformly within p_radius_km of the input, and at least 100 m from it. Used by profiles_prepare; never stores its input.';
