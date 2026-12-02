-- Servicio real 301; operador interno, puntos, horarios y geometría didácticos.
-- No es un feed oficial. Referencia: https://corredorazul.pe/servicio/
BEGIN;
SET LOCAL search_path TO gtfs,public;
INSERT INTO feeds(feed_id,source_url) VALUES('demo_azul_301','https://corredorazul.pe/servicio/');
INSERT INTO agency VALUES('demo_azul_301','demo_operador','Corredor Azul - ejemplo','https://corredorazul.pe','America/Lima');
INSERT INTO services VALUES('demo_azul_301','demo_diario');
INSERT INTO calendar VALUES('demo_azul_301','demo_diario',1,1,1,1,1,1,1,'2026-01-01','2026-12-31');
INSERT INTO routes(feed_id,route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color)
VALUES('demo_azul_301','demo_301','demo_operador','301','Corredor Azul - muestra parcial',3,'005BBB','FFFFFF');
INSERT INTO stops(feed_id,stop_id,stop_name,stop_lat,stop_lon) VALUES
('demo_azul_301','demo_a','Punto didáctico A',-12.0800,-77.0350),
('demo_azul_301','demo_b','Punto didáctico B',-12.0900,-77.0320);
INSERT INTO shape_ids VALUES('demo_azul_301','demo_shape');
INSERT INTO shapes VALUES('demo_azul_301','demo_shape',-12.0800,-77.0350,0,0),('demo_azul_301','demo_shape',-12.0900,-77.0320,1,1200);
INSERT INTO trips(feed_id,route_id,service_id,trip_id,trip_headsign,direction_id,shape_id)
VALUES('demo_azul_301','demo_301','demo_diario','demo_trip','Recorrido de prueba',0,'demo_shape');
INSERT INTO stop_times(feed_id,trip_id,arrival_time,departure_time,stop_id,stop_sequence,shape_dist_traveled)
VALUES('demo_azul_301','demo_trip','23:55:00','23:55:00','demo_a',0,0),('demo_azul_301','demo_trip','24:05:00','24:05:00','demo_b',1,1200);
COMMIT;
