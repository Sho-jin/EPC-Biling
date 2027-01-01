import { z } from 'zod';
import { BadRequestException } from '@nestjs/common';
import { ZodValidationPipe } from './zod-validation.pipe';

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(
    z.object({
      title: z.string().min(1),
      quantity: z.number().finite().positive(),
    }),
  );

  it('returns parsed input', () => {
    expect(pipe.transform({ title: 'Cable', quantity: 2 })).toEqual({
      title: 'Cable',
      quantity: 2,
    });
  });

  it('returns a structured 400 for invalid input', () => {
    expect(() => pipe.transform({ title: '', quantity: -1 })).toThrow(BadRequestException);
  });

  it('rejects non-finite numbers when the supplied schema requires finite values', () => {
    expect(() => pipe.transform({ title: 'Cable', quantity: Infinity })).toThrow(BadRequestException);
  });
});
