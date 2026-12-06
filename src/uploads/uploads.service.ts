import { BadGatewayException, Injectable } from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';

@Injectable()
export class UploadsService {
  constructor() {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
  }

  upload(file: Express.Multer.File, folder: string) {
    // multer decodes names as latin1; this fixes Bangla file names
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 200);
    return new Promise<{ url: string; name: string; type: string; size: number }>(
      (resolve, reject) => {
        cloudinary.uploader
          .upload_stream(
            { folder: `survey-builder/${folder}`, resource_type: 'auto' },
            (err, res) => {
              if (err || !res) return reject(new BadGatewayException('File upload failed'));
              resolve({ url: res.secure_url, name, type: file.mimetype, size: file.size });
            },
          )
          .end(file.buffer);
      },
    );
  }
}