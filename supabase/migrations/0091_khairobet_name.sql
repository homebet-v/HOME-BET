-- The house is now called Khairobet. Its slug stays kairobet: URLs, the domain
-- mapping and the assets under /images/kairobet use it.
update public.casinos set name = 'Khairobet'
where slug = 'kairobet' and lower(name) = 'kairobet';
