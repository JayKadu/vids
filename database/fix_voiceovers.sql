USE vids;

-- Add voice_name column to store the edge-tts voice string (e.g. 'hi-IN-SwaraNeural')
ALTER TABLE voiceovers
  ADD COLUMN voice_name VARCHAR(150) NULL AFTER voice_id;

-- Make voice_id nullable so it doesn't block inserts
ALTER TABLE voiceovers
  MODIFY COLUMN voice_id INT NULL;
