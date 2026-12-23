-- Hotel photo, phone and website for stays (accepted on every itinerary type, shown for lodging).
ALTER TABLE itinerary_items ADD COLUMN image_url TEXT;
ALTER TABLE itinerary_items ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE itinerary_items ADD COLUMN website TEXT NOT NULL DEFAULT '';
