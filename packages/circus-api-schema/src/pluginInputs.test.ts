import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  imageCounts,
  inputFilterAt,
  matchesInput,
  validatedPluginInputs
} from './pluginInputs.ts';

const series = {
  modality: 'MR',
  seriesDescription: 'Head T1',
  bodyPart: 'HEAD',
  manufacturer: 'Sample',
  modelName: 'Model A',
  stationName: 'MR1',
  domain: 'sample',
  width: 512,
  height: 256,
  images: '1-20,31-40'
};

test('counts all images and only the selected slices, including reversed ranges', () => {
  assert.deepEqual(imageCounts(series.images, 'auto'), {
    imageCount: 30,
    inputImageCount: 20
  });
  assert.deepEqual(imageCounts('5', 'auto'), {
    imageCount: 1,
    inputImageCount: 1
  });
  assert.ok(
    matchesInput('inputImageCount:5 imageCount:>=30', series, {
      start: 19,
      end: 3,
      delta: -4
    })
  );
});

test('matches search terms and groups on the CAD input fields', () => {
  assert.ok(
    matchesInput(
      'modality:CT,MR (bodyPart:HEAD OR stationName:XA) -modelName:Unknown width:256..512 height:<300',
      series,
      'auto'
    )
  );
  assert.ok(
    matchesInput(
      'seriesDescription:H*ad*T1 manufacturer:*amp* stationName:MR*',
      series,
      'auto'
    )
  );
  assert.ok(!matchesInput('seriesDescription:Head*ead*', series, 'auto'));
  assert.ok(!matchesInput('width:>512 OR -inputImageCount:20', series, 'auto'));
  assert.equal(inputFilterAt({ filters: 'modality:CT' }, 2), 'modality:CT');
  assert.equal(
    inputFilterAt({ filters: ['modality:MR', '', 'modality:CT'] }, 1),
    ''
  );
  assert.equal(inputFilterAt({ filters: ['modality:MR'] }, 2), '');
  assert.ok(matchesInput('', series, 'auto'));
});

test('rejects unsupported or malformed conditions and invalid series limits', () => {
  for (const filters of [
    'patientName:*',
    'seriesUid:1',
    'institutionName:X',
    'sex:F',
    'width:MR',
    'modality:>CT',
    ['modality:CT', 'age:>=50']
  ]) {
    assert.equal(validatedPluginInputs.safeParse({ filters }).success, false);
  }
  assert.equal(
    validatedPluginInputs.safeParse({ minSeries: 3, maxSeries: 2 }).success,
    false
  );
  assert.equal(
    validatedPluginInputs.safeParse({ maxSeries: 0 }).success,
    false
  );
});
