import { BadRequestException } from '@nestjs/common';
import { BoqController } from './boq.controller';

describe('BoqController', () => {
  let controller: BoqController;
  let boqService: {
    previewExcel: jest.Mock;
    commitExcel: jest.Mock;
    getCumulativeTracking: jest.Mock;
  };

  beforeEach(() => {
    boqService = {
      previewExcel: jest.fn().mockResolvedValue({ validCount: 1 }),
      commitExcel: jest.fn().mockResolvedValue({ version: 2 }),
      getCumulativeTracking: jest.fn().mockResolvedValue([]),
    };
    controller = new BoqController(boqService as any);
  });

  it('forwards project and contract IDs with the uploaded workbook', async () => {
    const file = { buffer: Buffer.from('xlsx') } as any;
    await controller.previewBoq('project-1', 'contract-1', file);
    expect(boqService.previewExcel).toHaveBeenCalledWith(
      'project-1', 'contract-1', file.buffer,
    );
  });

  it('rejects a missing upload', async () => {
    await expect(controller.previewBoq('project-1', 'contract-1', undefined))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(boqService.previewExcel).not.toHaveBeenCalled();
  });

  it('forwards project and contract IDs with the commit payload', async () => {
    const items = [{
      itemNo: 'A1', description: 'Earthwork', unit: 'cum',
      contractQty: '2', rate: '10', amount: '20',
    }];
    await controller.commitBoq('project-1', 'contract-1', { items });
    expect(boqService.commitExcel).toHaveBeenCalledWith(
      'project-1', 'contract-1', items,
    );
  });

  it('forwards project and contract IDs for cumulative tracking', async () => {
    await controller.getCumulativeTracking('project-1', 'contract-1');
    expect(boqService.getCumulativeTracking).toHaveBeenCalledWith(
      'project-1', 'contract-1',
    );
  });
});
