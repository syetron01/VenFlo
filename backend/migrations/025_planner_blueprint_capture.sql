-- Additive: corner-photo labels and capture method/status vocabulary stay intact.
ALTER TABLE venuecapture ADD COLUMN IF NOT EXISTS Capture_InputKind VARCHAR(20) NOT NULL DEFAULT 'photos';
ALTER TABLE venuecapture ADD COLUMN IF NOT EXISTS Capture_BlueprintDraft JSONB;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'capture_input_kind_valid' AND conrelid = 'venuecapture'::regclass) THEN
    ALTER TABLE venuecapture ADD CONSTRAINT capture_input_kind_valid CHECK (Capture_InputKind IN ('photos', 'blueprint'));
  END IF;
END $$;
