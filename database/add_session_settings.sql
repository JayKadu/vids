USE vids;

-- Global settings table (key-value store for admin config)
CREATE TABLE IF NOT EXISTS settings (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  key_name    VARCHAR(100) NOT NULL UNIQUE,
  value       TEXT NOT NULL,
  description TEXT,
  updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Default session timeout: 24 hours
INSERT INTO settings (key_name, value, description)
VALUES ('session_timeout_hours', '24', 'How many hours before users are automatically logged out')
ON DUPLICATE KEY UPDATE value = value;

-- Add last_active column to users for tracking activity
ALTER TABLE users
  ADD COLUMN last_active TIMESTAMP NULL DEFAULT NULL;