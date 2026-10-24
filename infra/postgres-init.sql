-- Runs once when the volume is created: a separate database for e2e tests,
-- so tests never see or change development (seed) data.
CREATE DATABASE pruvision_test;
CREATE DATABASE pruvision_e2e_web;
