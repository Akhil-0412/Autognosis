/** Where each vehicle system sits on the CarScan drawing. */
type Point = [number, number];
const ZONES: { match: RegExp; at: Point[] }[] = [
  { match: /ignit|spark|coil/i, at: [[182, 148]] },
  { match: /fuel|injector/i, at: [[585, 190]] },
  { match: /cool|radiator|thermo|heat|hvac|air ?con|climate/i, at: [[106, 182]] },
  { match: /exhaust|emission|catal/i, at: [[430, 246]] },
  { match: /transmission|gear|clutch|drivetrain|drive ?train/i, at: [[292, 214]] },
  {
    match: /brak|abs\b/i,
    at: [
      [190, 240],
      [610, 240],
    ],
  },
  {
    match: /tyre|tire|wheel/i,
    at: [
      [190, 272],
      [610, 272],
    ],
  },
  {
    match: /suspension|shock|strut/i,
    at: [
      [190, 196],
      [610, 196],
    ],
  },
  { match: /steer/i, at: [[300, 150]] },
  { match: /electric|batter|charg|light|wiring/i, at: [[128, 148]] },
  { match: /engine|timing|valve|cylinder|lubric|oil/i, at: [[176, 182]] },
  { match: /body|door|window|interior|airbag|safety/i, at: [[420, 116]] },
];

export const zoneFor = (system: string) => ZONES.find((z) => z.match.test(system));

/** True when at least one named system can be placed on the drawing. */
export const canScan = (systems: string[]) => systems.some((s) => zoneFor(s));
