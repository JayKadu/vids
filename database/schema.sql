CREATE DATABASE IF NOT EXISTS vids CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE vids;

CREATE TABLE IF NOT EXISTS users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  role          ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
  password_hash VARCHAR(255) NOT NULL,
  avatar_url    VARCHAR(500),
  last_active   TIMESTAMP NULL DEFAULT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Key-value store for admin-configurable settings (e.g. session timeout)
CREATE TABLE IF NOT EXISTS settings (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  key_name    VARCHAR(100) NOT NULL UNIQUE,
  value       TEXT NOT NULL,
  description TEXT,
  updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

INSERT INTO settings (key_name, value, description)
VALUES ('session_timeout_hours', '24', 'How many hours before users are automatically logged out')
ON DUPLICATE KEY UPDATE value = value;

CREATE TABLE IF NOT EXISTS projects (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL,
  title           VARCHAR(200) NOT NULL,
  description     TEXT,
  pptx_url        VARCHAR(500),
  thumbnail_url   VARCHAR(500),
  total_slides    INT DEFAULT 0,
  total_duration  INT DEFAULT 0,
  status          ENUM('draft','processing','ready','error') DEFAULT 'draft',
  background_music_url    VARCHAR(500),
  background_music_volume FLOAT NOT NULL DEFAULT 0.15,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS slides (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  project_id        INT NOT NULL,
  slide_index       INT NOT NULL,
  image_url         VARCHAR(500),
  duration_seconds  INT DEFAULT 5,
  notes             TEXT,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  UNIQUE KEY unique_slide (project_id, slide_index)
);

-- A slide can have any number of photo overlays, each independently
-- positioned/sized/opacity-adjusted and composited into the final video.
CREATE TABLE IF NOT EXISTS slide_overlays (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  slide_id    INT NOT NULL,
  image_url   VARCHAR(500) NOT NULL,
  x           FLOAT NOT NULL DEFAULT 0.1,
  y           FLOAT NOT NULL DEFAULT 0.1,
  width       FLOAT NOT NULL DEFAULT 0.25,
  height      FLOAT NOT NULL DEFAULT 0.25,
  opacity     FLOAT NOT NULL DEFAULT 1.0,
  z_index     INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (slide_id) REFERENCES slides(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS scripts (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  slide_id           INT NOT NULL,
  language           ENUM('en','hi','mr') NOT NULL DEFAULT 'en',
  text               TEXT NOT NULL,
  is_auto_generated  BOOLEAN DEFAULT TRUE,
  created_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (slide_id) REFERENCES slides(id) ON DELETE CASCADE,
  UNIQUE KEY unique_script (slide_id, language)
);

CREATE TABLE IF NOT EXISTS voices (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  name      VARCHAR(100) NOT NULL,
  voice_id  VARCHAR(150) NOT NULL,
  language  ENUM('en','hi','mr') NOT NULL,
  gender    ENUM('male','female') NOT NULL,
  style     VARCHAR(50),
  provider  VARCHAR(50) DEFAULT 'edge-tts',
  is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS voiceovers (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  script_id         INT NOT NULL,
  voice_id          INT NULL,
  voice_name        VARCHAR(150) NULL,
  audio_url         VARCHAR(500),
  duration_seconds  FLOAT,
  speed             FLOAT DEFAULT 1.0,
  pitch             FLOAT DEFAULT 0.0,
  status            ENUM('pending','processing','ready','error') DEFAULT 'pending',
  error_message     TEXT,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (script_id) REFERENCES scripts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS videos (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  project_id        INT NOT NULL,
  language          ENUM('en','hi','mr') NOT NULL,
  transition        VARCHAR(20) NOT NULL DEFAULT 'fade',
  resolution        VARCHAR(10) NOT NULL DEFAULT '16:9',
  captions          BOOLEAN NOT NULL DEFAULT FALSE,
  video_url         VARCHAR(500),
  file_size_mb      FLOAT,
  duration_seconds  FLOAT,
  status            ENUM('pending','processing','ready','error') DEFAULT 'pending',
  error_message     TEXT,
  progress          INT DEFAULT 0,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

INSERT INTO voices (name, voice_id, language, gender, style) VALUES
  ('Neerja',  'en-IN-NeerjaNeural',  'en', 'female', 'neutral'),
  ('Prabhat', 'en-IN-PrabhatNeural', 'en', 'male',   'professional'),
  ('Jenny',   'en-US-JennyNeural',   'en', 'female', 'warm'),
  ('Swara',   'hi-IN-SwaraNeural',   'hi', 'female', 'neutral'),
  ('Madhur',  'hi-IN-MadhurNeural',  'hi', 'male',   'professional'),
  ('Aarohi',  'mr-IN-AarohiNeural',  'mr', 'female', 'neutral'),
  ('Manohar', 'mr-IN-ManoharNeural', 'mr', 'male',   'neutral');
