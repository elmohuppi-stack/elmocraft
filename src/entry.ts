// Weiche: `?cubes=1` öffnet die Würfelwelt im Aufbau, sonst startet das Spiel.
if (new URLSearchParams(location.search).get('cubes') === '1') void import('./cubes/app');
else void import('./main');
