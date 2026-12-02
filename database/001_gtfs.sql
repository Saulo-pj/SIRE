BEGIN;
CREATE SCHEMA IF NOT EXISTS gtfs;
SET LOCAL search_path TO gtfs,public;
CREATE DOMAIN gtfs_time AS text CHECK(VALUE ~ '^[0-9]{2,}:[0-5][0-9]:[0-5][0-9]$');
CREATE TABLE feeds(feed_id text PRIMARY KEY, source_url text, imported_at timestamptz DEFAULT now());
CREATE TABLE agency(
 feed_id text REFERENCES feeds NOT NULL, agency_id text NOT NULL,
 agency_name text NOT NULL, agency_url text NOT NULL, agency_timezone text NOT NULL,
 PRIMARY KEY(feed_id,agency_id));
CREATE TABLE services(feed_id text REFERENCES feeds NOT NULL,service_id text NOT NULL,PRIMARY KEY(feed_id,service_id));
CREATE TABLE calendar(
 feed_id text NOT NULL,service_id text NOT NULL,
 monday smallint NOT NULL CHECK(monday IN(0,1)), tuesday smallint NOT NULL CHECK(tuesday IN(0,1)),
 wednesday smallint NOT NULL CHECK(wednesday IN(0,1)), thursday smallint NOT NULL CHECK(thursday IN(0,1)),
 friday smallint NOT NULL CHECK(friday IN(0,1)), saturday smallint NOT NULL CHECK(saturday IN(0,1)),
 sunday smallint NOT NULL CHECK(sunday IN(0,1)),start_date date NOT NULL,end_date date NOT NULL CHECK(end_date>=start_date),
 PRIMARY KEY(feed_id,service_id),FOREIGN KEY(feed_id,service_id) REFERENCES services);
CREATE TABLE calendar_dates(
 feed_id text NOT NULL,service_id text NOT NULL,date date NOT NULL,
 exception_type smallint NOT NULL CHECK(exception_type IN(1,2)),PRIMARY KEY(feed_id,service_id,date),
 FOREIGN KEY(feed_id,service_id) REFERENCES services);
CREATE TABLE routes(
 feed_id text NOT NULL,route_id text NOT NULL,agency_id text NOT NULL,
 route_short_name text,route_long_name text,route_desc text,route_type integer NOT NULL CHECK(route_type IN(0,1,2,3,4,5,6,7,11,12)),
 route_color text CHECK(route_color ~ '^[0-9A-Fa-f]{6}$'),route_text_color text CHECK(route_text_color ~ '^[0-9A-Fa-f]{6}$'),
 PRIMARY KEY(feed_id,route_id),FOREIGN KEY(feed_id,agency_id) REFERENCES agency,
 CHECK(NULLIF(trim(route_short_name),'') IS NOT NULL OR NULLIF(trim(route_long_name),'') IS NOT NULL));
CREATE TABLE stops(
 feed_id text REFERENCES feeds NOT NULL,stop_id text NOT NULL,stop_code text,stop_name text,stop_desc text,
 stop_lat double precision CHECK(stop_lat BETWEEN -90 AND 90),stop_lon double precision CHECK(stop_lon BETWEEN -180 AND 180),
 location_type smallint NOT NULL DEFAULT 0 CHECK(location_type BETWEEN 0 AND 4),parent_station text,
 wheelchair_boarding smallint DEFAULT 0 CHECK(wheelchair_boarding BETWEEN 0 AND 2),platform_code text,
 PRIMARY KEY(feed_id,stop_id),FOREIGN KEY(feed_id,parent_station) REFERENCES stops DEFERRABLE INITIALLY DEFERRED,
 CHECK(location_type NOT IN(0,1,2) OR (NULLIF(trim(stop_name),'') IS NOT NULL AND stop_lat IS NOT NULL AND stop_lon IS NOT NULL)),
 CHECK(location_type NOT IN(2,3,4) OR parent_station IS NOT NULL),CHECK(location_type<>1 OR parent_station IS NULL));
CREATE TABLE shape_ids(feed_id text REFERENCES feeds NOT NULL,shape_id text NOT NULL,PRIMARY KEY(feed_id,shape_id));
CREATE TABLE shapes(
 feed_id text NOT NULL,shape_id text NOT NULL,shape_pt_lat double precision NOT NULL CHECK(shape_pt_lat BETWEEN -90 AND 90),
 shape_pt_lon double precision NOT NULL CHECK(shape_pt_lon BETWEEN -180 AND 180),shape_pt_sequence integer NOT NULL CHECK(shape_pt_sequence>=0),
 shape_dist_traveled double precision CHECK(shape_dist_traveled>=0),PRIMARY KEY(feed_id,shape_id,shape_pt_sequence),
 FOREIGN KEY(feed_id,shape_id) REFERENCES shape_ids);
CREATE TABLE trips(
 feed_id text NOT NULL,route_id text NOT NULL,service_id text NOT NULL,trip_id text NOT NULL,
 trip_headsign text,trip_short_name text,direction_id smallint CHECK(direction_id IN(0,1)),block_id text,shape_id text,
 wheelchair_accessible smallint DEFAULT 0 CHECK(wheelchair_accessible BETWEEN 0 AND 2),
 bikes_allowed smallint DEFAULT 0 CHECK(bikes_allowed BETWEEN 0 AND 2),PRIMARY KEY(feed_id,trip_id),
 FOREIGN KEY(feed_id,route_id) REFERENCES routes,FOREIGN KEY(feed_id,service_id) REFERENCES services,
 FOREIGN KEY(feed_id,shape_id) REFERENCES shape_ids);
CREATE TABLE stop_times(
 feed_id text NOT NULL,trip_id text NOT NULL,arrival_time gtfs_time,departure_time gtfs_time,
 stop_id text NOT NULL,stop_sequence integer NOT NULL CHECK(stop_sequence>=0),stop_headsign text,
 pickup_type smallint DEFAULT 0 CHECK(pickup_type BETWEEN 0 AND 3),drop_off_type smallint DEFAULT 0 CHECK(drop_off_type BETWEEN 0 AND 3),
 shape_dist_traveled double precision CHECK(shape_dist_traveled>=0),timepoint smallint NOT NULL DEFAULT 1 CHECK(timepoint IN(0,1)),
 PRIMARY KEY(feed_id,trip_id,stop_sequence),FOREIGN KEY(feed_id,trip_id) REFERENCES trips,FOREIGN KEY(feed_id,stop_id) REFERENCES stops,
 CHECK(timepoint=0 OR (arrival_time IS NOT NULL AND departure_time IS NOT NULL)));
CREATE INDEX trips_route_idx ON trips(feed_id,route_id);
CREATE INDEX stop_times_stop_idx ON stop_times(feed_id,stop_id);
COMMIT;
