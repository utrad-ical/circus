import type { Vector3D } from '../../../common/geometry/index.ts';
import type { FuzzySelectTarget } from '../../util/fuzzySelect.ts';
import type { DicomVolumeMetadata } from '../volume-loader/DicomVolumeLoader.ts';
import type { RenderOptions } from './Volume.ts';

export interface Selection {
  target: FuzzySelectTarget;
  start: Vector3D;
  baseValue: number | 'clickPoint';
  threshold: number;
  maxDistance: number;
}

export type Command =
  | { type: 'open'; metadata: DicomVolumeMetadata }
  | { type: 'slice'; index: number; buffer: ArrayBuffer }
  | { type: 'render'; options: RenderOptions; webgl2: boolean }
  | { type: 'select'; options: Selection }
  | { type: 'close' };

export type Request = Command & { id: number; volume: number };
export type Response = {
  id: number;
  buffer?: ArrayBuffer;
  fallbackReason?: string;
  error?: string;
};
