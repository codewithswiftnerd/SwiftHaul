-- Runs once when the local Docker database is first created: an empty database for `npm test` (wiped on every run).
CREATE DATABASE kanzy_test OWNER kanzy;
