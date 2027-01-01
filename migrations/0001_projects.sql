-- Both roles use independently generated capabilities. Never store a raw link.
CREATE TABLE projects (
  freelancer TEXT PRIMARY KEY NOT NULL,
  client TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL DEFAULT 0,
  expires INTEGER NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL
);
CREATE INDEX projects_expiry ON projects(expires);
-- A fixed window per hashed caller is shared by all Worker instances.
CREATE TABLE limits (
  bucket TEXT PRIMARY KEY,
  expires INTEGER NOT NULL,
  hits INTEGER NOT NULL
);
CREATE INDEX limits_expiry ON limits(expires);
