import { gunzipSync } from 'fflate';
import { get } from 'lodash-es';
import React, { useEffect, useState } from 'react';
import { RawData, VoxelCloud } from '@utrad-ical/circus-rs';
import { normalizeColor } from './utils/color.ts';
import { AnnotationViewer } from './AnnotationViewer.tsx';
import { useCsResults } from '@utrad-ical/circus-ui-kit';
import type { Display } from '@utrad-ical/circus-ui-kit';
import type { ColorDefinition } from './utils/color.ts';
import { useErrorMessage } from './utils/useErrorMessage.tsx';

export interface VolumeOverlayOptions {
  volumeId?: number;
  /**
   * Where the volume list is stored in results.json.
   */
  dataPath?: string;
  /**
   * Maps the lesion name to display color.
   */
  colorMap?: { [key: string]: ColorDefinition };
  /**
   * Uses this color when the volume name is not listed in `colorMap`.
   */
  defaultColor?: ColorDefinition;
  /**
   * Only shows these volumes in the results data.
   */
  only?: string[];
}

export interface VolumeOverlayEntry {
  volumeId?: number;
  name: string;
  origin: [number, number, number];
  size: [number, number, number];
  /**
   * Defaults to `${name}.raw.gz`.
   */
  rawFile?: string;
}

/**
 * Renders an ImageViewer with overlaied 3D lesions.
 */
export const VolumeOverlay: Display<VolumeOverlayOptions, void> = props => {
  const {
    options: {
      volumeId = 0,
      dataPath = 'results.volumes',
      colorMap = {},
      defaultColor = '#ffff0088',
      only
    }
  } = props;
  const { job, loadAttachment } = useCsResults();
  const { results } = job;

  const [error, setError] = useErrorMessage();
  const [annotations, setAnnotations] = useState<VoxelCloud[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const allVolumes = get(results, dataPath) as VolumeOverlayEntry[];
      if (!Array.isArray(allVolumes))
        throw new Error(`There is no volume data at "${dataPath}".`);
      const volumes = allVolumes.filter(
        v =>
          (Array.isArray(only) ? only.includes(v.name) : true) &&
          volumeId === (v.volumeId ?? 0)
      );
      if (!volumes.length) throw new Error('There is no volume to show.');
      const clouds = await Promise.all(
        volumes.map(async v => {
          const name = v.rawFile ?? `${v.name}.raw.gz`;
          const res = await loadAttachment(name);
          if (res.status !== 200) {
            throw new Error(
              `Failed to load volume file ` +
                `(name: ${v.name}, status: ${res.status}, file: ${name})`
            );
          }

          const buffer = await res.arrayBuffer();
          const volume = new RawData(v.size, 'binary');
          volume.assign(
            /\.gz$/.test(name)
              ? (gunzipSync(new Uint8Array(buffer)).buffer as ArrayBuffer)
              : buffer
          );
          const cloud = new VoxelCloud();
          cloud.importVolume(volume, v.origin);
          const color = normalizeColor(colorMap[v.name] ?? defaultColor);
          cloud.color = color.color;
          cloud.alpha = color.alpha;
          return cloud;
        })
      );
      if (!cancelled) setAnnotations(clouds);
    };
    load().catch(err => {
      if (!cancelled) setError(err.message);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return error;

  return (
    <AnnotationViewer
      volumeId={volumeId}
      annotations={annotations}
      width={512}
      height={512}
    />
  );
};
