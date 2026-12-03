USE vids;
ALTER TABLE projects
  ADD COLUMN background_music_url VARCHAR(500) NULL,
  ADD COLUMN background_music_volume FLOAT NOT NULL DEFAULT 0.15;
