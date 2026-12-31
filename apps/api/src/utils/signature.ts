import { z } from 'zod';

const point = z.tuple([z.number().int().min(0).max(600), z.number().int().min(0).max(180)]);

export const signatureStrokes = z.array(z.array(point).min(2).max(1200)).min(1).max(40)
  .refine((strokes) => strokes.reduce((total, stroke) => total + stroke.length, 0) <= 2400, 'Draw a shorter signature')
  .refine((strokes) => {
    const points = strokes.flat();
    return Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x)) >= 12;
  }, 'Draw your signature before saving');
