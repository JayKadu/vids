USE vids;

-- Clear any stale last_active values so all users get a fresh start
-- They will have last_active set properly on their next login
UPDATE users SET last_active = NULL;

-- Verify
SELECT id, name, email, role, last_active FROM users;