import { parseSizeGb } from './disks';
import { type ImageSource, isChosen, sourceImageOf } from './images';
import type { BootDisk } from './instances';
import type { DiskType } from './locations';

/** What the person entered for the boot disk; empty fields stand for the defaults derived below. */
export interface BootDiskForm {
  kind: 'image' | 'existing';
  source: ImageSource | undefined;
  /** The size typed in; untouched, it is the minimum. */
  size: string | undefined;
  /** The disk type picked; empty means the first of the zone. */
  diskType: string;
  existing: string;
}

export const emptyBootDisk: BootDiskForm = { kind: 'image', source: undefined, size: undefined, diskType: '', existing: '' };

export function chosenDiskType(form: BootDiskForm, diskTypes: DiskType[]): string {
  return form.diskType || diskTypes[0]?.name || '';
}

/** The size to create the boot disk with, or nothing when what was typed is not a size. */
export function chosenSizeGb(form: BootDiskForm, minimumGb: number): number | undefined {
  return form.size === undefined ? minimumGb : parseSizeGb(form.size);
}

/** The boot disk to create the instance with, or nothing while the choice is incomplete or invalid. */
export function resolveBootDisk(form: BootDiskForm, minimumGb: number, diskTypes: DiskType[]): BootDisk | undefined {
  if (form.kind === 'existing') return form.existing === '' ? undefined : { kind: 'existing', disk: form.existing };
  if (!isChosen(form.source)) return undefined;
  const type = chosenDiskType(form, diskTypes);
  const sizeGb = chosenSizeGb(form, minimumGb);
  if (type === '' || sizeGb === undefined || sizeGb < minimumGb) return undefined;
  return { kind: 'image', sourceImage: sourceImageOf(form.source), sizeGb, type };
}
