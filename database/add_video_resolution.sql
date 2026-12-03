USE vids;
ALTER TABLE videos
  ADD COLUMN resolution VARCHAR(10) NOT NULL DEFAULT '16:9'
  AFTER transition;
