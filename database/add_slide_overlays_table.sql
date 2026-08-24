USE vids;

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

-- Carry over any single-overlay data from the old columns (superseded design)
INSERT INTO slide_overlays (slide_id, image_url, x, y, width, height, opacity)
SELECT id, overlay_image_url, overlay_x, overlay_y, overlay_width, overlay_height, overlay_opacity
FROM slides
WHERE overlay_image_url IS NOT NULL;

ALTER TABLE slides
  DROP COLUMN overlay_image_url,
  DROP COLUMN overlay_x,
  DROP COLUMN overlay_y,
  DROP COLUMN overlay_width,
  DROP COLUMN overlay_height,
  DROP COLUMN overlay_opacity;
