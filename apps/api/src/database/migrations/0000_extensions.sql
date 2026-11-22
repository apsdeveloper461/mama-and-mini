-- Extensions needed by the initial schema (trigram indexes for fuzzy product and order search).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
