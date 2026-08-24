USE vids;
ALTER TABLE videos
  ADD COLUMN transition VARCHAR(20) NOT NULL DEFAULT 'fade'
  AFTER language;