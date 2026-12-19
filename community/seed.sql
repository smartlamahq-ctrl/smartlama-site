-- The board's first idea: the parked moon-phase concept (Developer Archive PW-083.4). Run once after schema.sql.
INSERT INTO ideas (author, title, body, images, status, created_at, decided_at)
SELECT 'Smart Lama',
  'Moon phases on the night weather icon',
  'Today Pond Weather shows the same crescent moon on every clear night. The idea: show the moon as it really is that night, in 16 steps from new moon to full and back. The thinnest crescents are drawn a little wider so they stay easy to see, and a faint disc shows the whole moon behind the lit part. The shape follows where you are: the usual view in the north, mirrored in the south, and lit from below near the equator. On partly cloudy nights the moon peeks out from behind the cloud. Would you like this?',
  '[{"src":"/images/moon-phases.png","w":974,"h":290,"alt":"The 16 moon phases from new moon to full and back, as small yellow moons on a night-blue background"},{"src":"/images/moon-by-place.png","w":646,"h":350,"alt":"The same moon phases in three rows: north, tropics with the lit side underneath, and south mirrored"},{"src":"/images/moon-partly-cloudy.png","w":566,"h":405,"alt":"Moons in different phases peeking out from behind a white cloud, small and large"}]',
  'approved', 1797724800000, 1797724800000
WHERE NOT EXISTS (SELECT 1 FROM ideas WHERE title = 'Moon phases on the night weather icon');
