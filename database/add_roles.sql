USE vids;
 
-- Add role column to users table
ALTER TABLE users
  ADD COLUMN role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer'
  AFTER email;
 
-- Promote the first registered user to admin (change email as needed)
-- UPDATE users SET role = 'admin' WHERE email = 'your@email.com';