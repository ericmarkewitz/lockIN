import { figureShapes, type FigureShape } from '../figure';
import { MOTIONS, type Motion } from '../motions';
import { HEAD_RADIUS } from '../skeleton';

const standing: Motion = {
  pose: { hip: [32, 34], torso: 180, arm1: [0, 0], arm2: [0, 0], leg1: [0, 0], leg2: [0, 0] },
  scene: [{ kind: 'line', from: [10, 50], to: [20, 50], width: 2 }],
  gear: [{ kind: 'disc', at: { joint: 'hand1' }, r: 3 }],
};

describe('figureShapes', () => {
  it('lists the floor, scene, body and gear in drawing order', () => {
    const tones = figureShapes(standing).map((s) => s.tone);
    expect(tones[0]).toBe('floor');
    expect(tones[1]).toBe('scene');
    expect(tones.at(-1)).toBe('gear');
    expect(tones.filter((t) => t === 'body')).toHaveLength(10); // torso, 8 limbs, head
  });

  it('leaves the floor out when the motion has none', () => {
    expect(figureShapes({ ...standing, floor: false }).some((s) => s.tone === 'floor')).toBe(false);
  });

  it('draws a bone as a bar centered between its joints, turned to point from one to the other', () => {
    // Hip at (32, 34), torso straight up: the neck is 16 above.
    const torso = figureShapes(standing).find((s) => s.tone === 'body')!;
    expect(torso).toEqual<FigureShape>({ kind: 'bar', x: 32, y: 26, length: 19.1, width: 3.1, angle: -90, tone: 'body' });
  });

  it('puts the head and gear on their joints', () => {
    const shapes = figureShapes(standing);
    const head = shapes.filter((s) => s.tone === 'body').at(-1);
    expect(head).toEqual<FigureShape>({ kind: 'disc', x: 32, y: 12, r: HEAD_RADIUS, hollow: false, tone: 'body' });
    // Arms hang straight down from the neck (at y 18): the hand is 18 below it.
    expect(shapes.at(-1)).toEqual<FigureShape>({ kind: 'disc', x: 32, y: 36, r: 3, hollow: false, tone: 'gear' });
  });

  it('rounds to a tenth, so a figure stays small enough to send to a Live Activity', () => {
    for (const motion of Object.values(MOTIONS)) {
      const shapes = figureShapes(motion);
      for (const s of shapes) {
        for (const v of Object.values(s)) if (typeof v === 'number') expect(Math.round(v * 10) / 10).toBe(v);
      }
      // ActivityKit caps an activity's content at 4 KB; the figure is most of it.
      expect(JSON.stringify(shapes).length).toBeLessThan(2500);
    }
  });
});
