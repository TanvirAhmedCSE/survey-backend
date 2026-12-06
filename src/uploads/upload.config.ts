import { BadRequestException } from '@nestjs/common';

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const IMAGES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const DOCS = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
];

const make = (allowed: string[]) => ({
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
  fileFilter: (
    _req: any,
    file: Express.Multer.File,
    cb: (e: Error | null, ok: boolean) => void,
  ) =>
    allowed.includes(file.mimetype)
      ? cb(null, true)
      : cb(new BadRequestException('File type not allowed'), false),
});

export const imageUpload = make(IMAGES); // question images (creator)
export const anyUpload = make([...IMAGES, ...DOCS]); // respondent files