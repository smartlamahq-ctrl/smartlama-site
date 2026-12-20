-- The board's first idea: the parked moon-phase concept (Developer Archive PW-083.4). Run once after schema.sql.
INSERT INTO ideas (author, title, body, images, status, created_at, decided_at)
SELECT 'Smart Lama',
  'Moon phases on the night weather icon',
  'Today Pond Weather shows the same crescent moon on every clear night. The idea: show the moon as it really is that night, in 16 steps from new moon to full and back. The thinnest crescents are drawn a little wider so they stay easy to see, and a faint disc shows the whole moon behind the lit part. The shape follows where you are: the usual view in the north, mirrored in the south, and lit from below near the equator. On partly cloudy nights the moon peeks out from behind the cloud. Would you like this?',
  '[{"src":"/images/moon-phases.png","w":974,"h":290,"alt":"The 16 moon phases from new moon to full and back, as small yellow moons on a night-blue background"},{"src":"/images/moon-by-place.png","w":646,"h":350,"alt":"The same moon phases in three rows: north, tropics with the lit side underneath, and south mirrored"},{"src":"/images/moon-partly-cloudy.png","w":566,"h":405,"alt":"Moons in different phases peeking out from behind a white cloud, small and large"}]',
  'approved', 1797724800000, 1797724800000
WHERE NOT EXISTS (SELECT 1 FROM ideas WHERE title = 'Moon phases on the night weather icon');

-- Second idea: the parked 2.5D frog concept (Developer Archive PW-084), with the owner-approved side-by-side image and
-- reaction cycle (owner, 20 December 2026, 19:45). Run once.
INSERT INTO ideas (author, title, body, images, status, created_at, decided_at)
SELECT 'Smart Lama',
  'A 2.5D frog for sunny days',
  'Today Pond Weather''s frog is a flat drawing. The idea: on sunny days, a rounder, softer frog in a deeper scene, with grass, flowers and a fluffy cloud. Tap the frog and it reacts: it puts on sunglasses, tries on a sun hat, or hops for joy. This is concept art only, nothing is built yet. Would you like this?',
  '[{"src":"/images/pw084-today-vs-concept.webp","w":1016,"h":662,"alt":"Side by side: today''s flat cartoon frog on a sunny day, and the concept: a rounder, softer frog waving in a deeper scene with grass, flowers and a cloud"},{"video":"/images/pw084-reaction-cycle.mp4","poster":"/images/pw084-cycle-poster.webp","w":366,"h":452,"alt":"Short clip without sound: the concept frog puts on sunglasses, then tries on a sun hat, then hops for joy"}]',
  'approved', 1797791400000, 1797791400000
WHERE NOT EXISTS (SELECT 1 FROM ideas WHERE title = 'A 2.5D frog for sunny days');
