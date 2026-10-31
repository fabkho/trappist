CREATE OR REPLACE FUNCTION public.jitter_point(p_lat double precision, p_lng double precision, p_radius_km double precision DEFAULT 2, OUT lat double precision, OUT lng double precision)
 RETURNS record
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  min_km constant double precision := 0.1;
  r     double precision := sqrt(min_km ^ 2 + (p_radius_km ^ 2 - min_km ^ 2) * random());
  theta double precision := 2 * pi() * random();
begin
  lat := p_lat + (r * cos(theta)) / 111.32;
  lng := p_lng + (r * sin(theta)) / (111.32 * cos(radians(p_lat)));
end;
$function$
;
